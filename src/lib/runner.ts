import { retryOf, worksAgain } from "./retries";
import { docOf, inApp, inOwnWindow } from "./windows";
import { ADAPTERS, sideRun, type Turn } from "./adapters";
import { chatArgs, claudeArgs } from "./claude";
import { brief, checksNote, checksOf, checksResult, failedNote, fixChecks, lastCheck, mistyped, type Check } from "./checks";
import { forgetImages } from "./files";
import { lastAsk } from "./helpers";
import { chosen, pickModel, stepUp } from "./auto";
import { lookAtPr } from "./github";
import { afterLimit, isDue, limitEnds, RAISED } from "./limits";
import { nudge, stuckOn } from "./stuck";
import { keepNotes, notesFor } from "./notes";
import { native, type Handlers, type StartOptions } from "./native";
import { modelsOf } from "./catalog";
import { expand, nextRound, reached, withoutMark } from "./prompts";
import { alertAbout } from "./sound";
import { addItem, bossOf, closeOpenItems, familyOf, filesOf, go, patchItem, folderFor, panesOf, patchThread, threadById, uid, useStore, type Draft } from "./store";
import { endTerminal } from "./terminals";
import { canTeam, changedFiles, checkPrompt, CODE_PROMPT, fixPrompt, handOver, planPrompt, readMark, roleAgent, teamNotes, textOf } from "./team";
import { closeBridge } from "./bridge";
import { serverFor } from "./providers";
import { canBoss, freeHeld, reportBack } from "./talk";
import { addTokens, refreshUsage, totalOf } from "./usage";
import { briefing } from "./profiles";
import { countTools } from "./tools";
import { checkFor, shellFor } from "./hosts";
import { insideOf, isRemote, placeOf } from "./places";
import { partsOf, settle as placeFor, within } from "./spaces";
import { changedBetween, linesIn, look, savesFrom, undoNote, watchFiles } from "./undo";
import type { Save, Attachment, Item, Message, TeamRole, Thread, Tokens } from "./types";

/** Messages typed but not sent, so switching threads doesn't lose them. */
export const unsent = new Map<string, Message>();

interface Run {
  threadId: string;
  /** The chat it was started for, when it isn't that chat's turn. */
  of?: string;
  /** What it keeps working on until that's done. */
  goal?: Message["goal"];
  turn: Turn;
  errors: string[];
  /** When it last printed something. */
  heard?: number;
  onError?(line: string): void;
  finish(error?: string, stopped?: boolean): void;
  /** Called instead of `finish` when the process ends, while more steps may follow. */
  exit?(error?: string): void;
  /** Answers a plan that's waiting for a yes. */
  decide?(go: boolean): void;
  /** Ends the project's checks, while they run. */
  skip?(): void;
  /** It's between two steps, so it can be cut off without breaking anything. */
  between?: boolean;
  /** For one that can't listen while it works: ends its process, and has it carry on with this as part of the same turn. */
  cutIn?(words: string): void;
  /** Something from another chat or the side chat is waiting for it. */
  notes?: boolean;
  /** Something it did just ended. */
  ended?(): void;
  /** The agent at work, and when the limit it ran into resets. */
  actorId?: string;
  limitEnds?: number;
  /** How many messages between chats led up to this. */
  hops?: number;
  /** It's leading a swarm, so it starts subagents and no subchats. */
  swarm?: boolean;
  /** It used as many tokens as it may. */
  capped?: Pick<NonNullable<Thread["capped"]>, "goal" | "boss" | "most" | "used">;
}
const runs = new Map<string, Run>();

/** What agents print about their own tools, which never explains why a turn failed. */
const NOISE = /MCP server blocked by enterprise policy|codex_mcp_startup|rmcp::/;

/** How far a run is from the last thing a person said. */
export const hopsOf = (run: string) => runs.get(run)?.hops ?? 0;

/** Whether a run is leading a swarm. */
export const swarming = (run: string) => !!runs.get(run)?.swarm;

export const runOf = (threadId: string) => [...runs].find(([, r]) => r.threadId === threadId)?.[0];

/** Who is at work in a chat. In a team that changes as it goes. */
export const actorOf = (threadId: string) => runs.get(runOf(threadId) ?? "")?.actorId;

/** When a chat's agent last let anything be heard. */
export const heardAt = (threadId: string) => runs.get(runOf(threadId) ?? "")?.heard;

/** How long output is gathered up before it's shown. */
const FRAME = 33;

/** Hands events on in order, straight away after a quiet spell and otherwise together, so fast output is drawn once a frame instead of once a word. */
function batched() {
  let waiting: (() => void)[] = [];
  let timer = 0;
  let last = 0;
  const run = () => {
    timer = 0;
    last = performance.now();
    const now = waiting;
    waiting = [];
    for (const f of now) {
      try {
        f();
      } catch (e) {
        console.error("Couldn't read what the agent said", e);
      }
    }
  };
  return (f: () => void) => {
    waiting.push(f);
    if (timer) return;
    const wait = FRAME - (performance.now() - last);
    if (wait <= 0) run();
    else timer = window.setTimeout(run, wait);
  };
}

export const connectRunner = () => {
  const next = batched();
  return native.listen({ line: (...a) => next(() => heard.line(...a)), exit: (...a) => next(() => heard.exit(...a)) });
};

const heard: Handlers = {
    line(run, stream, line) {
      const r = runs.get(run);
      if (!r) return;
      r.heard = Date.now();
      if (stream === "out") {
        r.turn.line(line);
        // Only what the agent did itself, and not the text it writes.
        if (r.ended && r.turn.agent && /"tool_result"|"item\.completed"/.test(line)) r.ended();
        // What it says last isn't a step. It's about to finish.
        r.between = line.includes('"item.completed"') && !line.includes('"agent_message"');
        if (r.notes) passNotes(r.threadId);
      }
      else if (r.onError) r.onError(line);
      else if (line.trim() && !NOISE.test(line)) r.errors.push(line);
    },
    exit(run, code) {
      const r = runs.get(run);
      if (!r) return;
      const said = r.errors.slice(-6).join("\n");
      (r.exit ?? r.finish)(code ? said || `It stopped with exit code ${code}.` : undefined);
    },
};

const TICK = 30_000;
let ticked = 0;

/** Stops agents that haven't printed anything for longer than the setting allows. */
export function stopQuiet(now = Date.now()) {
  // The computer was asleep, so the agents were too.
  const slept = now - ticked > TICK * 4;
  ticked = now;
  const { settings, threads } = useStore.getState();
  for (const r of [...runs.values()]) {
    const status = r.threadId && threads.find((t) => t.id === r.threadId)?.status;
    if (!status) continue;
    // Waiting for you isn't being stuck.
    if (slept || status !== "working" || !r.heard) r.heard = now;
    else if (settings.quietLimit && now - r.heard >= settings.quietLimit * 60_000) r.finish(`It was stopped, because it hadn't done anything for ${settings.quietLimit >= 60 ? `${settings.quietLimit / 60} ${settings.quietLimit === 60 ? "hour" : "hours"}` : `${settings.quietLimit} minutes`}. You can change how long it gets in Settings.`);
  }
}

let swept = 0;
/** Carries on with the chats whose usage limit has reset. */
export function carryOnDue(now = Date.now()) {
  // Right after waking up, the computer may not be online yet.
  const woke = now - swept > TICK * 4;
  swept = now;
  if (!woke) for (const t of useStore.getState().threads) if (isDue(t, now)) carryOnNow(t.id);
}
export const watchChats = () => setInterval(() => (stopQuiet(), carryOnDue(), freeHeld()), TICK);

/** Starts an agent just to ask it something, and stops it once `read` recognises the answer. */
export function probe<T>(start: Omit<StartOptions, "run">, read: (message: unknown, write: (line: string) => void) => T | undefined, limit = 30_000): Promise<T | undefined> {
  const run = uid();
  return new Promise((resolve) => {
    const finish = (answer?: T) => {
      if (!runs.delete(run)) return;
      clearTimeout(timer);
      native.stop(run);
      resolve(answer);
    };
    const timer = window.setTimeout(finish, limit);
    const line = (text: string) => {
      try {
        const answer = read(JSON.parse(text), (l) => runs.has(run) && native.write(run, l).catch(() => {}));
        if (answer) finish(answer);
      } catch {
        // Not every line is part of the answer.
      }
    };
    runs.set(run, { threadId: "", turn: { start: { args: [], input: null, keepOpen: true }, line }, errors: [], finish: () => finish() });
    native.start({ run, ...start }).catch(() => finish());
  });
}

/** Runs a command to the end. Returns what it printed, and what went wrong if something did. */
export function runThrough(start: Omit<StartOptions, "run" | "keepOpen">, limit: number, { run = uid(), of, whole }: { run?: string; of?: string; /** Keeps all of what went wrong, not just the end of it. */ whole?: boolean } = {}): Promise<{ said: string; error?: string }> {
  return new Promise((resolve) => {
    let said = "";
    const errors: string[] = [];
    const finish = (error?: string) => {
      if (!runs.delete(run)) return;
      clearTimeout(timer);
      resolve({ said, error });
    };
    const timer = window.setTimeout(() => (native.stop(run), finish("It took too long.")), limit);
    runs.set(run, { threadId: "", of, turn: { start: { args: [], input: null, keepOpen: false }, line: (text) => void (said += text + "\n") }, errors, exit: whole ? (error) => finish(error && (errors.join("\n") || error)) : undefined, finish });
    native.start({ run, keepOpen: false, ...start }).catch((e) => finish(String(e)));
  });
}

/** Ends one of those early. */
export function endThrough(run: string) {
  native.stop(run);
  runs.get(run)?.finish("Stopped.");
}

/** Stops a model that's looking at a chat's changes. */
export function stopReview(threadId: string, id: string) {
  patchItem(threadId, (i) => i.id === id && i.kind === "review", (i) => ({ ...i, state: "stopped" }) as Item);
  endThrough(id);
}

/** The same, for when only what it printed matters. Nothing if it failed. */
export const capture = async (command: string, args: string[], cwd: string, limit = 45_000) => {
  const { said, error } = await runThrough({ command, args, cwd, input: null }, limit);
  return error ? "" : said;
};

/** The same, on this PC and nowhere in particular. */
export const captureHere = async (command: string, args: string[], limit = 45_000) => {
  const { said, error } = await runThrough({ command, args, cwd: await native.dataDir(), input: null, env: { GH_PROMPT_DISABLED: "1", NO_COLOR: "1" } }, limit);
  return error ? "" : said;
};

/** Gives a new Claude thread a short name of its own, unless it's been renamed by then. */
async function nameThread(threadId: string, about: string) {
  const thread = threadById(threadId);
  const agent = useStore.getState().agents.find((a) => a.id === thread?.agentId);
  if (!thread || agent?.driver !== "claude") return;
  const before = thread.title;
  const input = [{ subtype: "initialize" }, { subtype: "generate_session_title", description: about.slice(0, 4000), persist: false }]
    .map((request) => JSON.stringify({ type: "control_request", request_id: request.subtype, request }) + "\n")
    .join("");
  const title = await probe(
    { onPc: true, command: agent.command, args: [...claudeArgs(agent), "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--strict-mcp-config"], cwd: thread.cwd, input, keepOpen: true, ...serverFor(agent, thread.model) },
    (m: any) => (m?.response?.request_id === "generate_session_title" ? (m.response.response?.title as string | undefined) : undefined),
  );
  if (!title?.trim()) return;
  // Agents started together on one task share its name.
  useStore.setState((s) => ({ threads: s.threads.map((t) => (t.titled === false && t.title === before ? { ...t, title: title.trim(), titled: true } : t)) }));
}

/** Commands run with "!" and changes undone since the last message, so the agent knows about them. */
function shellNotes(thread: Thread) {
  const since = thread.items.slice(lastAsk(thread.items) + 1);
  const last = lastCheck(thread.items);
  return since.flatMap((i) => (i.kind === "shell" && i.check ? (i === last && i.state === "failed" ? [failedNote(i)] : []) : i.kind === "shell" && i.setup ? [] : i.kind === "undo" && !i.apart ? [undoNote(i)] : i.kind === "shell" && i.state !== "running" ? [`I ran this command myself${i.state === "failed" ? ", and it failed" : ""}:\n\n$ ${i.command}\n${i.output.slice(-8000)}\n\n`] : [])).join("");
}

/** Adds a command to the chat, and shows what it prints as it comes in. */
function showShell(threadId: string, item: Pick<Check, "command" | "check" | "setup">) {
  const id = uid();
  addItem(threadId, { id, kind: "shell", output: "", state: "running", ...item });
  let output = "";
  let timer = 0;
  const show = (ended?: Partial<Check>) => {
    clearTimeout(timer);
    timer = 0;
    patchItem(threadId, (i) => i.id === id && i.kind === "shell", (i) => ({ ...i, output, ...ended }) as typeof i);
  };
  const add = (text: string) => {
    // eslint-disable-next-line no-control-regex
    output = (output + text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "") + "\n").slice(-50_000);
    if (!timer) timer = window.setTimeout(show, 100);
  };
  return { id, add, show, said: () => output };
}

/** Runs a command in the thread's folder, next to whatever the agent is doing. */
export async function runShell(threadId: string, command: string) {
  const { id, add, show } = showShell(threadId, { command });
  patchThread(threadId, () => ({ updatedAt: Date.now(), settled: false }));
  const finish = (error?: string) => {
    if (!runs.delete(id)) return;
    if (error && !/^It stopped with exit code/.test(error)) add(error);
    show({ state: error ? "failed" : "done" });
  };
  runs.set(id, { threadId: "", turn: { start: { args: [], input: null, keepOpen: false }, line: add }, errors: [], onError: add, finish });
  try {
    const [program, args] = await shellFor(threadById(threadId)!.cwd, command);
    await native.start({ run: id, command: program, args, cwd: threadById(threadId)!.cwd, input: null, keepOpen: false });
  } catch (e) {
    finish(String(e));
  }
}

/** The project's checks can't take longer than this. */
const CHECK_LIMIT = 10 * 60_000;

/** Ends the project's checks early, and leaves the agent's work as it is. */
export const skipChecks = (threadId: string) => runs.get(runOf(threadId) ?? "")?.skip?.();

export function stopShell(threadId: string, id: string) {
  runs.delete(id);
  native.stop(id);
  patchItem(threadId, (i) => i.id === id && i.kind === "shell", (i) => ({ ...i, state: "stopped" }) as typeof i);
}

/** After a round of a goal: another one, unless it's done or has gone on long enough. Your own waiting messages go first. */
function carryOn(threadId: string, asked: string, goal: NonNullable<Message["goal"]>, failing: boolean) {
  const { items } = threadById(threadId)!;
  const said = items.slice(items.findIndex((i) => i.id === asked)).some((i) => i.kind === "text" && reached(i.text));
  // Its word isn't enough when the project's checks say otherwise.
  const done = said && !failing;
  if (said) patchThread(threadId, (t) => ({ items: t.items.flatMap((i) => (i.kind !== "text" || !reached(i.text) ? [i] : withoutMark(i.text) ? [{ ...i, text: withoutMark(i.text) }] : [])) }));
  if (!done && (!goal.most || goal.round < goal.most)) return patchThread(threadId, (t) => ({ queue: [...t.queue, nextRound(goal, failing)] }));
  const still = items.findLast((i) => i.kind === "shell" && i.check);
  const but = still?.kind === "shell" && still.state === "failed" ? ", but the project's checks still fail" : "";
  const rounds = goal.round === 1 ? "1 round" : `${goal.round} rounds`;
  addItem(threadId, { id: uid(), kind: "text", agentId: threadById(threadId)!.agentId, text: done ? `The goal ended after ${rounds}${but}.` : `The goal stopped after ${rounds}, the most allowed in Settings. Send a message to carry on.` });
}

/** Ends a goal after the reply it's on. False when there was none. */
export function stopGoal(threadId: string) {
  const run = runs.get(runOf(threadId) ?? "");
  const queue = threadById(threadId)?.queue ?? [];
  const had = !!run?.goal || queue.some((q) => q.goal);
  if (run) run.goal = undefined;
  if (had) patchThread(threadId, () => ({ queue: queue.filter((q) => !q.goal) }));
  return had;
}

/** Lets go of the agent's session, so its next message starts from the summary it just wrote. */
function shrunk(threadId: string, asked: string, agentId: string) {
  const { items } = threadById(threadId)!;
  const last = items.slice(items.findIndex((i) => i.id === asked)).findLast((i) => i.kind === "text" && !!i.text.trim());
  if (!last) return;
  const drop = <T,>(all: Record<string, T> = {}) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== agentId));
  patchThread(threadId, (t) => ({ sessions: drop(t.sessions), at: drop(t.at), rewind: drop(t.rewind), filled: drop(t.filled), longIsFine: undefined, ...(t.auto && chosen("auto")), items: t.items.map((i) => (i.id === last.id && i.kind === "text" ? { ...i, summary: true } : i)) }));
}

const readImages = async (files: Attachment[]): Promise<Record<string, string>> => Object.fromEntries(await Promise.all(files.filter((f) => f.image).map(async (f) => [f.path, await native.readUpload(f.path)])));

/** Copies what's attached to the other computer, when the chat works on one. */
async function bringAlong(threadId: string, itemId: string, files: Attachment[]) {
  const place = placeOf(threadById(threadId)!.cwd);
  if (!place || files.every((f) => f.there)) return files;
  const all = await Promise.all(files.map(async (f) => (f.there ? f : { ...f, there: await native.sshUpload(place.host, f.path).catch((e) => Promise.reject(`Couldn't send ${f.name}. ${e}`)) })));
  patchItem(threadId, (i) => i.id === itemId && i.kind === "user", (i) => ({ ...i, files: all }) as Item);
  return all;
}

const usedIn = (thread: Thread) => Object.values(thread.used ?? {}).reduce((sum, t) => sum + totalOf(t), 0);

/** What a chat and its subchats have used. */
export const usedTogether = (id: string) => familyOf(id).reduce((sum, t) => sum + usedIn(threadById(t)!), 0);

/** Whether a chat has used as many tokens as it or its goal may. */
function capOf(thread: Thread, goal: Message["goal"]): Run["capped"] {
  const used = usedIn(thread);
  if (thread.budget && used >= thread.budget) return { most: thread.budget, used };
  const boss = bossOf(thread);
  const together = boss && (boss.bossCap ?? useStore.getState().settings.bossTokens);
  if (together) {
    const all = usedTogether(boss.id);
    if (all >= together) return { boss: true, most: together, used: all };
  }
  if (goal?.cap && (goal.spent ?? 0) >= goal.cap) return { goal: true, most: goal.cap, used: goal.spent! };
}

/** Lets a chat that stopped at its token limit go on, with this many more. Without a number, there's no limit any more. */
export function allowMore(threadId: string, more?: number) {
  const thread = threadById(threadId);
  const boss = thread?.capped?.boss && bossOf(thread);
  if (boss) {
    // They share it, so they all go on.
    patchThread(boss.id, () => ({ bossCap: more ? Math.max(usedTogether(boss.id), thread.capped!.used) + more : 0 }));
    for (const id of familyOf(boss.id)) if (threadById(id)?.capped?.boss) goOn(id);
  } else goOn(threadId, more);
}

function goOn(threadId: string, more?: number) {
  const thread = threadById(threadId);
  if (!thread?.capped || runOf(threadId)) return;
  const { goal, used, begun, agentId } = thread.capped;
  const most = more ? used + more : 0;
  const message = goal ? { ...thread.capped.message, goal: { ...thread.capped.message.goal!, cap: most } } : thread.capped.message;
  if (!goal && !thread.capped.boss) patchThread(threadId, () => ({ budget: most || undefined }));
  const driver = useStore.getState().agents.find((a) => a.id === thread.agentId)?.driver;
  takeTurn(threadId, begun ? afterLimit({ ...thread, limited: { until: 0, agentId, message } }, driver !== "text" && !!thread.sessions[thread.agentId], RAISED) : message);
}

/** Leaves it where it stopped. */
export const stayCapped = (threadId: string) => patchThread(threadId, () => ({ capped: undefined }));

/** `past` holds the snapshots of the messages this one replaces. */
async function takeTurn(threadId: string, message: Message, past: Save[] = []) {
  const { display = message.text, goal: asGoal, resumes, from, aside, along = [] } = message;
  /** What was typed, when it was. Only that can be a command. */
  const typed = isNote(message) ? "" : display;
  let files = message.files ?? [];
  const text = [message, ...along].map((m) => m.text).join("\n\n---\n\n");
  const { agents, settings } = useStore.getState();
  const goal = asGoal && { ...asGoal, cap: asGoal.cap ?? settings.goalMaxTokens };
  const full = capOf(threadById(threadId)!, goal);
  if (full) return patchThread(threadId, (t) => ({ capped: { ...full, begun: false, agentId: t.agentId, message: { ...message, display, goal, files } } }));
  const agent = agents.find((a) => a.id === threadById(threadId)?.agentId);
  // A swarm splits the work its own way.
  const swarm = typed.startsWith("/swarm ");
  /** Claude has a /compact of its own. For the rest, the reply to this takes the place of everything before it. */
  const shrinking = typed === "/compact" && text !== display;
  const inTeam = !!threadById(threadId)?.team && !!agent && canTeam(agent) && !text.startsWith("/") && !swarm && !shrinking;
  const notes = text.startsWith("/") ? "" : teamNotes(threadById(threadId)!.items, inTeam ? roleAgent(settings.team, "plan", agents)?.id : agent?.id) + shellNotes(threadById(threadId)!);
  const known = shrinking || text.startsWith("/") ? { before: "", after: "" } : notesFor(threadById(threadId)!, inTeam ? roleAgent(settings.team, "plan", agents)?.id : agent?.id);
  // A team's replies end in marks of their own.
  let prompt = (inTeam || text.startsWith("/") ? "" : briefing(threadById(threadId)!, agent)) + known.before + notes + text + (inTeam ? "" : known.after);
  if (threadById(threadId)?.titled === false && threadById(threadId)?.parentId && !threadById(threadId)!.items.length) patchThread(threadId, () => ({ title: (display || files.map((f) => f.name).join(", ")).split("\n")[0].slice(0, 80) }));
  if (useStore.getState().settings.autoName && threadById(threadId)?.titled === false && !text.startsWith("/")) nameThread(threadId, [display, ...files.map((f) => f.name)].join("\n"));
  const { sessions, at } = threadById(threadId)!;
  const asked = uid();
  addItem(threadId, { id: asked, kind: "user", text: display, ...(display !== message.text && { sent: message.text }), ...(from && { from }), ...(aside && { aside }), ...(goal && { goal }), ...(files.length && { files }), before: { sessions, at }, ...(past.length && { saves: past }) });
  for (const m of along) addItem(threadId, noteItem(uid(), m));
  for (const m of [message, ...along]) owe(threadId, m);
  // You had a say, so it may try again as often as before.
  if (!message.fixes && !from && !(goal && goal.round > 1)) patchThread(threadId, (t) => (t.pr?.tries ? { pr: { ...t.pr, tries: 0 } } : {}));
  const startedAt = Date.now();
  patchThread(threadId, () => ({ status: "working", startedAt, updatedAt: startedAt, settled: false, limited: undefined, capped: undefined }));

  // A team starts a new process for each step, so this changes along the way.
  let run = uid();
  let tokens: Tokens | undefined;
  /** What the agent took so far, before it says so itself at the end. */
  let running: { id: string; tokens: Tokens; settle?: () => void } | undefined;
  /** How much of that the chat's total has in it already. */
  let shown: Tokens | undefined;
  const actors = new Set<string>();
  const usedTools = new Set<string>();
  let watch: ReturnType<typeof watchFiles> | undefined;
  /** The project's checks fail on what this turn changed. */
  let failing = false;
  const finish = (error?: string, stopped = false) => {
    if (!runs.delete(run)) return;
    closeBridge(run);
    entry.skip?.();
    giveBack();
    // One that's cut off never gets to say.
    if (running) {
      const { id, tokens: took, settle } = running;
      spend(id, took);
      settle?.();
    }
    if (error) {
      native.stop(run);
      addItem(threadId, { id: uid(), kind: "error", text: error });
    }
    const last = threadById(threadId)?.items.at(-1);
    const failed = !!error || last?.kind === "error";
    const { view, threads, limits, agents } = useStore.getState();
    const whose = entry.actorId;
    const trouble = stopped ? retryOf(run, agents.find((a) => a.id === whose)?.name ?? "The service")?.why : undefined;
    worksAgain(run);
    // One that only prints text may have said why there.
    const printed = agents.find((a) => a.id === whose)?.driver === "text" ? threadById(threadId)?.items.findLast((i) => i.kind === "text" || i.kind === "user") : undefined;
    const why = [error, last?.kind === "error" && last.text, printed?.kind === "text" && printed.text].filter(Boolean).join("\n");
    const goalNow = entry.goal && { ...entry.goal, spent: (entry.goal.spent ?? 0) + (tokens ? totalOf(tokens) : 0) };
    const until = failed && !stopped && whose ? limitEnds(why, entry.limitEnds, limits[whose]) : undefined;
    const looking = inOwnWindow(threadId) ? docOf(threadId).hasFocus() : view.page === "thread" && panesOf(view.id, threads).some((t) => t.id === threadId) && document.hasFocus();
    patchThread(threadId, (t) => ({
      status: failed && !until ? "failed" : "idle",
      limited: until ? { until, agentId: whose!, message: resumes ?? { text, display, goal: goalNow, files, from, aside } } : undefined,
      capped: entry.capped && { ...entry.capped, begun: true, agentId: whose ?? t.agentId, message: { ...(resumes ?? { text, display, files, from, aside }), goal: goalNow } },
      unread: !looking,
      updatedAt: Date.now(),
      items: [...closeOpenItems(t.items, !failed && !stopped), { id: uid(), kind: "end", seconds: Math.round((Date.now() - startedAt) / 1000), stopped, tokens, ...(trouble && { failing: trouble }), ...(entry.capped && { capped: true }) }],
    }));
    if (!failed) keepNotes(threadId, ofTurn());
    if (!failed && !stopped) countTools(agents.filter((a) => actors.has(a.id)), usedTools);
    if (shrinking && !failed && !stopped && agent) shrunk(threadId, asked, agent.id);
    watch?.done(stopped);
    refreshUsage();
    if (goalNow && !failed && !stopped) carryOn(threadId, asked, goalNow, failing);
    const next = failed || stopped ? undefined : nextUp(threadId);
    if (!next) lookAtPr(threadId).catch(() => {});
    if (next) takeTurn(threadId, next);
    // One that's waiting for a limit isn't done yet.
    else if (!until && !entry.capped) reportBack(threadId, { stopped, hops: entry.hops ?? 0, ...(failed && !stopped && { error: why }) });
    // Nobody has to wait for this one until it goes on.
    else freeHeld();
  };

  /** Brings the chat's total up to date with what's being used now. */
  const show = (id: string, t: Tokens) => {
    const had = shown;
    const more = (k: keyof Tokens) => t[k] - (had?.[k] ?? 0);
    shown = t;
    patchThread(threadId, (now) => ({ used: { ...now.used, [id]: addTokens(now.used?.[id], { fresh: more("fresh"), reused: more("reused"), written: more("written") }) } }));
  };
  const spend = (id: string, t: Tokens) => {
    show(id, t);
    running = shown = undefined;
    tokens = addTokens(tokens, t);
  };
  /** Stops it once it has used all it may. */
  const mind = () => {
    const more = running ? totalOf(running.tokens) : 0;
    const over = capOf(threadById(threadId)!, entry.goal && { ...entry.goal, spent: (entry.goal.spent ?? 0) + (tokens ? totalOf(tokens) : 0) + more });
    if (!over) return;
    entry.capped = over;
    native.stop(run);
    finish(undefined, true);
  };

  /** What it was told but never got to goes back in line, instead of getting lost. */
  const giveBack = () => {
    const ids = entry.turn.unread?.() ?? [];
    if (!ids.length) return;
    patchThread(threadId, (t) => {
      const back = t.items.flatMap((i): Message[] => (i.kind === "user" && ids.includes(i.id) ? [{ text: i.sent ?? i.text, ...(i.sent && { display: i.text }), files: i.files, ...(i.from && { from: i.from }), ...(i.aside && { aside: true }) }] : []));
      return { items: t.items.filter((i) => !ids.includes(i.id)), queue: [...back, ...t.queue] };
    });
  };

  // Taken from here on, so a message sent while pictures load waits its turn.
  const entry: Run = { threadId, goal, swarm, hops: Math.max(0, ...[message, ...along].map((m) => m.from?.hops ?? 0)), turn: { start: { args: [], input: null, keepOpen: false }, line() {} }, errors: [], finish };
  runs.set(run, entry);
  entry.ended = () => {
    if (!useStore.getState().settings.nudge) return;
    const stuck = stuckOn(ofTurn());
    if (!stuck) return;
    const what = `${stuck.tool.label} ${stuck.tool.detail}`;
    // Once is enough. After that, or when it can't listen, it's up to the person.
    const say = ofTurn().some((i) => i.kind === "stuck") ? undefined : entry.turn.say;
    const id = uid();
    addItem(threadId, { id, kind: "stuck", what, times: stuck.times, told: !!say });
    // From the next message on. The agent that's running keeps the model it has.
    stepUp(threadId, "the same thing kept failing");
    if (say) say(id, nudge(what, stuck.times), [], {}).catch(() => {});
    else if (!inApp()) alertAbout(threadId, threadById(threadId)!.title.slice(0, 160), `May be stuck. The same thing has failed ${stuck.times} times.`);
  };
  if (!agent) return finish("The agent this chat used has been removed. Pick another one below.");

  const ofTurn = () => threadById(threadId)!.items.slice(threadById(threadId)!.items.findIndex((i) => i.id === asked) + 1);
  /** Lets go of a process that's done, so the next one of this turn can start. False once the turn is over. */
  const release = () => {
    if (!runs.delete(run)) return false;
    closeBridge(run);
    giveBack();
    entry.exit = entry.skip = entry.onError = entry.cutIn = undefined;
    entry.between = false;
    entry.errors = [];
    entry.turn = { start: entry.turn.start, line() {} };
    run = uid();
    runs.set(run, entry);
    return true;
  };
  /** Runs one of the project's own commands to the end. Nothing when the turn was stopped meanwhile. */
  const runOwn = async (command: string, kind: Pick<Check, "check" | "setup" | "where">, cwd: string): Promise<Check | undefined> => {
    const began = Date.now();
    const { id, add, show, said } = showShell(threadId, { command, ...kind });
    await new Promise<void>((resolve) => {
      const mine = run;
      const over = (state: Check["state"]) => {
        if (!entry.skip) return;
        entry.skip = undefined;
        clearTimeout(limit);
        show({ state, seconds: Math.round((Date.now() - began) / 1000) });
        resolve();
      };
      const cut = () => (native.stop(mine), over("stopped"));
      const limit = window.setTimeout(() => (add("Stopped, because it took longer than 10 minutes."), cut()), CHECK_LIMIT);
      entry.skip = cut;
      entry.heard = Date.now();
      entry.turn = { start: { args: [], input: null, keepOpen: false }, line: add };
      entry.onError = add;
      entry.exit = (error) => over(!error ? "done" : mistyped(command, said()) ? "stopped" : "failed");
      checkFor(cwd, command)
        .then(([program, args, env]) => (runs.has(mine) ? native.start({ run: mine, command: program, args, env, cwd, input: null, keepOpen: false }) : undefined))
        .catch((e) => (add(String(e)), over("stopped")));
    });
    return release() ? ofTurn().find((i): i is Check => i.id === id && i.kind === "shell") : undefined;
  };

  // Before the files are looked at, so none of this counts as the agent's work.
  if (threadById(threadId)!.unready) {
    for (const [i, { path: cwd, project }] of partsOf(threadById(threadId)!).entries()) {
      // In a workspace, a folder without git is shared instead of copied.
      if (i && cwd === project?.path) continue;
      const what = i ? `${insideOf(cwd)} is a separate copy of its project` : "This is a separate copy of the project";
      if (project?.copies?.length) {
        const missed = await native.copyFiles(project.path, cwd, project.copies).catch(() => project.copies!);
        if (missed.length) prompt += `\n\n(${what}. These files couldn't be brought into it: ${missed.join(", ")})`;
      }
      if (!runs.has(run)) return;
      if (project?.setup?.trim()) {
        const setup = await runOwn(project.setup.trim(), { setup: true, ...(i && { where: cwd }) }, cwd);
        if (!runs.has(run)) return;
        if (setup?.state === "failed") prompt += `\n\n(${what}, and the command that gets it ready failed:\n\n$ ${setup.command}\n${brief(setup.output, 2000)})`;
      }
    }
    // One that's stopped halfway starts over with the next message.
    patchThread(threadId, () => ({ unready: undefined }));
  }
  const undecided = threadById(threadId)!;
  if (undecided.auto && !undecided.model && !inTeam && !text.startsWith("/")) {
    const taken = await pickModel(threadId, agent, display);
    if (taken) spend(agent.id, taken);
    if (!runs.has(run)) return;
  }
  const parts = partsOf(threadById(threadId)!);
  const folders = parts.map((p) => p.path);
  watch = watchFiles(threadId, asked, folders);
  const start = async (prompt: string, done: Run["finish"], role?: TeamRole, attach = true) => {
    const now = run;
    if (attach) files = await bringAlong(threadId, asked, files);
    const images = await readImages(files);
    await watch?.ready;
    if (!runs.has(now)) return;
    entry.heard = Date.now();
    const thread = threadById(threadId)!;
    const { settings, agents } = useStore.getState();
    const actor = role ? roleAgent(settings.team, role, agents)! : agent;
    entry.actorId = actor.id;
    entry.limitEnds = undefined;
    actors.add(actor.id);
    const spent = (t: Tokens) => spend(actor.id, t);
    const turn = (entry.turn = { agent: true, ...ADAPTERS[actor.driver]({ run, thread: role ? { ...thread, ...settings.team[role], agentId: actor.id } : thread, agent: actor, prompt, files: !attach ? [] : !role || role === "plan" || (role === "code" && !together) ? files : [], images, role, helperModel: swarm ? settings.swarmModels[actor.id] : undefined, spent, using: (t, settle) => void (runs.has(now) && ((running = { id: actor.id, tokens: t, settle }), show(actor.id, t), queueMicrotask(() => runs.has(now) && mind()))), counted: !!(thread.budget || entry.goal?.cap), used: (tool) => void usedTools.add(tool), heard: () => void (entry.heard = Date.now()), limited: (at) => void (runs.has(now) && (entry.limitEnds = at)), done: (error) => void (runs.has(now) && done(error)) }) });
    // It picks its conversation up again where it was, so nothing it did is lost.
    if (actor.driver === "codex" && !role)
      entry.cutIn = (words) => {
        const { exit } = entry;
        const old = run;
        if (!release()) return;
        native.stop(old);
        entry.exit = exit;
        // What it took so far counts with what's next, going by its session's total.
        running = undefined;
        patchThread(threadId, (t) => ({ items: closeOpenItems(t.items, true) }));
        start(words, done, undefined, false).catch((e) => finish(String(e)));
      };
    await native.start({ run, onPc: true, command: actor.command, cwd: thread.cwd, ...turn.start });
  };
  const planner = roleAgent(settings.team, "plan", agents);
  const coder = roleAgent(settings.team, "code", agents);
  /** The coder was there for the planning, so it only needs telling to begin. */
  const together = planner?.id === coder?.id && coder?.driver !== "text";

  const checks = shrinking ? [] : checksOf(threadById(threadId));
  const note = checks.length && !text.startsWith("/") ? checksNote(checks) : "";
  /** What this turn has changed in the files so far. */
  const changedSoFar = async (now: Awaited<ReturnType<typeof look>>) => {
    const saves = threadById(threadId)?.items.flatMap((i) => (i.id === asked && i.kind === "user" && i.saves) || []) ?? [];
    return changedBetween(folders[0], saves.filter((s, n) => !saves.slice(n + 1).some((later) => later.root === s.root)), now);
  };

  /** Runs the project's checks, if this turn changed any files. In a workspace, those of the folders it changed, up to the first that fail. */
  const check = async (): Promise<Check | undefined> => {
    if (!checks.length) return;
    const { items } = threadById(threadId)!;
    const now = await look(folders);
    const sofar = await changedSoFar(now);
    if (!runs.has(run)) return;
    const top = now?.find((s) => within(folders[0], s.root))?.root;
    let result: Check | undefined;
    for (const { command, path, where } of checks) {
      // In a folder that can't be compared, there's only the agent's word for it.
      const told = parts.length < 2 || now?.some((s) => within(path, s.root)) ? sofar?.files : undefined;
      const touched = parts.length < 2 || !told ? (told ?? changedFiles(ofTurn())).length > 0 : told.some((f) => within(/^([a-z]:)?\//i.test(f) ? f : `${top}/${f}`, path));
      // A round of a goal may have fixed it without changing a file, such as by installing something.
      const before = items.slice(0, items.findIndex((i) => i.id === asked)).findLast((i) => i.kind === "shell" && i.check && i.where === where);
      if (!touched && !(entry.goal && entry.goal.round > 1 && before?.kind === "shell" && before.state === "failed")) continue;
      result = await runOwn(command, { check: true, ...(where && { where }) }, path);
      if (!runs.has(run)) return;
      failing = touched && result?.state === "failed";
      if (result?.state === "failed") break;
    }
    return result;
  };

  /** Runs the checks, and has them fixed for as long as that gets anywhere. */
  const settle = async (who: string, fix: (words: string) => Promise<unknown>) => {
    let result = await check();
    for (let n = 0; runs.has(run) && result?.state === "failed" && n < useStore.getState().settings.checkFixes; n++) {
      const was = await look(folders);
      if (!runs.has(run)) return;
      const { id } = result;
      patchItem(threadId, (i) => i.id === id, (i) => ({ ...i, sentTo: who }) as Item);
      // It had its go, so a stronger one gets the next.
      if (n) stepUp(threadId, "the checks still fail");
      await fix(fixChecks(result));
      const did = await changedBetween(folders[0], was, await look(folders));
      if (!runs.has(run)) return;
      result = (await check()) ?? result;
      // It had nothing to fix, so asking again would only cost more.
      if (did && !did.files.length) break;
    }
    return result;
  };

  if (!inTeam) {
    if (!checks.length) return start(prompt, finish).catch((e) => finish(String(e)));
    /** One go of the agent. Resolves when it's done, unless that ended the turn. */
    const round = (words: string, first = false) =>
      new Promise<void>((resolve) => {
        const over = (error?: string) => {
          if (error || threadById(threadId)?.items.at(-1)?.kind === "error") return finish(error);
          if (!release()) return;
          patchThread(threadId, (t) => ({ items: closeOpenItems(t.items, true) }));
          resolve();
        };
        entry.exit = over;
        start(words, over, undefined, first).catch((e) => finish(String(e)));
      });
    await round(prompt + note, true);
    // A goal gets another round for that anyway.
    if (entry.goal) await check();
    // One without a session only knows what it's told.
    else await settle(agent.name, (words) => round(agent.driver === "text" ? `${prompt}\n\n---\nYou've done that already, and said:\n\n${textOf(ofTurn())}\n\n${words}` : words));
    return finish();
  }

  if (!planner || !coder || !roleAgent(settings.team, "check", agents)) return finish("Someone in the team has been removed. Pick models again under Team.");
  if (coder.driver !== "claude" && threadById(threadId)?.mode === "ask") return finish(`${coder.name} can't stop to ask here, so with "Ask first" it isn't able to change files. Pick another permission below, or a Claude model to code, then try again.`);

  /** One model's part of the work. Resolves with what it wrote once its process has ended, so the next one finds the conversation saved. */
  const play = (role: TeamRole, words: string, fixing = false) =>
    new Promise<ReturnType<typeof readMark> & { items: Item[]; stepId: string }>((resolve) => {
      const stepId = uid();
      const { settings, catalogs, agents } = useStore.getState();
      const { model } = settings.team[role];
      const actor = roleAgent(settings.team, role, agents)!;
      addItem(threadId, { id: stepId, kind: "step", role, fixing, agentId: actor.id, model: model ? (modelsOf(actor, catalogs).find((m) => m.id === model)?.name ?? model) : actor.name, state: "running" });
      patchThread(threadId, () => ({ status: "working" }));
      entry.errors = [];
      let timer = 0;
      let ended = false;
      const over = () => {
        clearTimeout(timer);
        if (!release()) return;
        const { items } = threadById(threadId)!;
        const mine = items.slice(items.findIndex((i) => i.id === stepId));
        const last = mine.findLast((i) => i.kind === "text");
        const { mark } = readMark(last?.kind === "text" ? last.text : "");
        patchThread(threadId, (t) => ({ items: t.items.map((i) => (i.id === stepId && i.kind === "step" ? { ...i, state: "done" as const } : i.id === last?.id && i.kind === "text" ? { ...i, text: readMark(i.text).text, live: false } : i)) }));
        resolve({ mark, text: readMark(textOf(mine)).text, items: mine, stepId });
      };
      // One that only prints text is done when it closes.
      const replied = () => actor.driver === "text" && threadById(threadId)!.items.slice(threadById(threadId)!.items.findIndex((i) => i.id === stepId)).some((i) => i.kind === "text" && i.text.trim());
      entry.exit = (error) => (ended || (!error && replied()) ? over() : finish(error ?? `${actor.name} stopped before finishing.`));
      const done = (error?: string) => {
        // What went wrong may be in the chat already. The next one can't build on that.
        if (error || threadById(threadId)?.items.at(-1)?.kind === "error") return finish(error);
        ended = true;
        // Something it left running in the background can keep it open.
        const now = run;
        timer = window.setTimeout(() => (native.stop(now), over()), 8000);
      };
      start(words, done, role).catch((e) => finish(String(e)));
    });

  const plan = await play("plan", planPrompt(prompt));
  if (plan.mark === "no changes needed") {
    patchItem(threadId, (i) => i.id === plan.stepId, (i) => ({ ...i, answered: true }) as Item);
    return finish();
  }
  if (threadById(threadId)?.plan) {
    const id = uid();
    addItem(threadId, { id, kind: "ask", tool: "TeamPlan", label: "Go ahead with this plan", detail: "", input: null, state: "open" });
    patchThread(threadId, () => ({ status: "waiting" }));
    const go = await new Promise<boolean>((resolve) => (entry.decide = resolve));
    entry.decide = undefined;
    patchItem(threadId, (i) => i.id === id, (i) => ({ ...i, state: go ? "allowed" : "denied" }) as Item);
    if (!go) return finish();
  }

  const { cwd } = threadById(threadId)!;
  const request = files.length ? `${text}\n\nAttached files:\n${files.map((f) => `- ${f.source ?? f.path}`).join("\n")}` : text;
  const changed = changedFiles((await play("code", (together ? CODE_PROMPT : handOver(request, plan.text)) + note)).items);
  const fix = async (words: string) => {
    const more = changedFiles((await play("code", coder.driver === "text" ? `${handOver(request, plan.text)}\n\nThat has been done already. ${words}` : words, true)).items);
    changed.push(...more.filter((f) => !changed.includes(f)));
  };
  let report = "";
  for (let fixes = 0; ; fixes++) {
    // Failing checks go straight back, so the checker only sees work that passes them.
    const checked = await settle(coder.name, fix);
    if (!runs.has(run)) return;
    // Files changed with commands don't show in what the coder reports.
    const start = await look(folders);
    const sofar = await changedSoFar(start);
    const lines = sofar?.files.length ? await linesIn(sofar.saves, 30_000).catch(() => null) : null;
    if (!runs.has(run)) return;
    const check = await play("check", checkPrompt(request, plan.text, [...new Set([...changed, ...(sofar?.files ?? [])])], report, lines ?? "", checked && checked.state !== "stopped" ? checksResult(checked) : "", isRemote(cwd)));
    const verdict = check.mark === "pass" || check.mark === "problems" ? check.mark : "unclear";
    patchItem(threadId, (i) => i.id === check.stepId, (i) => ({ ...i, verdict }) as Item);
    // It needs commands to run the tests, and those can change files too. So what it did is looked up.
    const own = await changedBetween(folders[0], start, await look(folders));
    if (own?.files.length) patchItem(threadId, (i) => i.id === check.stepId, (i) => ({ ...i, changed: own.files, saves: own.saves }) as Item);
    if (!runs.has(run)) return;
    const { fixes: most } = useStore.getState().settings.team;
    if (verdict !== "problems") return finish();
    if (fixes >= most) return finish(`The checker ${most ? `still found problems after ${most === 1 ? "a round" : `${most} rounds`} of fixes` : "found problems"}. What it found is above.`);
    report = check.text;
    await fix(fixPrompt(report) + note);
  }
}

/** Answers a team's plan. False when nothing is waiting for it any more. */
export function decidePlan(threadId: string, go: boolean) {
  const run = runs.get(runOf(threadId) ?? "");
  run?.decide?.(go);
  return !!run?.decide;
}

/** The command in a message like "!git status". */
export const shellOf = (text: string) => (text.startsWith("!") ? text.slice(1).trim() : "");

/** Sends now, or right after the current turn when the agent is busy. */
export function send(threadId: string, text: string, files: Attachment[] = [], past?: Save[], { display, goal, from, aside, fixes }: Partial<Message> = {}) {
  const command = from || aside ? "" : shellOf(text);
  if (command) runShell(threadId, command);
  else if (runOf(threadId)) patchThread(threadId, (t) => ({ queue: [...t.queue, { text, display, goal, files, from, aside, fixes }] }));
  else takeTurn(threadId, { text, display, goal, files, from, aside, fixes }, past);
}

/** Whether a chat's last turn was stopped by the person, with nothing said since. */
export function canContinue(thread: Pick<Thread, "status" | "items" | "queue" | "limited" | "capped">) {
  const last = thread.items.at(-1);
  return last?.kind === "end" && !!last.stopped && thread.status !== "working" && thread.status !== "waiting" && !thread.queue.length && !thread.limited && !thread.capped;
}

/** Carries on with it. That's a message like any other, so what it changes can be undone. */
export function continueTurn(threadId: string) {
  const thread = threadById(threadId);
  if (thread && !runOf(threadId) && canContinue(thread)) takeTurn(threadId, { text: "Carry on from where you were stopped.", display: "Continue" });
}

/** Notes that another chat wants to hear how this turns out. */
function owe(threadId: string, { from }: Message) {
  if (from && !from.report) patchThread(threadId, (t) => ({ owes: [...new Set([...(t.owes ?? []), from.id])] }));
}

/** Something from another chat or the side chat. The agent hears it as soon as it can, and it shows as a line instead of a message. */
export const isNote = (m: Pick<Message, "from" | "aside">) => !!m.from || !!m.aside;
const noteItem = (id: string, m: Message): Item => ({ id, kind: "user", text: m.display ?? m.text, sent: m.text, steer: true, ...(m.from && { from: m.from }), ...(m.aside && { aside: true }) });

/** Takes the next waiting message. Ones from other chats that wait in a row are read together, which costs one turn instead of several. */
function nextUp(threadId: string): Message | undefined {
  const [next, ...rest] = threadById(threadId)?.queue ?? [];
  if (!next) return;
  const end = isNote(next) ? rest.findIndex((m) => !isNote(m)) : 0;
  const along = end < 0 ? rest : rest.slice(0, end);
  patchThread(threadId, () => ({ queue: rest.slice(along.length) }));
  return along.length ? { ...next, along } : next;
}

/** Gives a chat a message from another one, or several. A chat the person stopped isn't started again, unless `anyway`. */
export function deliver(threadId: string, message: Message | Message[], anyway = false): "sent" | "queued" | "held" {
  const thread = threadById(threadId)!;
  const all = [message].flat();
  const wait = () => patchThread(threadId, (t) => ({ queue: [...t.queue, ...all] }));
  const run = runs.get(runOf(threadId) ?? "");
  if (run) {
    wait();
    run.notes = true;
    passNotes(threadId);
    return !run.notes || run.cutIn ? "sent" : "queued";
  }
  const end = thread.items.findLast((i) => i.kind === "end");
  const off = thread.limited || thread.capped || (!anyway && (thread.status === "failed" || (end?.kind === "end" && end.stopped)));
  if (off) return wait(), "held";
  wait();
  takeTurn(threadId, nextUp(threadId)!);
  return "sent";
}

/** Tells the agent at work what came in from other chats and the side chat. Claude reads it before its next step. Codex can't listen, so it's cut off between two steps and carries on knowing it. The rest hear it when they're done, and so does a team. */
function passNotes(threadId: string) {
  const run = runs.get(runOf(threadId) ?? "");
  const thread = threadById(threadId);
  if (!run || !thread) return;
  const notes = thread.queue.filter(isNote);
  if (!notes.length) return void (run.notes = false);
  const { say } = run.turn;
  const busy = () => thread.status === "waiting" || thread.items.some((i) => (i.kind === "tool" || i.kind === "helper") && i.state === "running");
  if (thread.team || (!say && (!run.cutIn || !run.between || busy()))) return;
  run.notes = false;
  patchThread(threadId, (t) => ({ queue: t.queue.filter((m) => !isNote(m)) }));
  for (const m of notes) {
    owe(threadId, m);
    run.hops = Math.max(run.hops ?? 0, m.from?.hops ?? 0);
  }
  const items = notes.map((m) => noteItem(uid(), m));
  const add = () => items.forEach((i) => addItem(threadId, i));
  if (!say) {
    run.cutIn!(`${notes.map((m) => m.text).join("\n\n---\n\n")}\n\n(This came in while you were working. Take it into account and carry on with what's left of what you were doing.)`);
    return add();
  }
  add();
  // If this fails the process is ending, and it goes back in line.
  notes.forEach((m, i) => say(items[i].id, m.text, [], {}).catch(() => {}));
}

/** Whether this agent has a command by that name. */
function knows(thread: Thread, name: string) {
  const { commands, catalogs } = useStore.getState();
  return !!(commands[`${thread.agentId} ${thread.cwd}`] ?? catalogs[thread.agentId]?.commands)?.some((c) => c.name === name);
}
const slashOf = (m: Message) => (isNote(m) ? undefined : /^\/(\S+)/.exec(m.text)?.[1]);

/**
 * How a waiting message can get to the agent right now, instead of after it's done.
 * "say": it reads it before its next step. "skill": the same, and it starts the command itself.
 * "stop": it's stopped, and carries on with this in mind. "turn": it's stopped, this runs, and then it carries on.
 */
export function wayNow(threadId: string, message: Message): "say" | "skill" | "stop" | "turn" | undefined {
  const run = runs.get(runOf(threadId) ?? "");
  const thread = threadById(threadId);
  if (!run || !thread) return;
  // Stopping it would end a team or a goal.
  const stops = !thread.team && !run.goal && !run.skip;
  if (message.goal) return stops ? "stop" : undefined;
  if (message.display === "/compact") return stops ? "turn" : undefined;
  const name = slashOf(message);
  if (run.turn.say) {
    if (!name) return "say";
    const skills = run.turn.skills?.();
    if (!skills) return;
    if (skills.includes(name)) return "skill";
    // Something like a path can start with a slash too.
    return !knows(thread, name) ? "say" : stops ? "turn" : undefined;
  }
  if (!stops || useStore.getState().agents.find((a) => a.id === thread.agentId)?.driver === "claude") return;
  return name && knows(thread, name) ? "turn" : "stop";
}
export const canSendNow = (threadId: string, message: Message) => !!wayNow(threadId, message);

/** Tells the agent now. */
export async function sendNow(threadId: string, message: Message) {
  const way = wayNow(threadId, message);
  if (!way) return;
  const { files = [] } = message;
  const { turn } = runs.get(runOf(threadId)!)!;
  const says = way === "say" || way === "skill";
  const sent = says ? await bringAlong(threadId, "", files).catch(() => files) : files;
  const images = says ? await readImages(files).catch(() => ({})) : {};
  // It may have finished, or been sent already, while the pictures loaded.
  if (runs.get(runOf(threadId) ?? "")?.turn !== turn || !threadById(threadId)?.queue.includes(message)) return;
  patchThread(threadId, (t) => ({ queue: t.queue.filter((q) => q !== message) }));
  if (says) {
    const item = uid();
    owe(threadId, message);
    addItem(threadId, isNote(message) ? noteItem(item, message) : { id: item, kind: "user", text: message.display ?? message.text, ...(message.display && { sent: message.text }), steer: true, ...(files.length && { files: sent }) });
    const name = slashOf(message);
    const rest = name ? message.text.slice(name.length + 1).trim() : "";
    // Claude leaves a message that starts with a slash until it's done.
    const words = way === "skill" ? `The user ran the command ${message.text} while you were working. Call your Skill tool now with exactly this input: ${JSON.stringify({ skill: name, ...(rest && { args: rest }) })}. Then carry on with what you were doing.` : name ? `(Sent while you were working.)\n\n${message.text}` : message.text;
    // If this fails the process is ending, and the message goes back in line.
    return turn.say!(item, words, sent, images).catch(() => {});
  }
  // What it was asked last may not have reached it yet.
  const last = threadById(threadId)!.items.at(-1);
  const missed = last?.kind === "user" ? `\n\nYou may not have seen what I said just before this:\n\n${last.sent ?? last.text}` : "";
  stop(threadId);
  const on: Message = { text: `Carry on from where you were stopped.${missed}`, display: "Continue" };
  const next: Message[] = way === "turn" ? [message, ...(threadById(threadId)!.queue.some((q) => q.display === on.display) ? [] : [on])] : [{ ...message, display: message.display ?? message.text, text: `${message.text}\n\n(I stopped you to say this. Take it into account and carry on with what's left.)${missed}` }];
  patchThread(threadId, (t) => ({ queue: [...next, ...t.queue] }));
  sendQueued(threadId);
}

/** Sends what someone typed. While the agent works, it goes to it at once if the setting says so. */
export function sendTyped(threadId: string, text: string, files: Attachment[] = [], more: Partial<Message> = {}) {
  const busy = !!runOf(threadId) && !shellOf(text);
  send(threadId, text, files, undefined, more);
  const message = busy && threadById(threadId)?.queue.at(-1);
  if (message) hurry(threadId, message);
}

async function hurry(threadId: string, message: Message) {
  const { sendNow: which } = useStore.getState().settings;
  const name = slashOf(message);
  const command = message.display ? message.display.startsWith("/") : !!name && isCommand(threadId, name);
  // A goal is a job of its own, so it waits for this one.
  if (which === "none" || (which === "commands" && (!command || message.goal))) return;
  // One that's still starting can't be told anything yet.
  for (let run = runOf(threadId); run && run === runOf(threadId) && threadById(threadId)?.queue.includes(message); await new Promise((r) => setTimeout(r, 200))) {
    const { turn } = runs.get(run)!;
    if (!turn.agent || (name && turn.say && !turn.skills?.())) continue;
    const way = wayNow(threadId, message);
    // Stopping it would lose what its subagents are doing. They can still press the button.
    if (way && ((way !== "stop" && way !== "turn") || !threadById(threadId)!.items.some((i) => i.kind === "helper" && i.state === "running"))) await sendNow(threadId, message);
    return;
  }
}
const isCommand = (threadId: string, name: string) => knows(threadById(threadId)!, name) || !!runs.get(runOf(threadId) ?? "")?.turn.skills?.()?.includes(name);

/** Tells an agent that can't listen while it works that it's going in circles. It's stopped for that. */
export function nudgeNow(threadId: string, item: Extract<Item, { kind: "stuck" }>) {
  const message: Message = { text: nudge(item.what, item.times) };
  if (!canSendNow(threadId, message)) return;
  patchItem(threadId, (i) => i.id === item.id, () => ({ ...item, told: true }));
  patchThread(threadId, (t) => ({ queue: [message, ...t.queue] }));
  sendNow(threadId, message);
}

/** Sends the first of the messages that were left waiting. The others follow it. */
export function sendQueued(threadId: string) {
  if (runOf(threadId)) return;
  const next = nextUp(threadId);
  if (next) takeTurn(threadId, next);
}

/** Carries on with what a usage limit cut short, with whoever is picked now. */
export function carryOnNow(threadId: string) {
  const thread = threadById(threadId);
  if (!thread?.limited || runOf(threadId)) return;
  const driver = useStore.getState().agents.find((a) => a.id === thread.agentId)?.driver;
  takeTurn(threadId, afterLimit({ ...thread, limited: thread.limited }, driver !== "text" && !!thread.sessions[thread.agentId]));
}

/** Leaves it where the limit stopped it. */
export const stayStopped = (threadId: string) => patchThread(threadId, () => ({ limited: undefined, status: "failed" }));

/** Replaces an earlier message and carries on from there. Everything after it goes. */
export function editMessage(threadId: string, itemId: string, text: string) {
  stop(threadId);
  const thread = threadById(threadId);
  const at = thread?.items.findIndex((i) => i.id === itemId) ?? -1;
  const item = thread?.items[at];
  if (!thread || item?.kind !== "user") return;
  thread.items.slice(at).forEach((i) => i.kind === "shell" && i.state === "running" && stopShell(threadId, i.id));
  // Its files stay as they are, so undoing the new message has to cover these too.
  const past = savesFrom(thread.items, itemId);
  // Sessions that can't go back are dropped, and the agent is told the conversation so far instead.
  const back = item.before?.at ?? {};
  const sessions = Object.fromEntries(Object.entries(item.before?.sessions ?? {}).filter(([agent]) => back[agent]));
  patchThread(threadId, () => ({ items: [...thread.items.slice(0, at), ...thread.items.slice(at).filter((i) => i.kind === "aside")], ...(thread.auto && !at && chosen("auto")), queue: [], sessions, at: back, rewind: back, filled: undefined, longIsFine: undefined, limited: undefined, capped: undefined }));
  // A command that was really a longer message still is one.
  const again = item.sent === undefined ? null : text === item.text ? { text: item.sent, display: text, goal: item.goal } : expand(text, useStore.getState().settings.goalMaxRounds);
  send(threadId, again?.text ?? text, item.files, past, again ?? {});
}

const TO_MAIN = /^[ \t]*<main-chat>([\s\S]*?)<\/main-chat>[ \t]*$/m;
/** How the agent passes something on. Side questions have no tools, so the app looks for this in the answer. */
const PASSING_ON = "(From the app: you can send a message to the main chat from here. Only when I ask you to pass, push, post or send something there, finish with the message itself, on lines of its own, between <main-chat> and </main-chat>. The app sends it from me and takes it out of your answer, so make it complete on its own, and don't tell me to copy anything. Otherwise leave this out and don't mention it.)";

/** Tells the main chat's agent something from the side chat, right away. It never starts with what was written, so it can't turn into a command. */
export function sendToMain(threadId: string, itemId: string, note?: string) {
  const item = threadById(threadId)?.items.find((i) => i.id === itemId);
  if (item?.kind !== "aside" || item.state !== "done" || item.sent) return;
  const sent = note ?? `I asked: ${item.question}\n\nThe answer: ${item.answer}`;
  patchItem(threadId, (i) => i.id === itemId && i.kind === "aside", (i) => ({ ...i, sent }) as typeof i);
  const message: Message = { text: `From our side chat:\n\n${sent}`, display: sent, aside: true };
  if (runOf(threadId)) deliver(threadId, message);
  else takeTurn(threadId, message);
}

/** Asks the agent something on the side: it knows the conversation, but this only becomes part of it when the person wants it to. */
export async function askAside(threadId: string, question: string, quiet = false) {
  const thread = threadById(threadId);
  const agent = useStore.getState().agents.find((a) => a.id === thread?.agentId);
  if (!thread || !agent) return;
  // Asked from a phone, the window here stays as it is.
  if (!quiet) useStore.setState({ aside: threadId, subagents: null, preview: null });
  if (!question) return;
  const id = uid();
  // Each side question is answered from the thread alone, so what was said here before goes along.
  const before = thread.items.flatMap((i) => (i.kind === "aside" && i.state === "done" ? [`Me: ${i.question}\n\nYou: ${[i.answer, i.sent && `(Sent to the main chat: ${i.sent})`].filter(Boolean).join("\n\n")}`] : [])).join("\n\n").slice(-12_000);
  const words = `${before ? `Earlier in this side conversation:\n\n${before}\n\nMy next question: ${question}` : question}\n\n${PASSING_ON}`;
  addItem(threadId, { id, kind: "aside", question, state: "running" });
  const show = (answer?: { text: string; ok: boolean }) => {
    const note = answer?.ok ? answer.text.match(TO_MAIN)?.[1].trim() : undefined;
    const text = note ? answer!.text.replace(TO_MAIN, "").trim() : answer?.text || agent.name + " didn't answer this. Try asking again.";
    patchItem(threadId, (i) => i.id === id && i.kind === "aside", (i) => ({ ...i, answer: text, state: answer?.ok ? "done" : "failed" }) as typeof i);
    if (note) sendToMain(threadId, id, note);
  };
  if (agent.driver !== "claude") {
    const { read, ...start } = sideRun(thread, agent, words);
    const { said, error } = await runThrough({ onPc: true, command: agent.command, cwd: thread.cwd, ...start }, 180_000);
    const answer = read(said);
    return show(answer.ok && (!error || agent.driver === "codex") ? answer : { text: answer.ok ? error! : answer.text || error || "", ok: false });
  }
  const session = thread.sessions[agent.id];
  const from = thread.rewind?.[agent.id];
  const { settings, agents } = useStore.getState();
  const model = thread.team && roleAgent(settings.team, "plan", agents)?.id === agent.id ? settings.team.plan.model : thread.model;
  const input = [{ subtype: "initialize" }, { subtype: "side_question", question: words }].map((request) => JSON.stringify({ type: "control_request", request_id: request.subtype, request }) + "\n").join("");
  const answer = await probe(
    {
      onPc: true,
      command: agent.command,
      // Its own process, so the agent can keep working on the main task.
      args: [...chatArgs(agent, thread), "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--strict-mcp-config", ...(model ? ["--model", model] : []), ...(session ? ["--resume", session, "--fork-session", ...(from ? ["--resume-session-at", from] : [])] : [])],
      cwd: thread.cwd, input, keepOpen: true, ...serverFor(agent, model),
    },
    (m: any) => {
      if (m?.response?.request_id !== "side_question") return;
      const said = m.response.response?.response as string | undefined;
      return said ? { text: said, ok: true } : { text: m.response.error ?? "", ok: false };
    },
    120_000,
  );
  show(answer);
}

export function stop(threadId: string) {
  const run = runOf(threadId);
  if (!run) return;
  native.stop(run);
  runs.get(run)!.finish(undefined, true);
}

/** Deletes chats for good, all in one go. */
export function deleteThreads(ids: string[]) {
  const { threads, view } = useStore.getState();
  const gone = new Set(ids);
  const beside = view.page === "thread" && gone.has(view.id) ? panesOf(view.id, threads).find((t) => !gone.has(t.id)) : undefined;
  const going = threads.filter((t) => gone.has(t.id));
  for (const { id, items } of going) {
    stop(id);
    for (const [run, r] of [...runs]) if (r.of === id) endThrough(run);
    items.forEach((i) => i.kind === "shell" && i.state === "running" && stopShell(id, i.id));
    endTerminal(id);
    unsent.delete(id);
  }
  useStore.setState((s) => ({ threads: s.threads.flatMap((t) => (gone.has(t.id) ? [] : t.parentId && gone.has(t.parentId) ? [{ ...t, parentId: undefined }] : [t])), comments: Object.fromEntries(Object.entries(s.comments).filter(([id]) => !gone.has(id))), selecting: null }));
  for (const t of going) if (!t.projectId && !threads.some((o) => !gone.has(o.id) && o.cwd === t.cwd)) native.tidyChatFolder(t.cwd);
  // Their pictures go too, unless another thread started from the same message.
  const kept = new Set(useStore.getState().threads.flatMap(filesOf).map((f) => f.path));
  const unused = [...new Set(going.flatMap(filesOf).map((f) => f.path))].filter((p) => !kept.has(p));
  if (unused.length) native.removeUploads(unused);
  forgetImages(unused);
  if (view.page === "thread" && gone.has(view.id)) go(beside ? { page: "thread", id: beside.id } : { page: "home" });
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "thread";

/** Starts the task as one thread per chosen agent. Two or more agents each get their own copy of the project. `instead` is for tasks from somewhere else, which leave the window as it is. `message` is what each one is really sent. */
export async function startThreads(prompt: string, files: Attachment[] = [], instead?: Partial<Draft>, message?: (i: number) => Message) {
  const { projects, agents, settings, view, folders, draft: usual } = useStore.getState();
  const draft = { ...usual, ...instead };
  const project = projects.find((p) => p.id === draft.projectId);
  if (!project && draft.projectId !== "") throw new Error("Choose a folder first.");
  const command = shellOf(prompt);
  // A team shares one thread, which belongs to whoever plans.
  const lead = draft.team ? roleAgent(settings.team, "plan", agents) : undefined;
  const agentIds = lead ? [lead.id] : command ? draft.agentIds.slice(0, 1) : draft.agentIds;
  const title = (command || prompt || files.map((f) => f.name).join(", ")).split("\n")[0].slice(0, 80);
  const separate = !command && (draft.worktree || agentIds.length > 1);

  // Several agents on one task open side by side.
  const group = agentIds.length > 1 ? uid() : undefined;
  const asked = !instead && view.page === "home" && folders.find((f) => f.id === view.folder)?.id;
  const folder = asked || (project && folderFor(project.id));
  const created: Thread[] = [];
  for (const agentId of agentIds) {
    const id = uid();
    const name = `${slug(title)}-${id.slice(0, 4)}`;
    const place = project ? await placeFor(project, name, separate) : { cwd: await native.chatFolder(name) };
    created.push({
      id, group, title, titled: false, folder, projectId: project?.id ?? "", ...place,
      agentId, ...chosen(draft.models[agentId] ?? ""), effort: draft.efforts[agentId] ?? "", mode: draft.mode, plan: draft.plan, team: !!lead, ...(!instead && !lead && !command && draft.boss && agentIds.length === 1 && canBoss(agents.find((a) => a.id === agentId)) && { boss: true }),
      ...(!instead && !lead && settings.profiles.some((p) => p.id === draft.profileId && p.agentId === agentId) && { profileId: draft.profileId }),
      sessions: {}, items: [], status: "idle", unread: false, settled: false, queue: [], updatedAt: Date.now(),
    });
  }
  useStore.setState((s) => ({ threads: [...created, ...s.threads] }));
  if (!instead) go({ page: "thread", id: created[0].id });
  created.forEach((t, i) => send(t.id, message?.(i).text ?? prompt, files, undefined, message?.(i)));
  return created.map((t) => t.id);
}
