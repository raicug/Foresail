import type { Comeback } from "./updates";
import type { DesktopChat, ExportChat, ExportFrom, ImportEntry, ImportFrom } from "./importer";
import type { Kept } from "./memory";
import type { State } from "./store";
import type { Filled, Item, SharedTool, Save, Server, Tokens } from "./types";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { appDataDir } from "@tauri-apps/api/path";
import { listen } from "@tauri-apps/api/event";
import { answered } from "./retries";
import { getCurrentWebview, Webview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";

/** Something ssh wants to know before it connects. */
export interface SshAsk { question: string; kind: "trust" | "password" | "passphrase" | "other" }

export const desktop = isTauri();

export interface StartOptions {
  run: string;
  command: string;
  args: string[];
  cwd: string;
  input: string | null;
  keepOpen: boolean;
  /** The agent whose saved key and address to use. */
  server?: string;
  /** Looks things up on the web for its models, when the service can't. */
  search?: boolean;
  env?: Record<string, string>;
  /** Saved keys of shared tools, and the variables they go in. */
  secrets?: { id: string; name: string; as: string }[];
  /** Stays on this PC, also for a folder on another computer. That's every agent. */
  onPc?: boolean;
  /** The word that lets it use Foresail's own tools. */
  bridge?: string;
}
export interface Change {
  path: string;
  added: boolean;
  patch: string;
}
/** What an undo would do to one file. */
export interface Undo {
  root: string;
  path: string;
  kind: "changed" | "added" | "deleted";
  /** Someone else changed it too. */
  touched: boolean;
  now: string;
}
export interface Handlers {
  line: (run: string, stream: "out" | "err", line: string) => void;
  exit: (run: string, code: number | null) => void;
}

/** What was saved: everything but the conversations, and each of those by its thread. */
export interface Saved {
  state: (Omit<Partial<State>, "draft"> & { draft?: Partial<State["draft"]>; filed?: boolean }) | null;
  chats: Record<string, Item[]>;
}

/** Agents that are being started, and whether they were stopped before that was done. */
const starting = new Map<string, boolean>();

const real = {
  async listen(h: Handlers) {
    await listen<{ run: string; stream: "out" | "err"; line: string }>("agent-line", ({ payload: p }) => h.line(p.run, p.stream, p.line));
    await listen<{ run: string; code: number | null }>("agent-exit", ({ payload: p }) => h.exit(p.run, p.code));
    await listen<{ run: string; tries: number; status: number; said: string | null }>("service-answer", ({ payload: p }) => answered(p.run, p));
  },
  load: () => invoke<Saved>("load_state"),
  /** `state` is null when only conversations changed. */
  save: (state: string | null, chats: Record<string, string>, gone: string[]) => invoke<void>("save_state", { state, chats, gone }),
  find: (commands: string[]) => invoke<Record<string, string | null>>("find_commands", { commands }),
  async start(o: StartOptions) {
    starting.set(o.run, false);
    try {
      await invoke<void>("agent_start", { ...o });
      if (starting.get(o.run)) await invoke<void>("agent_stop", { run: o.run });
    } finally {
      starting.delete(o.run);
    }
  },
  /** What agents start for Foresail's own tools, and its first argument. */
  bridgeProgram: () => invoke<[string, string] | null>("bridge_program"),
  async onBridge(heard: (call: number, run: string, line: string) => void) {
    await listen<{ call: number; run: string; line: string }>("bridge-line", ({ payload: p }) => heard(p.call, p.run, p.line));
  },
  bridgeAnswer: (call: number, line: string) => invoke<void>("bridge_answer", { call, line }),
  /** Runs a command on another computer to the end. No code means it took too long. */
  sshRun: (id: string, cwd: string, script: string, input: string | null, limit: number) => invoke<{ code: number | null; out: string }>("ssh_run", { id, cwd, script, input, limit }),
  sshStop: (id: string, cwd: string) => invoke<void>("ssh_stop", { id, cwd }),
  write: (run: string, line: string) => invoke<void>("agent_write", { run, line }),
  finish: (run: string) => invoke<void>("agent_finish", { run }),
  stop(run: string) {
    // There may be nothing to stop yet, so it's stopped again as soon as there is.
    if (starting.has(run)) starting.set(run, true);
    return invoke<void>("agent_stop", { run });
  },
  repo: (cwd: string) => invoke<{ branch: string; has_commits: boolean; /** The top of the repository, and the way from there to this folder. */ root?: string; inside?: string } | null>("git_repo", { cwd }),
  changes: (cwd: string) => invoke<Change[]>("git_changes", { cwd }),
  worktree: (cwd: string, name: string) => invoke<{ path: string; branch: string }>("git_worktree", { cwd, name }),
  /** Whether each is a folder, a file or nothing on this PC. */
  pathsHere: (paths: string[]) => invoke<("folder" | "file" | null)[]>("paths_here", { paths }),
  /** Shows it in File Explorer. */
  /** What agents remember about a project, and everywhere. */
  memory: (project: string | null) => invoke<Kept[]>("memory", { project }),
  showPath: (path: string) => invoke<void>("show_path", { path }),
  folderExists: (path: string) => invoke<boolean>("folder_exists", { path }),
  importSessions: (from: ImportFrom) => invoke<DesktopChat[]>("import_sessions", { from }),
  importSession: (from: ImportFrom, id: string) => invoke<{ entries: ImportEntry[]; lastReply: string | null; spent: Tokens | null }>("import_session", { from, id }),
  /** What one of Codex's subagents has done so far. Nothing until it has begun. */
  codexHelper: (id: string) => invoke<{ name: string; state: "running" | "done" | "stopped"; entries: ImportEntry[] } | null>("codex_helper", { id }),
  /** How much of a chat Codex has in front of it, and how much fits. */
  codexFilled: (id: string) => invoke<(Filled & { total?: [number, number, number] | null }) | null>("codex_filled", { id }),
  importExportList: (path: string, from: ExportFrom) => invoke<ExportChat[]>("import_export_list", { path, from }),
  importExportRead: (path: string, from: ExportFrom, ids: string[]) => invoke<ExportChat[]>("import_export_read", { path, from, ids }),
  pickExport: () => open({ filters: [{ name: "Chat export", extensions: ["zip", "json"] }] }),
  chatFolder: (name: string) => invoke<string>("chat_folder", { name }),
  tidyChatFolder: (path: string) => invoke<void>("chat_folder_tidy", { path }),
  snapshot: (cwd: string) => invoke<{ root: string; id: string }>("snapshot", { cwd }),
  /** Which files differ between the two snapshots of a save. */
  filesChanged: (turn: Save) => invoke<string[]>("files_changed", { turn }),
  /** The changed lines between the two snapshots of a save, unless there are too many. */
  linesChanged: (turn: Save, most: number) => invoke<string | null>("lines_changed", { turn, most }),
  checkCommand: (script: string) => invoke<[string, string[], Record<string, string>]>("check_command", { script }),
  /** The checks a project most likely has. */
  suggestChecks: (path: string) => invoke<string | null>("check_suggest", { path }),
  /** The files in a folder, as paths from there. */
  listFiles: (cwd: string) => invoke<string[]>("list_files", { cwd }),
  /** The person's own files, in Downloads and such, newest first. */
  listOwn: () => invoke<string[]>("list_own"),
  /** What's in a folder anywhere on this PC. Folders end with a slash. */
  listFolder: (path: string) => invoke<string[]>("list_folder", { path }),
  /** Small files git leaves out, which a separate copy of the project would be missing. */
  suggestCopies: (path: string) => invoke<string[]>("copy_suggest", { path }),
  /** Says which ones couldn't be brought along. */
  copyFiles: (project: string, copy: string, files: string[]) => invoke<string[]>("copy_files", { project, copy, files }),
  suggestSetup: (path: string) => invoke<string | null>("setup_suggest", { path }),
  tidySnapshots: (turns: Save[]) => invoke<void>("snapshots_tidy", { turns }),
  undoPlan: (turns: Save[]) => invoke<Undo[]>("undo_plan", { turns }),
  undoApply: (turns: Save[], picks: Pick<Undo, "root" | "path" | "now">[]) => invoke<{ turns: Save[]; done: string[]; failed: string[] }>("undo_apply", { turns, picks }),
  versionChanges: (copy: string, project: string) => invoke<Change[]>("version_changes", { copy, project }),
  /** `dry` only says whether it would fit. */
  keepVersion: (copy: string, project: string, dry = false) => invoke<{ files: string[]; already: boolean; conflicts: string[] }>("keep_version", { copy, project, dry }),
  commit: (cwd: string, message: string) => invoke<void>("git_commit", { cwd, message }),
  /** Adds lines to a project's .gitignore. */
  ignore: (root: string, lines: string[]) => invoke<void>("git_ignore", { root, lines }),
  openTerminal(id: string, cwd: string, cols: number, rows: number, onData: (data: ArrayBuffer) => void) {
    const output = new Channel<ArrayBuffer>();
    output.onmessage = onData;
    return invoke<void>("terminal_open", { id, cwd, cols, rows, output });
  },
  writeTerminal: (id: string, data: string) => invoke<void>("terminal_write", { id, data }),
  resizeTerminal: (id: string, cols: number, rows: number) => invoke<void>("terminal_resize", { id, cols, rows }),
  endTerminal: (id: string) => invoke<void>("terminal_end", { id }),
  async onTerminalEnded(ended: (id: string) => void) {
    await listen<{ id: string }>("terminal-ended", ({ payload }) => ended(payload.id));
  },
  claudeExtras: () => invoke<State["extras"]>("claude_extras"),
  /** A file in one of the skill folders. */
  readSkill: (path: string, file: string) => invoke<string>("skill_read", { path, file }),
  saveToolSecrets: (id: string, values: Record<string, string>) => invoke<void>("tool_secrets_save", { id, values }),
  removeToolSecrets: (id: string, names: string[]) => invoke<void>("tool_secrets_remove", { id, names }),
  /** Copies one of Claude Code's tools, with its keys going straight into safe keeping. */
  adoptTool: (id: string, name: string) => invoke<Pick<SharedTool, "command" | "args" | "url" | "secrets">>("tool_adopt", { id, name }),
  modelSizes: () => invoke<[string, number][] | null>("model_sizes"),
  providerModels: (id: string) => invoke<{ status: number; body: string } | null>("provider_models", { id }),
  providerEfforts: (id: string, url?: string) => invoke<{ status: number; body: string } | null>("provider_efforts", { id, url }),
  providerSave: (id: string, url: string, kind: Server["kind"], key: string) => invoke<{ status: number; body: string }>("provider_save", { id, url, kind, key }),
  providerRemove: (id: string) => invoke<void>("provider_remove", { id }),
  loadRemote: () => invoke<string | null>("remote_load"),
  saveRemote: (secret: string | null) => invoke<void>("remote_save", { secret }),
  updateCheck: () => invoke<{ version: string; automatic: boolean; ready: boolean } | null>("update_check"),
  updateDownload: () => invoke<void>("update_download"),
  updateRelaunch: (quiet: boolean, page: Comeback) => invoke<void>("update_relaunch", { quiet, page }),
  /** What the app wanted back when it closed for an update. */
  cameBack: () => invoke<{ version: string; quiet: boolean; page: Comeback } | null>("came_back"),
  /** The window can be shown now, if it was waiting for that. */
  arrived: () => invoke<void>("arrived"),
  chime: () => invoke<void>("chime"),
  notify: (chat: string, title: string, text: string) => invoke<void>("notify", { chat, title, text }),
  /** A click on an alert. */
  async onOpenChat(open: (id: string) => void) {
    await listen<string>("open-chat", ({ payload }) => open(payload));
  },
  /** Whether closing the window leaves the app in the tray. */
  /** Does something with a chat's own window, or without an id, with the main one. */
  chatWindow: (id: string, what: "show" | "focus" | "minimize" | "maximize" | "drag" | "title" | "zoom" | "above" | "level" | "close", zoom?: number, title?: string) => invoke<void>("chat_window", { id, what, zoom, title }),
  /** Has the next window that asks for this address be a chat's. */
  expectWindow: (id: string, address: string) => invoke<void>("chat_window", { id, what: "expect", address }),
  async onChatWindowClosed(closed: (id: string) => void) {
    await listen<string>("chat-window-closed", ({ payload }) => closed(payload));
  },
  setTray: (on: boolean) => invoke<void>("tray_set", { on }),
  quit: () => invoke<void>("quit"),
  async onQuit(quit: () => void) {
    await listen("quit", quit);
  },
  /** Whether anything on this PC answers at a port. */
  previewReady: (port: number) => invoke<boolean>("preview_ready", { port }),
  /** Makes a port on another computer reachable, and says at which one here. */
  previewWay: (host: string, port: number) => invoke<number>("preview_way", { host, port }),
  /** What most likely starts a project. */
  previewSuggest: (path: string) => invoke<string | null>("preview_suggest", { path }),
  previewWindows: (cwd: string) => invoke<{ id: string; title: string; own: boolean }[]>("preview_windows", { cwd }),
  /** The inside of a window, or of this app's own: width, height, then its pixels. */
  previewPicture: (id: string | null) => invoke<ArrayBuffer>("preview_picture", { id }),
  /** Opens a browser nobody sees, for one run of an agent. It only shows pages on this PC. */
  pageOpen: (id: string) => invoke<void>("page_open", { id }),
  /** Tells it something in the language of browser developer tools. */
  pageAsk: async (id: string, method: string, params: object = {}) => JSON.parse((await invoke<string>("page_ask", { id, method, params: JSON.stringify(params) })) || "{}"),
  pageClose: (id: string) => invoke<void>("page_close", { id }),
  /** Names from the person's own SSH settings. */
  sshHosts: () => invoke<string[]>("ssh_hosts"),
  sshCheck: (host: string, commands: string[]) => invoke<{ asks: SshAsk | null; home: string; found: Record<string, string | null> }>("ssh_check", { host, commands }),
  /** Keys in the person's own .ssh folder. */
  sshKeys: () => invoke<string[]>("ssh_keys"),
  /** Whether ssh can use a file as a key. Gives the private half when the public one was picked. */
  sshCheckKey: (path: string) => invoke<string>("ssh_check_key", { path }),
  /** Which key a computer is reached with, until the app closes. Null is whatever ssh would use. */
  sshUseKey: (host: string, key: string | null) => invoke<void>("ssh_use_key", { host, key }),
  pickKey: () => open({ title: "Choose a private key" }) as Promise<string | null>,
  sshFolders: (host: string, path: string) => invoke<string[]>("ssh_folders", { host, path }),
  /** Answers what ssh asked, for the next time it connects. */
  sshAnswer: (host: string, question: string, answer: string, keep: boolean) => invoke<void>("ssh_answer", { host, question, answer, keep }),
  /** Lets go of a computer's saved password. */
  sshForget: (host: string) => invoke<void>("ssh_forget", { host }),
  /** Brings back saved passwords when the app starts. */
  sshRecall: (hosts: string[]) => invoke<void>("ssh_recall", { hosts }),
  /** Copies a file there, and says where it is now. */
  sshUpload: (host: string, path: string) => invoke<string>("ssh_upload", { host, path }),
  dataDir: () => appDataDir(),
  shellCommand: (script: string) => invoke<[string, string[]]>("shell_command", { script }),
  saveUpload: (name: string, data: string) => invoke<string>("save_upload", { name, data }),
  readUpload: (path: string) => invoke<string>("read_upload", { path }),
  removeUploads: (paths: string[]) => invoke<void>("remove_uploads", { paths }),
  pruneUploads: (keep: string[]) => invoke<void>("prune_uploads", { keep }),
  /** Every font on this PC, and whether all its letters are as wide as each other. */
  fontsInstalled: () => invoke<{ name: string; fixed: boolean }[]>("fonts_installed"),
  /** The font files that were added. */
  fontsAdded: () => invoke<string[]>("fonts_added"),
  /** Keeps a copy of a font file, and gives back what the copy is called. */
  fontAdd: (path: string) => invoke<string>("font_add", { path }),
  fontRead: (file: string) => invoke<ArrayBuffer>("font_read", { file }),
  fontRemove: (file: string) => invoke<void>("font_remove", { file }),
  /** Themes installed in VS Code and editors like it. */
  editorThemes: () => invoke<{ name: string; dark: boolean; path: string }[]>("editor_themes"),
  /** What's in them, each followed by the files it builds on. */
  editorThemesRead: (paths: string[]) => invoke<string[][]>("editor_themes_read", { paths }),
  pickFonts: async () => (await open({ multiple: true, title: "Choose font files", filters: [{ name: "Fonts", extensions: ["ttf", "otf", "woff", "woff2"] }] })) ?? [],
  setZoom: (zoom: number) => getCurrentWebview().setZoom(zoom),
  /** Files dragged over the window, and where they are once dropped. */
  onDrop: (over: (dragging: boolean) => void, drop: (paths: string[]) => void, own = "") =>
    (own ? new Webview(getCurrentWindow(), `chat-${own}`, { skip: true } as never) : getCurrentWebview()).onDragDropEvent(({ payload }) => {
      if (payload.type === "enter") over(payload.paths.length > 0);
      if (payload.type === "leave" || payload.type === "drop") over(false);
      if (payload.type === "drop") drop(payload.paths);
    }),
  pickFiles: async () => (await open({ multiple: true, title: "Attach files" })) ?? [],
  pickFolder: (title = "Choose a project folder") => open({ directory: true, title }) as Promise<string | null>,
};

export type Native = typeof real;

/** The Rust side. In a plain browser during development, a stand-in with sample threads. */
export let native: Native = real;
export async function connect() {
  if (!desktop && import.meta.env.DEV) native = (await import("./demo")).demo;
}

export const win = {
  minimize: () => desktop && getCurrentWindow().minimize(),
  maximize: () => desktop && getCurrentWindow().toggleMaximize(),
  drag: () => desktop && native.chatWindow("", "drag"),
  close: () => desktop && getCurrentWindow().close(),
};

export function openLink(url: string) {
  if (!/^https?:\/\//i.test(url)) return;
  if (desktop) openUrl(url);
  else window.open(url, "_blank", "noopener");
}
