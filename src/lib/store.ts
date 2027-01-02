import { isRemote } from "./places";
import type { Comment } from "./comments";
import type { UpdateState } from "./updates";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { desktop, native } from "./native";
import { DEFAULT_TEAM } from "./team";
import type { Drag } from "./folders";
import type { Look } from "./looks";
import type { OwnFont } from "./fonts";
import type { Attachment, Agent, Catalog, Command, Folder, Head, Item, Limit, SavedReset, Mode, Profile, Project, SharedTool, Skill, Team, Thread, Tool } from "./types";

export type View = { page: "home"; /** Where in the sidebar the new chat goes, if not with its project. */ folder?: string } | { page: "thread"; id: string } | { page: "agents" };
export type Theme = "system" | "light" | "dark";

export const DEFAULT_AGENTS: Agent[] = [
  { id: "claude", name: "Claude", color: "#f0561d", driver: "claude", command: "claude", args: [], models: [] },
  { id: "codex", name: "Codex", color: "#1f5eff", driver: "codex", command: "codex", args: [], models: [] },
  { id: "opencode", name: "OpenCode", color: "#0a9c5b", driver: "text", command: "opencode", args: ["run", "{prompt}"], models: [] },
  { id: "gemini", name: "Gemini", color: "#8a4dff", driver: "text", command: "agy", args: ["-p", "{prompt}"], models: [] },
];

/** How wide a chat is to start with, at least, and when it takes all the room there is. */
export const CHAT_WIDTH = 760, CHAT_MIN = 560, CHAT_FULL = 10_000;

export interface Settings {
  /** The size of the whole interface, 1 being normal. */
  zoom: number;
  /** How wide a chat gets, in pixels. */
  chatWidth: number;
  /** The look used while the app is light, and while it's dark. */
  looks: { light?: string; dark?: string };
  /** Themes you made or were sent. */
  ownLooks: Look[];
  terminalText: number;
  sendWith: "enter" | "ctrl";
  /** What goes to an agent while it works, instead of waiting until it's done. */
  sendNow: "none" | "commands" | "all";
  autoName: boolean;
  /** Whether the boat sails in the first time a new version opens. */
  updateBoat: boolean;
  /** Updates by itself while the app isn't being used. */
  updateAway: boolean;
  /** Closing the window leaves the app running in the tray. */
  tray: boolean;
  /** A sound when a chat finishes, fails or needs you. */
  sound: boolean;
  /** Minutes without a sign of life before an agent is stopped. 0 means never. */
  quietLimit: number;
  /** Tell an agent when it keeps failing in the same way. */
  nudge: boolean;
  /** How many rounds /goal goes on for. 0 means no limit. */
  goalMaxRounds: number;
  /** How many tokens a goal may use before it stops to ask. 0 means no limit. */
  goalMaxTokens: number;
  /** How big a chat gets before its agent sums it up by itself. Zero leaves that to the agent. */
  compactAt: number;
  /** The most tokens a boss chat and the chats it starts may use together. Zero is as many as it takes. */
  bossTokens: number;
  /** How often an agent is asked to fix a project's checks before it's left to you. */
  checkFixes: number;
  /** The same, for GitHub's checks on a pull request. */
  prFixes: number;
  /** Which model does which kind of work when it's picked automatically, by agent. */
  autoModels: Record<string, { easy?: string; medium?: string; hard?: string }>;
  /** Agents keep notes about each project for later chats. */
  notes: boolean;
  /** The model for a swarm's subagents, by the agent leading it. Missing means the same as the chat's. */
  swarmModels: Record<string, string>;
  /** Who gave the last second opinion. */
  reviewer?: { agentId: string; model: string };
  /** Use the signed-in Claude account, whatever server Claude Code itself is set to. */
  ownAccount: boolean;
  /** How Claude should act, in every chat. */
  instructions: string;
  /** Computers to work on, besides this one. Missing until the first look at which there are. */
  sshHosts?: SshHost[];
  /** The key each computer is reached with, by its address. Only where the file is. */
  sshKeys: Record<string, string>;
  /** Tools every agent can use. */
  shared: SharedTool[];
  profiles: Profile[];
  /** Agents can start subchats, and message other chats. */
  chatTools: boolean;
  /** Agents can look at the page they're working on, and try it. */
  pageTools: boolean;
  /** Tools are only described briefly to agents that would read everything about them at each step. */
  shortTools: boolean;
  /** Foresail looks things up for models from other services, which mostly can't. */
  webSearch: boolean;
  /** Tools switched on or off by hand. */
  tools: Record<string, boolean>;
  skillsOff: string[];
  /** Every agent can use every skill, wherever it was set up. */
  shareSkills: boolean;
  /** The names of the keys agents have in every chat. */
  keys: string[];
  team: Team;
}

export interface Draft {
  /** Empty means no folder. Null means it hasn't been chosen yet. */
  projectId: string | null;
  agentIds: string[];
  models: Record<string, string>;
  efforts: Record<string, string>;
  mode: Mode;
  plan: boolean;
  worktree: boolean;
  team: boolean;
  boss?: boolean;
  /** The profile that was picked, until something else is. */
  profileId?: string;
}

export interface State {
  ready: boolean;
  view: View;
  theme: Theme;
  /** The colours actually showing. */
  look: Look | null;
  /** Fonts that were added from files. */
  fonts: OwnFont[];
  /** The theme actually showing, once "system" is worked out. */
  dark: boolean;
  agents: Agent[];
  projects: Project[];
  threads: Thread[];
  folders: Folder[];
  renamingFolder: string | null;
  /** What's being dragged in the sidebar. */
  drag: Drag | null;
  draft: Draft;
  /** Command → where it's installed. Missing until checked. */
  found: Record<string, string | null>;
  /** What other computers have, once asked. */
  hosts: Record<string, { home: string; found: Record<string, string | null> }>;
  /** The chat whose preview is showing. */
  preview: string | null;
  /** The chats that have a window to themselves. */
  windows: string[];
  /** Those of them that show what changed. */
  changesIn: string[];
  previewWidth: number;
  /** What each chat's preview shows. */
  previews: Record<string, { tab?: "page" | "window"; url?: string }>;
  /** Pages each chat's terminal said are there, the newest first. */
  served: Record<string, string[]>;
  /** Choosing a folder on another computer. */
  placing: Placing | null;
  /** What each agent said it offers, kept so the picker is full straight away next time. */
  catalogs: Record<string, Catalog>;
  /** Commands by agent and folder, read again each time the app runs. */
  commands: Record<string, Command[]>;
  /** Usage limits by agent, read again as the app runs. */
  limits: Record<string, Limit[]>;
  /** Saved resets by agent. Not kept, so one that's been used elsewhere doesn't linger. */
  resets: Record<string, SavedReset[]>;
  /** Whether each provider has a key that works. Missing until checked. */
  keys: Record<string, "none" | "refused" | "ready">;
  settings: Settings;
  update: UpdateState;
  /** The version it updated to by itself, until that's been seen. */
  updated: string | null;
  settingsOpen: boolean;
  /** The page they open on, when it's a certain one. */
  settingsPage?: string;
  /** Tools Claude reported, and how they were last time it checked. */
  tools: Tool[];
  checkingTools: boolean;
  /** What's set up for Claude on this computer. */
  extras: { tools: string[]; codex: { name: string; on: boolean }[]; skills: Skill[] };
  /** How often each tool was used, and how many messages it has sat idle for. */
  toolLog: Record<string, { uses: number; idle: number }>;
  panel: boolean;
  /** The thread whose side chat is open. */
  aside: string | null;
  /** The thread whose subagents are showing, and the one that was picked. */
  subagents: { threadId: string; helper?: string } | null;
  sidebar: boolean;
  /** Changes whenever a row in the sidebar moves. */
  sidebarOrder: string;
  palette: boolean;
  /** The thread or folder menu that's open, and where. */
  menu: { id: string; x: number; y: number; place: "row" | "title" | "folder" } | null;
  renaming: { id: string; place: "row" | "title" } | null;
  /** The threads waiting for a yes before they're deleted. */
  deleting: string[] | null;
  /** The chats chosen in the sidebar, while choosing. */
  selecting: string[] | null;
  /** The message, or earlier undo, whose changes are about to be undone. */
  undoing: { threadId: string; itemId: string } | null;
  /** What's been said about changed lines but not sent, by chat. */
  comments: Record<string, Comment[]>;
  /** The chat whose version may be kept, next to the others. */
  comparing: string | null;
  /** A workspace being changed, or a new one, which starts with this project. */
  spacing: { id?: string; first?: string; removing?: boolean } | null;
  /** The folder that's being put on GitHub. */
  publishing: string | null;
  /** Whether someone is picking a repository to get. */
  cloning: boolean;
  /** A message to bring into view, and what was searched for. */
  jump: { threadId: string; itemId: string; phrase: string } | null;
  /** Threads whose terminal is showing. */
  terminals: Record<string, boolean>;
  /** Threads whose shell is running, showing or not. */
  shells: Record<string, boolean>;
  terminalHeight: number;
}

export const useStore = create<State>(() => ({
  ready: false,
  view: { page: "home" },
  theme: "system",
  look: null,
  fonts: [],
  dark: false,
  agents: DEFAULT_AGENTS,
  projects: [],
  threads: [],
  folders: [],
  renamingFolder: null,
  drag: null,
  draft: { projectId: null, agentIds: ["claude"], models: {}, efforts: {}, mode: "ask", plan: false, worktree: false, team: false },
  found: {},
  hosts: {},
  placing: null,
  preview: null,
  windows: [],
  changesIn: [],
  previewWidth: 560,
  previews: {},
  served: {},
  catalogs: {},
  commands: {},
  limits: {},
  resets: {},
  keys: {},
  settings: { compactAt: 0, bossTokens: 20_000_000, zoom: 1, chatWidth: CHAT_WIDTH, looks: {}, ownLooks: [], terminalText: 13, sendWith: "enter", sendNow: "commands", autoName: true, updateBoat: true, updateAway: true, tray: false, sound: true, quietLimit: 30, nudge: true, goalMaxRounds: 20, goalMaxTokens: 0, sshKeys: {}, shared: [], profiles: [], chatTools: true, pageTools: true, shortTools: true, webSearch: true, checkFixes: 2, prFixes: 2, autoModels: {}, notes: true, swarmModels: {}, ownAccount: false, instructions: "", tools: {}, skillsOff: [], shareSkills: true, keys: [], team: DEFAULT_TEAM },
  tools: [],
  checkingTools: false,
  extras: { tools: [], codex: [], skills: [] },
  toolLog: {},
  update: {},
  updated: null,
  settingsOpen: false,
  panel: false,
  aside: null,
  subagents: null,
  sidebar: true,
  sidebarOrder: "",
  palette: false,
  menu: null,
  renaming: null,
  deleting: null,
  selecting: null,
  undoing: null,
  comments: {},
  comparing: null,
  spacing: null,
  publishing: null,
  cloning: false,
  jump: null,
  terminals: {},
  shells: {},
  terminalHeight: 300,
}));

const { getState: get, setState: set } = useStore;

/** Watches only these parts of the store. */
export const usePick = <K extends keyof State>(...keys: K[]) => useStore(useShallow((s) => Object.fromEntries(keys.map((k) => [k, s[k]])) as Pick<State, K>));

let heads: Head[] = [];
let headsFor: Thread[] | undefined;

function sameHead(a: Head, b: Thread) {
  const keys = Object.keys(b) as (keyof Thread)[];
  return keys.length === Object.keys(a).length + 1 && keys.every((k) => k === "items" || a[k] === b[k]);
}

/** The threads without their conversations. Stays the same object while only what's said changes, so the sidebar and the rest needn't redraw for every word. */
export function headsOf(threads: Thread[]) {
  if (threads === headsFor) return heads;
  headsFor = threads;
  const before = new Map(heads.map((h) => [h.id, h]));
  const next = threads.map((t) => {
    const old = before.get(t.id);
    if (old && sameHead(old, t)) return old;
    const { items: _, ...head } = t;
    return head;
  });
  if (next.length !== heads.length || next.some((h, i) => h !== heads[i])) heads = next;
  return heads;
}

export const useHeads = () => useStore((s) => headsOf(s.threads));
export const useHead = (id: string | null | undefined) => useStore((s) => headsOf(s.threads).find((t) => t.id === id));

export const uid = () => crypto.randomUUID();
export const threadById = (id: string) => get().threads.find((t) => t.id === id);

export function patchThread(id: string, fn: (t: Thread) => Partial<Thread>) {
  set((s) => ({ threads: s.threads.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)) }));
}

export function patchItem(threadId: string, match: (i: Item) => boolean, fn: (i: Item) => Item) {
  patchThread(threadId, (t) => ({ items: t.items.map((i) => (match(i) ? fn(i) : i)) }));
}

export function addItem(threadId: string, item: Item) {
  patchThread(threadId, (t) => ({ items: [...t.items, item] }));
}

/** Set once chats can have windows of their own. */
export const elsewhere = { show: (_id: string): boolean => false, main: (): unknown => undefined };

export function go(view: View) {
  if (view.page === "thread" && elsewhere.show(view.id)) set({ palette: false });
  else (elsewhere.main(), set({ view, palette: false }));
  if (view.page !== "thread") return;
  patchThread(view.id, () => ({ unread: false }));
  const parent = threadById(view.id)?.parentId;
  if (parent && threadById(parent)?.folded) patchThread(parent, () => ({ folded: false }));
}

/** Which chats are shown under another one. A subchat stands by itself once the chat it was under is gone or put away. */
export function kidsOf<T extends Head>(threads: T[]) {
  const open = new Set(threads.flatMap((t) => (t.settled || t.parentId ? [] : [t.id])));
  const kids = new Map<string, T[]>();
  // New chats go in front, and these read better in the order they were started.
  for (const t of threads.toReversed()) if (!t.settled && t.parentId && open.has(t.parentId)) kids.set(t.parentId, [...(kids.get(t.parentId) ?? []), t]);
  return kids;
}

/** The boss a chat works for, which can be itself. */
export const bossOf = (t: Pick<Head, "boss" | "parentId" | "id"> | undefined) => {
  const top = t?.parentId ? get().threads.find((x) => x.id === t.parentId) : t && get().threads.find((x) => x.id === t.id);
  return top?.boss ? top : undefined;
};

/** A chat and its subchats. */
export const familyOf = (id: string) => get().threads.filter((t) => t.id === id || t.parentId === id).map((t) => t.id);

/** Puts a chat away together with its subchats, or brings them back. */
export function archive(id: string, settled: boolean) {
  const all = familyOf(id);
  set((s) => ({ threads: s.threads.map((t) => (all.includes(t.id) ? { ...t, settled } : t)) }));
}

/** The threads showing next to this one, itself included. */
export function panesOf<T extends Head>(id: string, threads: T[]): T[] {
  const thread = threads.find((t) => t.id === id);
  return !thread ? [] : !thread.group ? [thread] : threads.filter((t) => t.group === thread.group && (!t.settled || t.id === id));
}

/** Moves between chats in split view. */
export function focusPane(id: string) {
  const { view } = get();
  if (view.page === "thread" && view.id !== id) go({ page: "thread", id });
}

export function leaveSplit(id: string) {
  const { view, threads } = get();
  const next = panesOf(id, threads).find((t) => t.id !== id);
  patchThread(id, () => ({ group: undefined }));
  if (next && view.page === "thread" && view.id === id) go({ page: "thread", id: next.id });
}

/** Puts a thread next to the open one. */
export function openBeside(id: string) {
  const { view } = get();
  if (view.page !== "thread" || view.id === id) return;
  const group = threadById(view.id)?.group ?? uid();
  patchThread(view.id, () => ({ group }));
  patchThread(id, () => ({ group, settled: false, unread: false }));
}

/* One panel fits on the right, so opening one puts the others away. */
export const togglePanel = () => set((s) => ({ panel: s.aside || s.subagents || s.preview ? true : !s.panel, aside: null, subagents: null, preview: null }));
export const togglePreview = (threadId: string) => set((s) => ({ preview: s.preview === threadId ? null : threadId, aside: null, subagents: null }));
/** Shows a thread's subagents, or one of them. `null` for the one goes back to nothing showing. */
export const showSubagents = (threadId: string | null, helper?: string | null) => set({ subagents: threadId && helper !== null ? { threadId, helper } : null, ...(threadId && { aside: null, preview: null }) });

export const toggleTerminal = (id: string) => set((s) => ({ terminals: { ...s.terminals, [id]: !s.terminals[id] } }));

export const setDraft = (d: Partial<Draft>) => set((s) => ({ draft: { ...s.draft, ...d } }));

/** What the window for other computers is open for. */
export interface Placing {
  /** Goes straight to its folders. Without one, a computer is added. */
  host?: string;
  /** Changes how it's connected to instead. */
  edit?: boolean;
  /** The chat that moves to the folder. Without one, it's for a new chat. */
  threadId?: string;
}

export interface SshHost { /** As in an address: "me@box:2222". */ host: string; name: string }

export const setSettings = (d: Partial<Settings>) => set((s) => ({ settings: { ...s.settings, ...d } }));

export const patchTools = (fn: (log: State["toolLog"]) => State["toolLog"]) => set((s) => ({ toolLog: fn(s.toolLog) }));

export const patchProject = (id: string, patch: Partial<Project>) => set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));

export const setInstructions = (projectId: string | null, instructions: string) =>
  projectId ? set((s) => ({ projects: s.projects.map((p) => (p.id === projectId ? { ...p, instructions } : p)) })) : setSettings({ instructions });

/** Google replaced the gemini command with agy, which takes a message the same way. One that was set up differently is left alone. */
const onAgy = (a: Agent): Agent => (a.driver === "text" && a.command === "gemini" && a.args.join(" ") === "-p {prompt}" ? { ...a, command: "agy" } : a);

/** How the app used to get past another server's settings. It hid the person's tools and skills too. */
const OLD_ACCOUNT_FIX = "--setting-sources=project,local";

/** Asks for a folder on this computer. */
export async function pickProject() {
  const path = await native.pickFolder();
  return path ? keepProject(path) : null;
}

/** The project in a folder, added when it's new. */
export function keepProject(path: string) {
  const existing = get().projects.find((p) => p.path === path && !p.folders);
  const project = existing ?? { id: uid(), name: path.split(/[\\/]/).filter(Boolean).pop() ?? path, path };
  if (!existing) set((s) => ({ projects: [project, ...s.projects] }));
  return project;
}

/** Asks for one, for the next chat. */
export async function addProject() {
  const project = await pickProject();
  if (project) setDraft({ projectId: project.id });
  return project;
}

/** Everything attached in a thread, sent or waiting. */
export const filesOf = (t: Thread) => [...t.items, ...t.queue].flatMap((i) => ("files" in i && !("kind" in i && (i.kind === "undo" || i.kind === "kept")) && (i.files as Attachment[] | undefined)) || ("picture" in i && i.picture ? [i.picture] : []));

/** Threads in sidebar order: pinned, then open ones newest first, then archived ones. */
export function sortThreads<T extends Head>(threads: T[]) {
  // Chats in split view move as one, so they don't trade places whenever one of them finishes.
  const latest = new Map<string, number>();
  const byId = new Map(threads.map((t) => [t.id, t]));
  // So do subchats, which come right after the chat they're under.
  const above = (t: Head) => (t.parentId && !t.settled && byId.get(t.parentId)?.settled === false ? byId.get(t.parentId)! : undefined);
  const key = (t: Head) => (above(t) ?? t).group ?? (above(t) ?? t).id;
  const order = (a: Head, b: Head) => {
    const [x, y] = [above(a), above(b)];
    return x && y ? place.get(b.id)! - place.get(a.id)! : x ? 1 : y ? -1 : place.get(a.id)! - place.get(b.id)!;
  };
  for (const t of threads) latest.set(key(t), Math.max(latest.get(key(t)) ?? 0, t.updatedAt));
  const place = new Map(threads.map((t, i) => [t.id, i]));
  // Within a split view, the same order as on screen.
  const byTime = [...threads].sort((a, b) => (key(a) === key(b) ? order(a, b) : latest.get(key(b))! - latest.get(key(a))!));
  const open = byTime.filter((t) => !t.settled);
  const pinned = (t: Head) => !!(above(t) ?? t).pinned;
  return { open: [...open.filter(pinned), ...open.filter((t) => !pinned(t))], settled: byTime.filter((t) => t.settled) };
}

export function closeOpenItems(items: Item[], ok = false): Item[] {
  return items.map((i) => {
    if (i.kind === "helper" && i.state === "running") return { ...i, state: ok ? ("done" as const) : ("stopped" as const), seconds: i.seconds ?? Math.max(0, Math.round((Date.now() - i.startedAt) / 1000)), steps: closeOpenItems(i.steps, ok) };
    if (i.kind === "tool" && i.state === "running") return { ...i, state: ok ? ("done" as const) : ("failed" as const) };
    if ((i.kind === "ask" || i.kind === "question") && i.state === "open") return { ...i, state: "expired" as const };
    if (i.kind === "step" && i.state === "running") return { ...i, state: ok ? ("done" as const) : ("stopped" as const) };
    if ((i.kind === "text" || i.kind === "thinking") && i.live) return { ...i, live: false };
    return i;
  });
}

/** The sidebar folder for a project's chats, made if there isn't one. A folder that already has its name will do. */
export function folderFor(projectId: string) {
  const { folders, projects } = get();
  const project = projects.find((p) => p.id === projectId);
  if (!project) return undefined;
  const mine = folders.find((f) => f.projectId === projectId) ?? folders.find((f) => !f.projectId && !f.parentId && f.name.toLowerCase() === project.name.toLowerCase());
  const folder = { ...(mine ?? { id: uid(), name: project.name }), projectId, closed: false };
  set({ folders: mine ? folders.map((f) => (f.id === mine.id ? folder : f)) : [folder, ...folders] });
  return folder.id;
}

function fileOlder() {
  for (const t of [...get().threads].sort((a, b) => a.updatedAt - b.updatedAt)) {
    if (t.folder) continue;
    const folder = folderFor(t.projectId);
    patchThread(t.id, () => ({ folder }));
  }
}

/** Commands and side questions stop with the app. The same list comes back when there's nothing to correct. */
function ended(items: Item[]) {
  if (!items.some((i) => (i.kind === "shell" || i.kind === "aside" || i.kind === "review") && i.state === "running")) return items;
  return items.map((i) => ((i.kind === "shell" || i.kind === "review") && i.state === "running" ? { ...i, state: "stopped" as const } : i.kind === "aside" && i.state === "running" ? { ...i, state: "failed" as const, answer: "The app closed before this was answered." } : i));
}

/** Saves anything still waiting to be saved. */
export let flush = async () => {};

/** Pictures and files in messages that aren't sent yet. */
export const unsentFiles: string[] = [];

export async function restore() {
  /** Each conversation as it is on disk, so only the ones that changed are written. */
  const written = new Map<string, Item[] | null>();
  try {
    const { state: s, chats } = await native.load();
    if (s) {
      const hadFix = s.agents?.some((a) => a.driver === "claude" && a.args.includes(OLD_ACCOUNT_FIX));
      const saved = (s.threads ?? []).map((t) => ({
        ...t,
        // Queued messages used to be plain text.
        // Replies that were held back wait there too, since the chats they waited for have stopped.
        queue: [...t.queue.map((q) => (typeof q === "string" ? { text: q } : q)), ...(t.held ?? [])],
        held: undefined,
        // They used to be kept with everything else.
        items: ended(t.items ?? chats[t.id] ?? []),
        // Agents used to run on the other computer, and what they remember is still there. They read the chat again instead.
        ...(!("agentsHere" in s) && isRemote(t.cwd) && { sessions: {} }),
      }));
      for (const id of Object.keys(chats)) written.set(id, null);
      const threads = saved.map((t) =>
        // Agents stop with the app, so nothing can still be running. Messages that were waiting stay until they're sent by hand.
        desktop && (t.status === "working" || t.status === "waiting") ? { ...t, status: "idle" as const, owes: undefined, items: closeOpenItems(t.items) } : t,
      );
      set((now) => ({
        theme: s.theme ?? now.theme,
        // Claude used to come with this fixed list. It reports its own models now.
        agents: s.agents?.map((a) => (a.driver === "claude" ? { ...a, args: a.args.filter((x) => x !== OLD_ACCOUNT_FIX), models: a.models.join() === "fable,opus,sonnet,haiku" ? [] : a.models } : onAgy(a))) ?? now.agents,
        catalogs: s.catalogs ?? now.catalogs,
        // Shown until the new ones arrive.
        limits: s.limits ?? now.limits,
        projects: s.projects ?? now.projects,
        draft: { ...now.draft, ...s.draft },
        settings: { ...now.settings, ...(hadFix && { ownAccount: true }), ...s.settings },
        tools: s.tools ?? now.tools,
        toolLog: s.toolLog ?? now.toolLog,
        folders: s.folders ?? now.folders,
        // Ones that were opened but never written aren't worth bringing back.
        comments: Object.fromEntries(Object.entries(s.comments ?? {}).flatMap(([id, all]) => (saved.some((t) => t.id === id) && all.some((c) => c.words.trim()) ? [[id, all.filter((c) => c.words.trim())]] : []))),
        threads,
      }));
      for (const t of threads) if (chats[t.id] && chats[t.id] === t.items) written.set(t.id, t.items);
      // Chats from before folders were made for each project.
      if (!("filed" in s)) fileOlder();
      // Workspaces from before they were always in the sidebar.
      for (const p of get().projects) if (p.folders && !get().folders.some((f) => f.projectId === p.id)) folderFor(p.id);
      native.pruneUploads([...threads.flatMap(filesOf).map((f) => f.path), ...unsentFiles]).catch((e) => console.error("Couldn't tidy up pictures", e));
      // Not when a conversation couldn't be read, since its snapshots would look unused.
      if (threads.every((t) => chats[t.id] || t.items.length)) native.tidySnapshots(threads.flatMap((t) => t.items).flatMap((i) => ("saves" in i && i.saves) || [])).catch((e) => console.error("Couldn't tidy up snapshots", e));
    }
  } catch (e) {
    console.error("Couldn't read saved threads", e);
  }
  set({ ready: true });

  let timer = 0;
  let last = 0;
  let wait = 600;
  let lastState = "";
  let saving: Promise<unknown> = Promise.resolve();
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    const start = performance.now();
    const { theme, agents, projects, threads, folders, draft, catalogs, limits, settings, tools, toolLog, comments } = get();
    const state = JSON.stringify({ filed: true, agentsHere: true, theme, agents, projects, threads: headsOf(threads), folders, draft, catalogs, limits, settings, tools, toolLog, comments });
    const changed = threads.filter((t) => written.get(t.id) !== t.items);
    const chats = Object.fromEntries(changed.map((t) => [t.id, JSON.stringify(t.items)]));
    const here = new Set(threads.map((t) => t.id));
    const gone = [...written.keys()].filter((id) => !here.has(id));
    const fresh = state !== lastState;
    lastState = state;
    for (const t of changed) written.set(t.id, t.items);
    for (const id of gone) written.delete(id);
    last = Date.now();
    // A long conversation takes longer to write out, so it's written less often while it grows.
    wait = Math.min(Math.max(600, (performance.now() - start) * 60), 3000);
    if (!fresh && !changed.length && !gone.length) return;
    // One at a time, so an older save can never land on top of a newer one.
    saving = saving.then(() => native.save(fresh ? state : null, chats, gone)).catch((e) => {
      console.error("Couldn't save", e);
      // Tried again soon, or with the next change.
      if (!timer) timer = window.setTimeout(save, 5000);
      lastState = "";
      for (const t of changed) if (written.get(t.id) === t.items) written.set(t.id, null);
      for (const id of gone) if (!written.has(id)) written.set(id, null);
    });
  };
  flush = async () => {
    if (timer) save();
    await saving;
  };
  useStore.subscribe((s, prev) => {
    if (s.theme === prev.theme && s.agents === prev.agents && s.projects === prev.projects && s.threads === prev.threads && s.folders === prev.folders && s.draft === prev.draft && s.catalogs === prev.catalogs && s.limits === prev.limits && s.settings === prev.settings && s.tools === prev.tools && s.comments === prev.comments) return;
    // Straight away, but only every so often while text is streaming in. New and deleted threads never wait,
    // so closing the app right after deleting one can't bring it back.
    if (s.threads.length !== prev.threads.length || Date.now() - last > wait) save();
    else if (!timer) timer = window.setTimeout(save, wait);
  });
}
