import { startsWriting, stopsWriting } from "./doing";
import { answerAsked, ASK_USER, withSkipped } from "./asking";
import { answerHere, describeOwn, noteFor, openBridge, OURS, toolsOf, type Caller } from "./bridge";
import { insideOf, isRemote, placeName } from "./places";
import { acpOptions, agyArgs, agyModeArgs, agySaid, describeAgyTool, isAgy, pickAnswer, type AcpOptions } from "./agy";
import { chatArgs } from "./claude";
import { native, type StartOptions } from "./native";
import { retries, worksAgain } from "./retries";
import { compactArgs, compactEnv, roomOf, serverArgs, serverFor, usualModel } from "./providers";
import { allowedEffort } from "./catalog";
import { addItem, closeOpenItems, patchItem, patchThread, threadById, uid, useStore } from "./store";
import { addStep, findHelper, lastAsk, patchDeep, patchHelper, took, wrote, type Helper } from "./helpers";
import { BLOCKED } from "./team";
import { keysFor, keysNews } from "./keys";
import { foldersNews, othersOf, partsOf } from "./spaces";
import { skillsNote } from "./skills";
import { takesTools, toolsFor } from "./tools";
import { addTokens, totalOf } from "./usage";
import type { Agent, Attachment, Filled, Item, Question, TeamRole, Thread, Tokens } from "./types";

/** What one agent needs to take a turn, and how to read what it prints. */
export interface Turn {
  start: Omit<StartOptions, "run" | "cwd" | "command">;
  line(text: string): void;
  /** Tells the agent something while it works. It reads it before its next step. */
  say?(id: string, words: string, files: Attachment[], images: Record<string, string>): Promise<void>;
  /** The commands it can start by itself while it works. Nothing until it has said. */
  skills?(): string[] | undefined;
  /** It's an agent, and not a command of the project's own. */
  agent?: boolean;
  /** What it was told but hasn't read. */
  unread?(): string[];
}
export interface TurnContext {
  run: string;
  thread: Thread;
  agent: Agent;
  prompt: string;
  files: Attachment[];
  /** The contents of the attached pictures, by path. */
  images: Record<string, string>;
  /** The job this is, when a team shares the task. */
  role?: TeamRole;
  /** The model for its subagents, when they shouldn't use its own. */
  helperModel?: string;
  /** Tokens this turn took. */
  spent(tokens: Tokens): void;
  /** Everything this turn has taken so far, while it's still going. */
  using(tokens: Tokens, /** Called if it's cut off and this is all that will be known. */ settle?: () => void): void;
  /** There's a limit on what it may take, so that has to be known along the way. */
  counted: boolean;
  /** It used something from this tool. */
  used(tool: string): void;
  /** Something happened that it didn't print. */
  heard(): void;
  /** When the usage limit it ran into resets. Nothing when it can carry on after all. */
  limited(at?: number): void;
  /** The agent says the turn is over. */
  done(error?: string): void;
}

type Json = any;
const parse = (line: string): Json => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

/* Shared: text that arrives in pieces lands in one "live" item. */
function live(threadId: string, kind: "text" | "thinking", agentId: string) {
  const isLive = (i: Item) => i.kind === kind && !!i.live;
  return {
    append(piece: string) {
      if (!threadById(threadId)?.items.some(isLive)) {
        addItem(threadId, kind === "text" ? { id: uid(), kind, text: "", agentId, live: true } : { id: uid(), kind, text: "", live: true });
      }
      patchItem(threadId, isLive, (i) => ({ ...i, text: (i as { text: string }).text + piece }) as Item);
    },
    settle(full?: string) {
      const exists = threadById(threadId)?.items.some(isLive);
      if (!exists && full) addItem(threadId, kind === "text" ? { id: uid(), kind, text: full, agentId } : { id: uid(), kind, text: full });
      patchItem(threadId, isLive, (i) => ({ ...i, text: full ?? (i as { text: string }).text, live: false }) as Item);
    },
  };
}

/** `at` is the folder paths are shown from, or several. In all but the first, they start with the project's name. */
type At = string | { path: string; name: string }[];

const short = (path: string, at: At) => {
  const p = path.replaceAll("\\", "/");
  for (const [i, { path, name }] of (typeof at === "string" ? [{ path: at, name: "" }] : at).entries()) {
    const root = insideOf(path).replaceAll("\\", "/").replace(/\/$/, "") + "/";
    if (p.toLowerCase().startsWith(root.toLowerCase())) return (i ? `${name}/` : "") + p.slice(root.length);
  }
  return p;
};

export function describeTool(name: string, input: Json, cwd: At): { label: string; detail: string } {
  if (name.startsWith(`mcp__${OURS}__`)) {
    const own = describeOwn(name.slice(OURS.length + 7), input);
    return { ...own, detail: /^(Read|Write|Edit)$/.test(own.label) ? short(own.detail, cwd) : own.detail };
  }
  const file = input?.file_path ?? input?.notebook_path ?? input?.path;
  switch (name) {
    case "ToolSearch":
      return { label: "Get tools ready", detail: "" };
    case "Bash":
    case "PowerShell":
      return { label: "Run", detail: input?.command ?? "" };
    case "Read":
      return { label: "Read", detail: short(file ?? "", cwd) };
    case "Write":
      return { label: "Write", detail: short(file ?? "", cwd) };
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return { label: "Edit", detail: short(file ?? "", cwd) };
    case "Glob":
    case "Grep":
      return { label: "Search", detail: input?.pattern ?? "" };
    case "WebFetch":
    case "web_fetch":
      return { label: "Open page", detail: input?.url ?? "" };
    case "WebSearch":
    case "web_search":
      return { label: "Search the web", detail: input?.query ?? "" };
    case "Task":
    case "Agent":
      return { label: "Start a subagent", detail: input?.description ?? "" };
    case "ExitPlanMode":
      return { label: "Go ahead with this plan", detail: input?.plan ?? "" };
    default: {
      const detail = input && Object.keys(input).length ? JSON.stringify(input) : "";
      return { label: name.replace(/^mcp__/, "").replaceAll("__", " "), detail };
    }
  }
}

const resultText = (content: Json): string =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((c) => c.text ?? "").join("\n") : "";

/** What's been said, in at most this many characters. `did` also names what was done in between. */
function saidIn(before: Item[], most: number, did = false) {
  const at = before.findLastIndex((i) => i.kind === "text" && i.summary);
  const summed = before[at];
  // What was summed up is left out, or shrinking a chat would be for nothing.
  const summary = summed?.kind === "text" ? `Summary of everything before this:\n\n${summed.text.slice(0, 16_000)}`.slice(0, Math.max(0, most)) : "";
  const past = before
    .slice(at + 1)
    .flatMap((i) => (i.kind === "user" ? [`${i.from ? `Another chat, "${i.from.title}"` : "User"}: ${i.text}`] : i.kind === "text" ? [`Assistant: ${i.text}`] : did && i.kind === "tool" ? [`(${i.label}: ${i.detail.slice(0, 200)}${i.state === "failed" ? ", which failed" : i.state === "running" ? ", still going" : ""})`] : []))
    .join("\n\n");
  const room = most - summary.length;
  return [summary, room > 0 && past.slice(-room)].filter(Boolean).join("\n\n");
}

/** A short transcript, for an agent joining a thread it hasn't seen. */
function catchUp(thread: Thread, prompt: string, most = 24_000) {
  const known = saidIn(thread.items.slice(0, lastAsk(thread.items)), most);
  const moved = thread.movedFrom ? `The work has moved from ${thread.movedFrom} to ${placeName(thread.cwd)}, which is the folder you're in now. Files from before may be different here, or missing.\n\n` : "";
  return known ? `Here is the conversation so far:\n\n${known}\n\n${moved}Continue from there. The new message is:\n\n${prompt}` : prompt;
}

const withFiles = (prompt: string, paths: string[]) => (paths.length ? `${prompt}\n\nAttached files:\n${paths.map((p) => `- ${p}`).join("\n")}`.trim() : prompt);

/** Pictures are sent themselves; for the rest, and for pictures that came from disk, the agent gets the path. */
const pathsToMention = (files: Attachment[]) => files.flatMap((f) => (f.there ? [f.there] : f.image ? (f.source ? [f.source] : []) : [f.path]));

/** Attaching a file is permission to read it, so Claude doesn't ask again. */
function readRules(thread: Thread) {
  const paths = thread.items.flatMap((i) => (i.kind === "user" ? pathsToMention(i.files ?? []) : []));
  return [...new Set(paths)]
    .filter((p) => !/[()*]/.test(p))
    .map((p) => p.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`))
    .flatMap((p) => [`Read(/${p})`, `Read(/${p}/**)`]);
}

function without(all: Record<string, string> | undefined, key: string) {
  const { [key]: _, ...rest } = all ?? {};
  return rest;
}

const fill = (threadId: string, agentId: string, filled: Filled | undefined) =>
  patchThread(threadId, (t) => {
    const { [agentId]: _, ...rest } = t.filled ?? {};
    return { filled: filled ? { ...rest, [agentId]: filled } : rest };
  });

const effortFor = (thread: Thread, agent: Agent) => allowedEffort(thread.effort, agent, thread.model, useStore.getState().catalogs);

/** What goes in front of a message for agents that can't be told any other way. `remembers` is whether it was told before. */
function preface(thread: Thread, agent: Agent, note: string | undefined, remembers = false) {
  const all = [!remembers && note, foldersNews(thread, agent, remembers), !remembers && skillsNote(agent, thread.cwd), keysNews(thread, agent, remembers)].filter(Boolean);
  return all.length ? `${all.join("\n\n")}\n\n---\n\n` : "";
}

/* ---- Claude Code: JSON lines both ways, so it can stop and ask ---- */

/** Claude says it has finished, but a subagent it wasn't waiting for is about to make it carry on. */
const NEXT = 2000;
/** The same, when the last one has only just ended and Claude has yet to read what it reported. */
const WAKE = 60_000;
/** How long it gets to start on something it was told at the very end. */
const READS = 8000;

function claude({ run, thread, agent, prompt, files, images, role, helperModel, spent, using, used, limited, done }: TurnContext): Turn {
  /** Replies the CLI writes itself: a command's result, or what went wrong. Which one shows at the end. */
  let said = "";
  const { id, cwd } = thread;
  const at = partsOf(thread);
  const text = live(id, "text", agent.id);
  const thinking = live(id, "thinking", agent.id);
  // The checker starts with a clear head, outside the conversation.
  const fresh = role === "check";
  const session = fresh ? undefined : thread.sessions[agent.id];
  const mode = (role ? role === "plan" : thread.plan) ? "plan" : { ask: "manual", edits: "acceptEdits", auto: "auto", full: "bypassPermissions" }[thread.mode];

  const by: Caller = { run, threadId: id, agent, role };
  const way = openBridge(by);
  const tools = toolsFor(agent, way);
  const away = isRemote(cwd);
  const args = [...chatArgs(agent, thread, way && noteFor(by)), ...tools.args, "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--replay-user-messages", "--permission-prompt-tool", "stdio", "--permission-mode", mode];
  if (thread.model) args.push("--model", thread.model);
  const effort = effortFor(thread, agent);
  if (effort) args.push("--effort", effort);
  if (session) args.push("--resume", session);
  // Going back to an earlier reply starts a new session, so the old one is let go of now. If this
  // fails, trying again tells the conversation so far instead.
  const from = thread.rewind?.[agent.id];
  if (session && from) args.push("--resume-session-at", from, "--fork-session");
  const before = from ?? thread.at?.[agent.id];
  let lastReply = "";
  // A turn that's cut short leaves no reply to come back to.
  if (!fresh) patchThread(id, (t) => ({ at: without(t.at, agent.id), rewind: without(t.rewind, agent.id), ...(from && { sessions: without(t.sessions, agent.id) }) }));

  // What only looks is always fine, and so are edits once those are. The rest it asks about by itself.
  const own = tools.bridge ? toolsOf(by).filter((t) => t.reads || (mode === "acceptEdits" && /^((write|edit)_file|use_page|keep_work)$/.test(t.name))).map((t) => `mcp__${OURS}__${t.name}`) : [];
  const rules = [...readRules(thread), ...own];
  if (rules.length) args.push("--allowedTools", ...rules);

  if (role && BLOCKED[role].length) args.push("--disallowedTools", ...BLOCKED[role], ...(away ? [`mcp__${OURS}__write_file`, `mcp__${OURS}__edit_file`] : []));

  const full = withFiles(prompt, pathsToMention(files));
  // A command has to come first in the message to count as one.
  const words = session || fresh || full.startsWith("/") ? full : catchUp(thread, full);
  const withPictures = (words: string, files: Attachment[], images: Record<string, string>) => {
    const pictures = files.flatMap((f) => (f.image && images[f.path] ? [{ type: "image", source: { type: "base64", media_type: f.image, data: images[f.path] } }] : []));
    return { role: "user", content: pictures.length ? [...pictures, ...(words ? [{ type: "text", text: words }] : [])] : words };
  };
  const message = { type: "user", message: withPictures(words, files, images) };

  const server = serverFor(agent, thread.model);
  if (helperModel) server.env = { ...server.env, CLAUDE_CODE_SUBAGENT_MODEL: helperModel };
  /** How much Claude read for its latest reply, and the model that did. */
  let size = 0;
  /** Keeps how full the chat is, as it goes. Only the end of a turn says how much fits. */
  const fills = (said?: number) => {
    if (!size || fresh) return;
    const before = threadById(id)?.filled?.[agent.id];
    const room = Math.min(said ?? before?.room ?? Infinity, roomOf(agent, thread.model) || Infinity);
    if (before?.size !== size || (before.room ?? Infinity) !== room) fill(id, agent.id, { size, room: Number.isFinite(room) ? room : undefined });
  };
  let reader = "";

  /* Subagents. What they do comes marked with the tool call that started them. */
  /** The ones Claude isn't waiting for. They keep the turn open. */
  let background = new Set<string>();
  /** One of those ended, so Claude gets another go to say something about it. */
  let news = false;
  let helped = false;
  /** Claude has replied, and only its subagents are still at it. */
  let replied = false;
  let timer = 0;
  /** A subagent that's sent more work reports through that message instead. */
  const known = new Map<string, string>();
  const unread = new Set<string>();
  let skills: string[] | undefined;

  const end = (error?: string) => {
    clearTimeout(timer);
    native.finish(run);
    done(error);
  };
  const endSoon = (wait: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(end, wait);
  };
  const nowInBackground = (ids: Set<string>) => {
    if ([...background].some((t) => !ids.has(t))) news = true;
    background = ids;
    if (replied && !ids.size) endSoon(WAKE);
  };
  const itemFor = (block: Json): Item => {
    const tool = /^mcp__(.+?)__/.exec(block.name)?.[1];
    if (tool) used(tool);
    return block.name === "Agent" || block.name === "Task"
      ? { id: block.id, kind: "helper", task: block.input?.description ?? "", type: block.input?.subagent_type, prompt: block.input?.prompt, steps: [], state: "running", startedAt: Date.now() }
      : { id: block.id, kind: "tool", ...describeTool(block.name, block.input, at), state: "running", startedAt: Date.now() };
  };
  /** What each of its replies took. One comes in several pieces, which all say the same. */
  const replies = new Map<string, Tokens>();
  /** The reply that's being written now. */
  let current = "";
  const tookFor = (reply: string, u: Json) => {
    const had = replies.get(reply);
    // Later ones can leave out what was said before.
    const now = {
      fresh: Math.max(had?.fresh ?? 0, (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)),
      reused: Math.max(had?.reused ?? 0, u.cache_read_input_tokens ?? 0),
      written: Math.max(had?.written ?? 0, u.output_tokens ?? 0),
    };
    replies.set(reply, now);
    if (totalOf(now) !== (had ? totalOf(had) : 0)) using([...replies.values()].reduce(addTokens));
    return now;
  };
  const settle = (m: Json, most: number) => {
    for (const block of m.message.content) {
      if (block.type !== "tool_result") continue;
      patchDeep(id, block.tool_use_id, (i) => {
        const output = resultText(block.content);
        if (i.kind === "tool") return { ...i, output: output.slice(0, most), state: block.is_error ? "failed" : "done" };
        if (i.kind !== "helper" || i.state !== "running") return i;
        if (m.tool_use_result?.status === "async_launched" || output.startsWith("Async agent launched")) return { ...i, background: true };
        return { ...i, state: block.is_error ? "failed" : "done", seconds: took(i), ...(!wrote(i) && !i.reply && { reply: output.slice(0, 20_000) }) };
      });
    }
  };
  const helperSays = (m: Json) => {
    const helper = known.get(m.parent_tool_use_id) ?? m.parent_tool_use_id;
    if (!Array.isArray(m.message?.content)) return;
    if (m.type === "user") settle(m, 2000);
    if (m.type !== "assistant" || m.message.model === "<synthetic>") return;
    for (const block of m.message.content) {
      if (block.type === "text" && block.text.trim()) addStep(id, helper, { id: uid(), kind: "text", text: block.text, agentId: agent.id });
      if (block.type === "thinking" && block.thinking?.trim()) addStep(id, helper, { id: uid(), kind: "thinking", text: block.thinking });
      if (block.type === "tool_use") addStep(id, helper, itemFor(block));
    }
  };
  const taskSays = (m: Json) => {
    if (m.subtype === "background_tasks_changed") nowInBackground(new Set((m.tasks ?? []).filter((t: Json) => /agent|workflow/.test(t.task_type)).map((t: Json) => t.task_id)));
    if (m.subtype === "task_started" && /agent/.test(m.task_type) && m.tool_use_id) {
      helped = true;
      const again = findHelper(id, (h) => h.taskId === m.task_id && h.id !== m.tool_use_id);
      if (again) known.set(m.tool_use_id, again.id);
      const begun = { taskId: m.task_id as string, state: "running" as const, seconds: undefined, reply: undefined, ...(m.is_backgrounded && { background: true }) };
      patchDeep(id, again?.id ?? m.tool_use_id, (i) => {
        if (i.kind === "helper") return { ...i, ...begun, ...(again && { startedAt: Date.now() }) };
        // Some other tool that works by starting one.
        return i.kind === "tool" ? { id: i.id, kind: "helper", task: m.description || i.detail || i.label, type: m.subagent_type, prompt: m.prompt, steps: [], startedAt: Date.now(), ...begun } : i;
      });
      if (m.is_backgrounded) nowInBackground(new Set([...background, m.task_id]));
    }
    if (m.subtype === "task_notification") {
      const helper = findHelper(id, (h) => h.taskId === m.task_id);
      if (helper) {
        const state = m.status === "completed" ? "done" : m.status === "failed" ? "failed" : "stopped";
        const [closed] = closeOpenItems([helper], state === "done") as Helper[];
        patchHelper(id, helper.id, (h) => ({ steps: closed.steps, state, seconds: m.usage?.duration_ms ? Math.round(m.usage.duration_ms / 1000) : took(h), ...(m.summary && !wrote(h) && state !== "stopped" && { reply: String(m.summary).slice(0, 20_000) }) }));
      }
      if (background.has(m.task_id)) nowInBackground(new Set([...background].filter((t) => t !== m.task_id)));
    }
  };

  return {
    // Without this they only send which tools they use, not what they write. Older versions ignore it.
    start: { args, input: JSON.stringify(message) + "\n", keepOpen: true, secrets: [...keysFor(thread), ...tools.secrets], bridge: tools.bridge, ...server, env: { ...server.env, ...compactEnv(server.env), CLAUDE_CODE_FORWARD_SUBAGENT_TEXT: "1" } },
    say(id, words, files, images) {
      unread.add(id);
      return native.write(run, JSON.stringify({ type: "user", uuid: id, priority: "next", message: withPictures(withFiles(words, pathsToMention(files)), files, images) }));
    },
    unread: () => [...unread],
    skills: () => skills,
    line(raw) {
      const m = parse(raw);
      if (!m) return;
      // Some servers only say how much a reply took once it's finished, which comes on its own.
      const starts = m.type === "assistant" ? m.message : m.type === "stream_event" && m.event?.type === "message_start" ? m.event.message : undefined;
      if (starts && !m.parent_tool_use_id) worksAgain(run);
      if (starts?.id && starts.usage) tookFor(starts.id, starts.usage);
      if (m.type === "stream_event" && !m.parent_tool_use_id) {
        if (starts?.id) current = starts.id;
        if (m.event?.type === "message_delta" && m.event.usage && current) {
          const { fresh: read, reused } = tookFor(current, m.event.usage);
          if (read + reused) size = read + reused;
          fills();
        }
      }
      // It repeats what it was sent once it gets to it.
      if (m.type === "user" && m.isReplay) {
        if (unread.delete(m.uuid) && replied) endSoon(WAKE);
        return;
      }
      if (m.parent_tool_use_id && m.type !== "control_request") return helperSays(m);
      if (m.type === "system" && /task/.test(m.subtype)) return taskSays(m);
      if (replied && (m.type === "assistant" || m.type === "stream_event" || m.subtype === "init")) {
        replied = false;
        clearTimeout(timer);
      }

      if (m.type === "rate_limit_event") {
        const info = m.rate_limit_info;
        limited(info?.status === "rejected" && !info.isUsingOverage && info.resetsAt ? info.resetsAt * 1000 : undefined);
      } else if (m.type === "system" && m.subtype === "init") {
        // Older versions don't tell them apart from what only works between turns.
        skills = Array.isArray(m.skills) ? m.skills : [];
        if (!fresh) patchThread(id, (t) => ({ sessions: { ...t.sessions, [agent.id]: m.session_id } }));
      } else if (m.type === "system" && m.subtype === "api_retry" && m.error_status === 401) {
        // It would retry for minutes, but a rejected sign-in won't fix itself.
        done(agent.server ? `${agent.name} didn't accept your key. Add a new one on the Agents page, then send this again.` : `${agent.name} couldn't sign in. Type /login below to sign in again, or check the server and token in its settings, then send this again.`);
      } else if (m.type === "system" && m.subtype === "api_retry") {
        retries(run, m);
      } else if (m.type === "system" && m.subtype === "compact_boundary") {
        size = 0;
        if (!fresh) fill(id, agent.id, undefined);
        addItem(id, { id: uid(), kind: "text", agentId: agent.id, text: "The conversation so far has been summarised to free up space." });
      } else if (m.type === "stream_event" && m.event?.type === "content_block_start") {
        const { type, name } = m.event.content_block ?? {};
        if (type === "text" || type === "thinking") startsWriting(id, run, type);
        if (type === "tool_use") startsWriting(id, run, "tool", describeTool(name, {}, at).label);
      } else if (m.type === "stream_event" && /^(content_block|message)_stop$/.test(m.event?.type)) {
        stopsWriting(id);
      } else if (m.type === "stream_event" && m.event?.type === "content_block_delta") {
        if (m.event.delta.type === "text_delta") text.append(m.event.delta.text);
        if (m.event.delta.type === "thinking_delta") thinking.append(m.event.delta.thinking);
      } else if (m.type === "assistant") {
        if (m.message.model === "<synthetic>") {
          said = resultText(m.message.content) || said;
          return;
        }
        lastReply = m.uuid ?? lastReply;
        const read = m.message.usage;
        if (read) {
          size = (read.input_tokens ?? 0) + (read.cache_creation_input_tokens ?? 0) + (read.cache_read_input_tokens ?? 0) || size;
          reader = by.model = m.message.model ?? "";
          fills();
        }
        for (const block of m.message.content) {
          if (block.type === "text") text.settle(block.text);
          if (block.type === "thinking") thinking.settle(block.thinking);
          if (block.type === "tool_use" && block.name !== "AskUserQuestion") {
            addItem(id, itemFor(block));
          }
        }
      } else if (m.type === "user" && Array.isArray(m.message?.content)) {
        settle(m, 20_000);
      } else if (m.type === "control_request" && m.request?.subtype === "can_use_tool") {
        const { tool_name: tool, input } = m.request;
        if (tool === "AskUserQuestion") addItem(id, { id: m.request_id, kind: "question", input, state: "open" });
        else addItem(id, { id: m.request_id, kind: "ask", helper: (m.request.agent_id && findHelper(id, (h) => h.taskId === m.request.agent_id)?.task) || undefined, tool, ...describeTool(tool, input, at), input, state: "open" });
        patchThread(id, () => ({ status: "waiting" }));
      } else if (m.type === "control_cancel_request") {
        patchItem(id, (i) => i.id === m.request_id, (i) => ({ ...i, state: "expired" }) as Item);
        patchThread(id, waitingOrWorking);
      } else if (m.type === "result") {
        const u = m.usage;
        replies.clear();
        const each = helped && Object.values<Json>(m.model_usage_since_last_result ?? {});
        // Only this adds up what subagents used too.
        if (each && each.length) for (const e of each) spent({ fresh: (e.inputTokens ?? 0) + (e.cacheCreationInputTokens ?? 0), reused: e.cacheReadInputTokens ?? 0, written: e.outputTokens ?? 0 });
        else if (u) spent({ fresh: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), reused: u.cache_read_input_tokens ?? 0, written: u.output_tokens ?? 0 });
        fills(m.modelUsage?.[reader]?.contextWindow);
        const failed = m.is_error || m.subtype !== "success";
        const reached = lastReply || before;
        if (!failed && reached && !fresh) patchThread(id, (t) => ({ at: { ...t.at, [agent.id]: reached } }));
        if (said) addItem(id, failed ? { id: uid(), kind: "error", text: said } : { id: uid(), kind: "text", text: said, agentId: agent.id });
        said = "";
        if (!failed && (background.size || news)) {
          replied = true;
          news = false;
          if (!background.size) endSoon(NEXT);
          return;
        }
        // Told just as it finished, so it goes on with that by itself.
        if (!failed && unread.size) {
          replied = true;
          return endSoon(READS);
        }
        const last = threadById(id)?.items.at(-1);
        // Claude Code takes a reply with nothing in it for a finished turn.
        if (!failed && !m.result && last?.kind === "user" && !last.steer && !last.text.startsWith("/")) return end(`${agent.name} sent back an empty reply. Nothing is lost, so send it again or pick another model.`);
        end(failed && last?.kind !== "error" ? resultText(m.result) || m.errors?.join("\n") || `${agent.name} stopped before finishing.` : undefined);
      }
    },
  };
}

/** Several subagents can ask at once, so answering one can leave others waiting. */
const waitingOrWorking = (t: Thread) => ({ status: t.items.some((i) => (i.kind === "ask" || i.kind === "question") && i.state === "open") ? ("waiting" as const) : ("working" as const) });

/** Stops one subagent. The agent that started it carries on, and is told. */
export const stopHelper = (run: string, helper: Helper) => native.write(run, JSON.stringify({ type: "control_request", request_id: uid(), request: { subtype: "stop_task", task_id: helper.taskId } }));

function reply(run: string, requestId: string, response: Json) {
  return native.write(run, JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: requestId, response } }));
}

const acpAsks = new Map<string, (allow: boolean) => void>();

export async function answerAsk(run: string, threadId: string, item: Extract<Item, { kind: "ask" }>, allow: boolean) {
  if (answerHere(threadId, item.id, allow)) return;
  const acp = acpAsks.get(item.id);
  if (acp) {
    acpAsks.delete(item.id);
    patchItem(threadId, (i) => i.id === item.id, (i) => ({ ...i, state: allow ? "allowed" : "denied" }) as Item);
    patchThread(threadId, waitingOrWorking);
    acp(allow);
    return;
  }
  await reply(run, item.id, allow ? { behavior: "allow", updatedInput: item.input } : { behavior: "deny", message: "The user said no to this. Ask what they would prefer." });
  patchItem(threadId, (i) => i.id === item.id, (i) => ({ ...i, state: allow ? "allowed" : "denied" }) as Item);
  patchThread(threadId, (t) => ({ ...waitingOrWorking(t), plan: item.tool === "ExitPlanMode" && allow ? false : t.plan }));
}

/** Questions without an answer were skipped. */
export async function answerQuestion(run: string | undefined, threadId: string, item: Extract<Item, { kind: "question" }>, answers: Record<string, string>) {
  if (answerAsked(threadId, item.id, answers)) return;
  if (!run) throw new Error("This agent has already finished.");
  await reply(run, item.id, { behavior: "allow", updatedInput: { ...item.input, answers: withSkipped(readQuestions(item.input), answers) } });
  patchItem(threadId, (i) => i.id === item.id, (i) => ({ ...i, state: "answered", answers }) as Item);
  patchThread(threadId, waitingOrWorking);
}

export const readQuestions = (input: { questions?: Question[] }) => input.questions ?? [];

/** Codex reports commands wrapped in the shell that runs them. This is the part worth reading. */
function unwrap(command: string) {
  const inner = /^"?[^"]*(?:powershell|pwsh|bash|zsh|sh)(?:\.exe)?"?\s+(?:-NoProfile\s+)?-(?:Command|lc|c)\s+([\s\S]+)$/i.exec(command)?.[1];
  return inner?.replace(/^(['"])([\s\S]*)\1$/, "$2") ?? command;
}

/* ---- Codex: JSON lines out, message on standard input ---- */

/** `codex exec` only says that a subagent began. What it does is in a file Codex keeps for each one, so that's read while it works. */
function followHelpers(threadId: string, agentId: string, cwd: At, heard: () => void) {
  const mine = new Set<string>();
  let timer = 0;
  let reading = false;
  const helper = (id: string, task = ""): Helper => (mine.add(id), { id, kind: "helper", task, prompt: task || undefined, steps: [], state: "running", startedAt: Date.now() });
  const read = async (over: boolean) => {
    if (reading && !over) return;
    reading = true;
    // One can turn up inside another while they're read.
    for (const id of mine) {
      const now = findHelper(threadId, (h) => h.id === id);
      if (!now || (now.state !== "running" && !over)) continue;
      const seen = await native.codexHelper(id).catch(() => null);
      if (!seen) continue;
      if (seen.entries.length > now.steps.length) heard();
      patchHelper(threadId, id, (h) => {
        const steps = seen.entries.map((e, n): Item => {
          const had = h.steps[n];
          if (had && (had.kind !== "tool" || had.output === e.output?.slice(0, 2000))) return had;
          const key = `${id}:${n}`;
          if (e.kind === "helper") return helper(e.id!, e.text);
          if (e.kind === "tool") return { id: key, kind: "tool", ...describeTool(e.text ?? "", e.input, cwd), output: e.output?.slice(0, 2000), state: e.failed ? "failed" : "done" };
          return e.kind === "thinking" ? { id: key, kind: "thinking", text: e.text ?? "" } : { id: key, kind: "text", text: e.text ?? "", agentId };
        });
        // It goes when Codex does.
        const state = over && seen.state === "running" ? "stopped" : seen.state;
        return { task: h.task || seen.name, steps, state, seconds: state === "running" ? undefined : (h.seconds ?? took(h)) };
      });
    }
    reading = false;
  };
  return {
    add(id: string, task: string) {
      if (mine.has(id)) return;
      addItem(threadId, helper(id, task));
      timer ||= window.setInterval(() => {
        const status = threadById(threadId)?.status;
        if (status === "working" || status === "waiting") read(false);
        else this.end();
      }, 1500);
    },
    end() {
      if (!timer) return;
      clearInterval(timer);
      timer = 0;
      read(true);
    },
  };
}

function codex({ run, thread, agent, prompt, files, role, helperModel, spent, using, counted, used, heard, done }: TurnContext): Turn {
  const { id, cwd } = thread;
  const at = partsOf(thread);
  // The checker starts with a clear head, outside the conversation.
  const fresh = role === "check";
  let session = fresh ? undefined : thread.sessions[agent.id];
  // `codex exec` can't stop to ask, so its sandbox sets the limits instead.
  // On another computer it only has the app's tools, which do ask.
  const away = isRemote(cwd);
  const sandbox = away || (role ? role === "plan" : thread.plan) || thread.mode === "ask" ? "read-only" : thread.mode === "full" ? "danger-full-access" : "workspace-write";
  // An imported chat carries on in a copy, so the one it came from stays as it is. It's let go of now:
  // if this fails, trying again tells the conversation so far instead.
  const from = session && thread.rewind?.[agent.id] ? session : undefined;
  if (from) patchThread(id, (t) => ({ sessions: without(t.sessions, agent.id), rewind: without(t.rewind, agent.id) }));
  // Reading is allowed anywhere. This lets it change files in the other folders too.
  const also = sandbox === "workspace-write" ? at.slice(1).flatMap((p) => ["--add-dir", p.path]) : [];
  const args = [...agent.args, "exec", ...also, ...(session ? [from ? "fork" : "resume", session] : []), "--json", "--skip-git-repo-check", "-c", `sandbox_mode=${sandbox}`, ...serverArgs(agent), ...compactArgs(agent, thread.model)];
  const model = thread.model || (agent.server && usualModel(agent));
  if (model) args.push("-m", model);
  const effort = effortFor(thread, agent);
  if (effort) args.push("-c", `model_reasoning_effort=${effort}`);
  if (helperModel) args.push("-c", `agents.default_subagent_model=${helperModel}`);
  const way = openBridge({ run, threadId: id, agent, role, model: model || undefined });
  const tools = toolsFor(agent, way);
  args.push(...tools.args);
  if (away) args.push("-c", "features.shell_tool=false");
  for (const f of files) if (f.image) args.push(`--image=${f.path}`);
  args.push("-");
  const full = preface(thread, agent, way && noteFor({ threadId: id, agent, role }), !!session) + withFiles(prompt, pathsToMention(files));
  const helpers = followHelpers(id, agent.id, at, heard);
  /** What it took since the last time that was counted, going by the running total of its session. */
  const since = (total: Tokens) => {
    const seen = session ? threadById(id)?.counted?.[session] : undefined;
    const more = (k: keyof Tokens) => Math.max(0, total[k] - (seen?.[k] ?? 0));
    return { fresh: more("fresh"), reused: more("reused"), written: more("written") };
  };
  // Codex only says what it took when it's done. Until then it's in the file it keeps.
  const meter = window.setInterval(async () => {
    if (threadById(id)?.status !== "working") return clearInterval(meter);
    const now = session ? await native.codexFilled(session).catch(() => null) : null;
    if (!now || threadById(id)?.status !== "working" || over) return;
    if (!fresh && threadById(id)?.filled?.[agent.id]?.size !== now.size) fill(id, agent.id, { size: now.size, room: now.room });
    if (counted && now.total) {
      const [read, reused, written] = now.total;
      const total = { fresh: read - reused, reused, written };
      using(since(total), () => !fresh && patchThread(id, (t) => ({ counted: { ...t.counted, [session!]: total } })));
    }
  }, counted ? 4000 : 10_000);
  let over = false;

  return {
    start: { args, input: session || fresh ? full : catchUp(thread, full), keepOpen: false, secrets: [...keysFor(thread), ...tools.secrets], bridge: tools.bridge, ...serverFor(agent) },
    line(raw) {
      const m = parse(raw);
      if (!m) return;
      if (m.type === "thread.started") {
        session = m.thread_id as string;
        // A copy's running total includes what the original used.
        const base = from && thread.counted?.[from];
        if (!fresh) patchThread(id, (t) => ({ sessions: { ...t.sessions, [agent.id]: m.thread_id }, ...(base && { counted: { ...t.counted, [m.thread_id]: base } }) }));
      }
      if (/^turn\.(completed|failed)$/.test(m.type)) {
        over = true;
        clearInterval(meter);
      }
      if (m.type === "turn.completed") {
        const u = m.usage;
        if (u && session) {
          const reused = u.cached_input_tokens ?? 0;
          const total = { fresh: (u.input_tokens ?? 0) - reused, reused, written: u.output_tokens ?? 0 };
          spent(since(total));
          const key = session;
          if (!fresh) {
            patchThread(id, (t) => ({ counted: { ...t.counted, [key]: total } }));
            // Not when the chat was just shrunk, since that size is gone.
            native.codexFilled(key).then((f) => f && threadById(id)?.sessions[agent.id] === key && fill(id, agent.id, f), () => {});
          }
        }
        helpers.end();
        done();
      }
      if (m.type === "turn.failed") done(m.error?.message ?? "Codex stopped before finishing.");

      const it = m.item;
      if (!it || !/^item\./.test(m.type)) return;
      const finished = m.type === "item.completed";
      const upsert = (item: Extract<Item, { kind: "tool" }>) => {
        if (threadById(id)?.items.some((i) => i.id === item.id)) patchItem(id, (i) => i.id === item.id, (i) => ({ ...item, ...(i.kind === "tool" && { startedAt: i.startedAt, ...(i.picture && { picture: i.picture }) }) }));
        else addItem(id, { ...item, startedAt: Date.now() });
      };
      // Codex numbers items from zero on every turn, so the item count keeps the ids unique.
      const key = `${thread.items.length}:${it.id}`;
      const state = !finished ? "running" : it.status === "failed" || it.exit_code ? "failed" : "done";
      if (it.type === "agent_message" && finished) addItem(id, { id: key, kind: "text", text: it.text, agentId: agent.id });
      if (it.type === "reasoning" && finished) addItem(id, { id: key, kind: "thinking", text: it.text });
      if (it.type === "command_execution") upsert({ id: key, kind: "tool", label: "Run", detail: unwrap(it.command ?? ""), output: it.aggregated_output, state });
      if (it.type === "file_change") upsert({ id: key, kind: "tool", label: "Edit", detail: (it.changes ?? []).map((c: Json) => short(c.path, at)).join(", "), state });
      if (it.type === "mcp_tool_call") used(String(it.server));
      // The question is in the chat already.
      if (it.type === "mcp_tool_call" && !(it.server === OURS && it.tool === ASK_USER && state !== "failed")) upsert({ id: key, kind: "tool", ...(it.server === OURS ? { ...describeTool(`mcp__${OURS}__${it.tool}`, it.arguments, at), output: (resultText(it.result?.content) || it.error?.message || "").slice(0, 20_000) || undefined } : { label: `${it.server} ${it.tool}`, detail: "" }), state: it.result?.isError || it.result?.is_error ? "failed" : state });
      if (it.type === "collab_tool_call" && it.tool === "spawn_agent") {
        for (const helper of it.receiver_thread_ids ?? []) helpers.add(helper, it.prompt ?? "");
        if (state === "failed" && !it.receiver_thread_ids?.length) upsert({ id: key, kind: "tool", label: "Start a subagent", detail: it.prompt ?? "", state });
      }
      if (it.type === "web_search") upsert({ id: key, kind: "tool", label: "Search the web", detail: it.query ?? "", state });
      // With another provider's models, Codex remarks that it doesn't know them. They work all the same.
      if (it.type === "error" && finished && !(agent.server && /^(Configured service tier|Model metadata for)/.test(it.message))) addItem(id, { id: key, kind: "error", text: it.message });
    },
  };
}

/* ---- Anything else: whatever it prints is the reply ---- */

function agy({ run, thread, agent, prompt, files, role, spent, used, done }: TurnContext): Turn {
  const { id } = thread;
  const at = partsOf(thread);
  const text = live(id, "text", agent.id);
  const thinking = live(id, "thinking", agent.id);
  const fresh = !!role;
  const session = fresh ? undefined : thread.sessions[agent.id];
  const viaArgs = agent.args.some((a) => a.includes("{prompt}"));
  const way = takesTools(agent) ? openBridge({ run, threadId: id, agent, role }) : undefined;
  const words = preface(thread, agent, way && noteFor({ threadId: id, agent, role })) + withFiles(prompt, files.map((f) => f.there ?? f.source ?? f.path));
  // Windows takes about 32,000 characters on a command line.
  const full = role === "check" || session ? words : catchUp(thread, words, viaArgs ? Math.min(24_000, 29_000 - words.length) : undefined);
  const { env, secrets, bridge } = toolsFor(agent, way, isRemote(thread.cwd) ? [] : othersOf(thread).map((p) => p.path));
  const formatArgs = agent.args.some((a) => a.startsWith("--output-format")) ? [] : ["--output-format", "stream-json"];
  const resumeArgs = session && !agent.args.some((a) => /^--(conversation|resume|continue)$|^-r$|^-c$/.test(a)) ? ["--conversation", session] : [];
  const args = [
    ...formatArgs,
    ...agyArgs(agent, thread.model, effortFor(thread, agent)),
    ...agyModeArgs(agent, thread.mode, thread.plan, role),
    ...resumeArgs,
    ...othersOf(thread).flatMap((p) => ["--add-dir", insideOf(p.path)]),
    ...agent.args.map((a) => a.replaceAll("{prompt}", full).replaceAll("{model}", thread.model)),
  ];
  let streamedText = false;
  let sawResult = false;
  let writingKind: "thinking" | "text" | "" = "";
  const setWriting = (kind: "thinking" | "text" | "") => {
    if (kind === writingKind) return;
    writingKind = kind;
    if (kind) startsWriting(id, run, kind);
    else stopsWriting(id);
  };
  // eslint-disable-next-line no-control-regex
  const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "");

  return {
    start: { env, secrets: [...keysFor(thread), ...secrets], bridge, args, input: viaArgs ? null : full, keepOpen: false },
    line(raw) {
      const m = parse(raw);
      if (!m || typeof m !== "object" || typeof m.event !== "string") {
        text.append(stripAnsi(raw) + "\n");
        return;
      }
      if (m.event === "init") {
        if (!fresh && m.conversation_id) patchThread(id, (t) => ({ sessions: { ...t.sessions, [agent.id]: m.conversation_id } }));
        return;
      }
      if (m.event === "step_update" && m.step_update) {
        const su = m.step_update;
        if (su.step_type === "user_input") {
          if (su.state === "DONE") setWriting("thinking");
          return;
        }
        if (su.step_type === "agent_response") {
          if (su.thinking_delta) {
            setWriting("thinking");
            thinking.append(su.thinking_delta);
          }
          if (su.text_delta) {
            setWriting("text");
            streamedText = true;
            text.append(su.text_delta);
          }
          if (su.state === "DONE") {
            setWriting("");
            thinking.settle();
            text.settle();
          }
          return;
        }
        if (su.step_type === "tool") {
          const itemId = `${run}:step:${su.step_index}`;
          const name: string = su.tool_name ?? su.tool_info?.name ?? "tool";
          const params = su.tool_info?.parameters;
          if (name === "call_mcp_tool" && params?.ServerName) used(String(params.ServerName));
          const output = agySaid(su.tool_info?.error ?? su.tool_info?.output);
          const state = su.tool_info?.error || su.state === "ERROR" || su.state === "FAILED" ? "failed" : su.state === "DONE" ? "done" : "running";
          setWriting(state === "running" ? "" : "thinking");
          const desc = describeAgyTool(name, params, (p) => short(p, at));
          if (threadById(id)?.items.some((i) => i.id === itemId)) {
            patchItem(id, (i) => i.id === itemId, (i) => ({ ...i, ...desc, ...(output !== undefined && { output }), state }) as Item);
          } else {
            addItem(id, { id: itemId, kind: "tool", ...desc, ...(output !== undefined && { output }), state, startedAt: Date.now() });
          }
        }
        return;
      }
      if (m.event === "result" && m.result && !sawResult) {
        sawResult = true;
        setWriting("");
        const r = m.result;
        if (!fresh && r.conversation_id) patchThread(id, (t) => ({ sessions: { ...t.sessions, [agent.id]: r.conversation_id } }));
        if (r.usage) spent({ fresh: r.usage.input_tokens ?? 0, reused: r.usage.cache_read_tokens ?? 0, written: r.usage.output_tokens ?? 0 });
        thinking.settle();
        const failed = r.status && r.status !== "SUCCESS";
        if (!streamedText && r.response) text.settle(r.response);
        else text.settle();
        done(failed ? r.error || `${agent.name} stopped (${r.status}).` : undefined);
      }
    },
  };
}

function agyAcp({ run, thread, agent, prompt, files, images, role, spent, used, done }: TurnContext, own: AcpOptions): Turn {
  const { id } = thread;
  /** As agy knows it, which may be running on another computer. */
  const cwd = insideOf(thread.cwd);
  const at = partsOf(thread);
  const text = live(id, "text", agent.id);
  const thinking = live(id, "thinking", agent.id);
  const fresh = !!role;
  const saved = fresh ? undefined : thread.sessions[agent.id];
  const way = takesTools(agent) ? openBridge({ run, threadId: id, agent, role }) : undefined;
  const words = preface(thread, agent, way && noteFor({ threadId: id, agent, role })) + withFiles(prompt, pathsToMention(files));
  const { env, secrets, bridge } = toolsFor(agent, way, isRemote(thread.cwd) ? [] : othersOf(thread).map((p) => p.path));
  const planning = role ? role === "plan" : thread.plan;
  const ownSkip = own.args.includes("--dangerously-skip-permissions");
  // Nothing may be changed while it plans, whatever else is allowed.
  const skipPerm = !planning && (ownSkip || (!own.mode && thread.mode === "full"));
  const args = [
    "acp",
    ...(skipPerm ? ["--dangerously-skip-permissions"] : []),
    ...own.args.filter((a) => a !== "--dangerously-skip-permissions"),
    ...othersOf(thread).flatMap((p) => ["--add-dir", insideOf(p.path)]),
  ];
  const modeVal = planning
    ? "plan"
    : own.mode ?? ({ ask: "default", edits: "accept-edits", auto: "auto", full: "auto" }[thread.mode] ?? "default");
  const effort = own.effort ?? effortFor(thread, agent);
  const model = own.model ?? thread.model;

  let nextId = 1;
  const send = (method: string, params: Json) => {
    const reqId = nextId++;
    native.write(run, JSON.stringify({ jsonrpc: "2.0", id: reqId, method, params })).catch(() => {});
    return reqId;
  };
  const initId = nextId++;
  const initMsg = JSON.stringify({ jsonrpc: "2.0", id: initId, method: "initialize", params: { protocolVersion: 1, clientCapabilities: {} } }) + "\n";

  let sessionId = "";
  let resumed = false;
  let resumeId = 0;
  let newId = 0;
  let promptId = 0;
  let skills: string[] | undefined;
  let ended = false;
  let writingKind: "thinking" | "text" | "" = "";
  type Config = { configId: "mode" | "model" | "thought_level"; value: string };
  const configQueue: Config[] = [];
  let setting: Config | undefined;
  let configId = 0;
  const ownAsks = new Set<string>();

  const setWriting = (kind: "thinking" | "text" | "") => {
    if (kind === writingKind) return;
    writingKind = kind;
    if (kind) startsWriting(id, run, kind);
    else stopsWriting(id);
  };
  const end = (error?: string) => {
    if (ended) return;
    ended = true;
    setWriting("");
    for (const k of ownAsks) acpAsks.delete(k);
    ownAsks.clear();
    thinking.settle();
    text.settle();
    native.finish(run);
    done(error);
  };
  const sendPrompt = () => {
    const pictures = files.flatMap((f) => (f.image && images[f.path] ? [{ type: "image", mimeType: f.image, data: images[f.path] }] : []));
    const body = resumed ? words : catchUp(thread, words);
    setWriting("thinking");
    promptId = send("session/prompt", { sessionId, prompt: [...pictures, ...(body ? [{ type: "text", text: body }] : [])] });
  };
  const nextConfig = () => {
    setting = configQueue.shift();
    if (!setting) return sendPrompt();
    configId = send("session/set_config_option", { sessionId, ...setting });
  };
  /** Goes on once it has taken a setting. What it may do has to be right before it's told anything. */
  const onConfig = (m: Json) => {
    const { configId: what, value } = setting!;
    const now = (Array.isArray(m.result?.configOptions) ? m.result.configOptions : []).find((o: Json) => o?.id === what)?.currentValue;
    if (!m.error && (what !== "mode" || now === undefined || now === value)) return nextConfig();
    if (what === "mode") {
      // It isn't offered everywhere. This one asks more often, so nothing happens that wasn't allowed.
      if (value === "auto") configQueue.unshift({ configId: "mode", value: "default" });
      else return end(`${agent.name} couldn't be switched to ${value === "plan" ? "planning only" : "the permissions you picked"}, so your message wasn't sent. Updating agy may help.`);
    }
    if (what === "model") addItem(id, { id: `${run}:model`, kind: "tool", label: "Couldn't switch model", detail: `${value} isn't available, so it used the one agy is set to.`, state: "failed" });
    nextConfig();
  };
  /** Foresail's name for a model can have its effort in it, which agy keeps apart here. */
  const offered = (options: Json[] | undefined) => {
    const all: string[] = (options?.find((o) => o?.id === "model")?.options ?? []).flatMap((o: Json) => o.options ?? [o]).map((o: Json) => o.value);
    return [model, `${model}-${effort}`, model.replace(/-(?:none|minimal|low|medium|high|xhigh|max)$/, "")].find((m) => all.includes(m)) ?? model;
  };
  const onSession = (sid: string, configOptions: Json[] | undefined, didResume: boolean) => {
    sessionId = sid;
    resumed = didResume;
    if (!fresh && sid) patchThread(id, (t) => ({ sessions: { ...t.sessions, [agent.id]: sid } }));
    if (!skipPerm) configQueue.push({ configId: "mode", value: modeVal });
    if (model) configQueue.push({ configId: "model", value: offered(Array.isArray(configOptions) ? configOptions : undefined) });
    // Which ones there are depends on the model, so it's only known after that.
    if (effort) configQueue.push({ configId: "thought_level", value: effort });
    nextConfig();
  };

  return {
    start: { env, secrets: [...keysFor(thread), ...secrets], bridge, args, input: initMsg, keepOpen: true },
    skills: () => skills,
    line(raw) {
      if (ended) return;
      const m = parse(raw);
      if (!m || typeof m !== "object") return;

      // Agent -> client permission request
      if (m.method === "session/request_permission" && m.id !== undefined) {
        setWriting("");
        const tc = m.params?.toolCall ?? {};
        const name: string = tc.name ?? tc.kind ?? "tool";
        const params = tc.rawInput ?? tc.args;
        const options: Json[] = Array.isArray(m.params?.options) ? m.params.options : [];
        const askId = `${run}:ask:${m.id}`;
        ownAsks.add(askId);
        acpAsks.set(askId, (allow) => {
          ownAsks.delete(askId);
          const pick = pickAnswer(options as Parameters<typeof pickAnswer>[0], allow);
          const result = pick ? { outcome: { outcome: "selected", optionId: pick.optionId } } : { outcome: { outcome: "cancelled" } };
          native.write(run, JSON.stringify({ jsonrpc: "2.0", id: m.id, result })).catch(() => {});
        });
        addItem(id, { id: askId, kind: "ask", tool: name, ...describeAgyTool(name, params, (p) => short(p, at)), input: params ?? {}, state: "open" });
        patchThread(id, () => ({ status: "waiting" }));
        return;
      }

      // Streaming updates
      if (m.method === "session/update" && m.params?.update) {
        const u = m.params.update;
        switch (u.sessionUpdate) {
          case "agent_thought_chunk":
            setWriting("thinking");
            if (u.content?.text) thinking.append(u.content.text);
            break;
          case "agent_message_chunk":
            setWriting("text");
            thinking.settle();
            if (u.content?.text) text.append(u.content.text);
            break;
          case "tool_call":
          case "tool_call_update": {
            const itemId = `${run}:tool:${u.toolCallId}`;
            const name: string = u.name ?? u.title ?? "tool";
            const params = u.args ?? u.rawInput;
            if (name === "call_mcp_tool" && params?.ServerName) used(String(params.ServerName));
            const rawOut = agySaid(u.rawOutput?.error ?? u.rawOutput?.output ?? u.content?.[0]?.content?.text);
            const state = u.status === "completed" ? "done" : u.status === "failed" || u.status === "error" ? "failed" : "running";
            setWriting(state === "running" ? "" : "thinking");
            const desc = describeAgyTool(name, params, (p) => short(p, at));
            if (threadById(id)?.items.some((i) => i.id === itemId)) {
              patchItem(id, (i) => i.id === itemId, (i) => ({ ...i, ...desc, ...(rawOut !== undefined && { output: rawOut }), state }) as Item);
            } else {
              addItem(id, { id: itemId, kind: "tool", ...desc, ...(rawOut !== undefined && { output: rawOut }), state, startedAt: Date.now() });
            }
            break;
          }
          case "usage_update":
            if (!fresh && u.used && u.size) fill(id, agent.id, { size: u.used, room: u.size });
            break;
          case "available_commands_update":
            if (Array.isArray(u.availableCommands)) skills = u.availableCommands.map((c: Json) => c.name).filter(Boolean);
            break;
        }
        return;
      }

      // RPC responses
      if (m.id === initId) {
        if (m.error) return end(m.error.message || `${agent.name} failed to start.`);
        if (saved) resumeId = send("session/resume", { sessionId: saved, cwd, mcpServers: [] });
        else newId = send("session/new", { cwd, mcpServers: [] });
        return;
      }
      if (resumeId && m.id === resumeId) {
        resumeId = 0;
        if (m.error) {
          newId = send("session/new", { cwd, mcpServers: [] });
          return;
        }
        onSession(m.result?.sessionId ?? saved, m.result?.configOptions, true);
        return;
      }
      if (newId && m.id === newId) {
        newId = 0;
        if (m.error) return end(m.error.message || `${agent.name} failed to start a session.`);
        onSession(m.result?.sessionId ?? "", m.result?.configOptions, false);
        return;
      }
      if (configId && m.id === configId) {
        configId = 0;
        onConfig(m);
        return;
      }
      if (promptId && m.id === promptId) {
        promptId = 0;
        const u = m.result?.usage;
        if (u) spent({ fresh: u.inputTokens ?? 0, reused: u.cachedReadTokens ?? 0, written: u.outputTokens ?? 0 });
        end(m.error ? m.error.message || `${agent.name} stopped.` : undefined);
      }
    },
  };
}

function plain(ctx: TurnContext): Turn {
  if (isAgy(ctx.agent)) {
    const own = ctx.role ? undefined : acpOptions(ctx.agent);
    return own ? agyAcp(ctx, own) : agy(ctx);
  }
  const { run, thread, agent, prompt, files, role } = ctx;
  const text = live(thread.id, "text", agent.id);
  const viaArgs = agent.args.some((a) => a.includes("{prompt}"));
  const way = takesTools(agent) ? openBridge({ run, threadId: thread.id, agent, role }) : undefined;
  const words = preface(thread, agent, way && noteFor({ threadId: thread.id, agent, role })) + withFiles(prompt, files.map((f) => f.there ?? f.source ?? f.path));
  // Windows takes about 32,000 characters on a command line.
  const full = role === "check" ? words : catchUp(thread, words, viaArgs ? Math.min(24_000, 29_000 - words.length) : undefined);
  const { env, secrets, bridge } = toolsFor(agent, way, isRemote(thread.cwd) ? [] : othersOf(thread).map((p) => p.path));
  return {
    start: { env, secrets: [...keysFor(thread), ...secrets], bridge, args: agent.args.map((a) => a.replaceAll("{prompt}", full).replaceAll("{model}", thread.model)), input: viaArgs ? null : full, keepOpen: false },
    // eslint-disable-next-line no-control-regex
    line: (raw) => text.append(raw.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "") + "\n"),
  };
}

/** How to ask an agent something on the side, for those that can't do it themselves: a run of its own that's told the
 * conversation and changes nothing. `read` goes through everything it printed. */
export function sideRun(thread: Thread, agent: Agent, question: string): Pick<StartOptions, "args" | "input" | "server" | "env"> & { read: (out: string) => { text: string; ok: boolean } } {
  const viaArgs = agent.driver === "text" && agent.args.some((a) => a.includes("{prompt}"));
  const known = saidIn(thread.items, Math.max(0, viaArgs ? Math.min(24_000, 28_000 - question.length) : 24_000), true);
  return bare(thread, agent, `${known ? `Here is a conversation between me and an agent that's working for me${thread.status === "working" ? ", and still at it" : ""}:\n\n${known}\n\n---\n\n` : ""}I have a question on the side. Answer it briefly, as that agent would. Only read what you need to: don't change any files, and don't carry on with the work.${isRemote(thread.cwd) ? " The project's files are on another computer, and you can't reach them for this." : ""}\n\n${question}`);
}

/** Asks an agent one thing, with none of what was said before. This isn't for Claude Code, which has ways of its own. */
export function bare(thread: Thread, agent: Agent, words: string): Pick<StartOptions, "args" | "input" | "server" | "env"> & { read: (out: string) => { text: string; ok: boolean; tokens?: Tokens } } {
  if (agent.driver === "text")
    return {
      args: [...(isAgy(agent) ? agyArgs(agent, thread.model, effortFor(thread, agent)) : []), ...agent.args.map((a) => a.replaceAll("{prompt}", words).replaceAll("{model}", thread.model))],
      input: agent.args.some((a) => a.includes("{prompt}")) ? null : words,
      // eslint-disable-next-line no-control-regex
      read: (out) => ({ text: out.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").trim(), ok: !!out.trim() }),
    };
  const model = thread.model || (agent.server && usualModel(agent));
  const effort = effortFor(thread, agent);
  return {
    args: [...agent.args, "exec", "--ephemeral", "--json", "--skip-git-repo-check", "-c", "sandbox_mode=read-only", ...serverArgs(agent), ...(model ? ["-m", model] : []), ...(effort ? ["-c", `model_reasoning_effort=${effort}`] : []), "-"],
    input: words,
    ...serverFor(agent),
    read(out) {
      const all = out.split("\n").flatMap((l) => parse(l) ?? []);
      const text = all.findLast((m) => m.type === "item.completed" && m.item?.type === "agent_message")?.item.text;
      const u = all.findLast((m) => m.type === "turn.completed")?.usage;
      const reused = u?.cached_input_tokens ?? 0;
      const tokens = u && { fresh: (u.input_tokens ?? 0) - reused, reused, written: u.output_tokens ?? 0 };
      return text ? { text, ok: true, tokens } : { text: all.findLast((m) => m.type === "turn.failed")?.error?.message ?? "", ok: false, tokens };
    },
  };
}

export const ADAPTERS = { claude, codex, text: plain };
