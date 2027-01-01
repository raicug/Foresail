// Runs the app's own code in Node, with a stand-in for everything on the Rust side.
import { basename } from "node:path";
import { createServer } from "vite";

globalThis.window = globalThis;
globalThis.isTauri = true;
globalThis.document = { hasFocus: () => false, addEventListener() {}, querySelector: () => null, documentElement: { classList: { toggle() {} }, style: {} } };
globalThis.addEventListener ??= () => {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });

const callbacks = new Map();
const listeners = {};
let ids = 0;
/** What the pretend Rust side has been told to do, and what it does about it. */
export const rust = { calls: [], alive: new Map(), alerts: [], files: {}, snapshots: [], agent: () => {}, onWrite: () => {}, starting: async () => {}, saved: null };

const asked = new Map();
/** What an agent gets back when it uses one of the app's own tools. */
export async function use(run, name, args = {}) {
  const call = ++ids;
  const m = await new Promise((say) => (asked.set(call, say), listeners["bridge-line"]({ payload: { call, run, line: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) } })));
  if (m.error) return `ERROR ${m.error.message}`;
  return `${m.result.isError ? "ERROR " : ""}${m.result.content[0].text}`;
}
/** The names of the tools an agent was given. */
export async function given(run) {
  const call = ++ids;
  return (await new Promise((say) => (asked.set(call, say), listeners["bridge-line"]({ payload: { call, run, line: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' } })))).result.tools.map((t) => t.name);
}

const same = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => a[f] !== b[f]).sort();
export const answers = {
  "plugin:event|listen": ({ event, handler }) => void (listeners[event] = callbacks.get(handler)),
  load_state: () => rust.saved ?? { state: null, chats: {} },
  async agent_start(o) {
    await rust.starting(o);
    rust.alive.set(o.run, o);
    const say = (m) => listeners["agent-line"]({ payload: { run: o.run, stream: "out", line: typeof m === "string" ? m : JSON.stringify(m) } });
    const answers = (tries, status, said = null) => listeners["service-answer"]({ payload: { run: o.run, tries, status, said } });
    const exit = (code = 0) => rust.alive.delete(o.run) && listeners["agent-exit"]({ payload: { run: o.run, code } });
    const print = (line) => listeners["agent-line"]({ payload: { run: o.run, stream: "err", line } });
    // After the window has heard that it started.
    setTimeout(() => rust.alive.has(o.run) && rust.agent({ ...o, say, print, exit, answers }), 5);
  },
  agent_stop: ({ run }) => void rust.alive.delete(run),
  agent_write: (o) => rust.onWrite?.(o),
  bridge_program: () => ["C:/Foresail.exe", "--agent-tools"],
  bridge_answer: ({ call, line }) => void asked.get(call)?.(JSON.parse(line)),
  ssh_run: (o) => rust.sshRun(o),
  read_upload: ({ path }) => btoa(rust.files[path] ?? ""),
  ssh_check: () => rust.ssh(),
  ssh_upload: ({ path }) => `/up/${path.split(/[\\/]/).pop()}`,
  snapshot: ({ cwd }) => ({ root: cwd, id: String(rust.snapshots.push({ ...rust.files }) - 1) }),
  files_changed: ({ turn }) => same(rust.snapshots[turn.before], rust.snapshots[turn.after]),
  lines_changed: () => rust.lines ?? null,
  check_command: ({ script }) => ["checks", [script], { CI: "1" }],
  copy_files: () => rust.missed ?? [],
  undo_apply: () => rust.undone,
  shell_command: ({ script }) => ["shell", [script]],
  keep_version: () => (Object.assign(rust.files, rust.kept.files.length ? { kept: "x" } : {}), rust.kept),
  codex_helper: ({ id }) => rust.helpers?.[id] ?? null,
  codex_filled: ({ id }) => rust.filled?.[id] ?? null,
  notify: ({ text }) => void rust.alerts.push(text),
};
globalThis.__TAURI_INTERNALS__ = {
  transformCallback: (f) => (callbacks.set(++ids, f), ids),
  invoke: async (name, args) => {
    rust.calls.push([name, args]);
    return answers[name]?.(args) ?? null;
  },
  metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
};

// Test files run at the same time, and would trip over each other in one folder.
export const server = await createServer({ cacheDir: `node_modules/.vite/${basename(process.argv[1])}`, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
export const [store, runner, alerts, team, commands, workflows, bridge] = await Promise.all(["store", "runner", "alerts", "team", "commands", "workflows", "bridge"].map((f) => server.ssrLoadModule(`/src/lib/${f}.ts`)));
await runner.connectRunner();
await alerts.connectAlerts();
await bridge.connectBridge();

export const chat = (id) => store.useStore.getState().threads.find((t) => t.id === id);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, limit = 5000) {
  for (const end = Date.now() + limit; Date.now() < end; await sleep(5)) if (what()) return;
  throw new Error(`Waited too long for ${what}`);
}

/** Starts over with one chat. */
export function fresh(thread = {}, agents) {
  Object.assign(rust, { calls: [], alerts: [], files: {}, snapshots: [], agent: () => {}, onWrite: () => {}, starting: async () => {}, sshRun: () => ({ code: 0, out: "" }) });
  rust.alive.clear();
  const { settings, agents: usual } = store.useStore.getState();
  store.useStore.setState({
    view: { page: "home" },
    agents: agents ?? usual,
    settings: { ...settings, autoName: false, notes: false, team: { ...team.DEFAULT_TEAM, fixes: 1 } },
    threads: [{ id: "c", title: "Chat", titled: true, projectId: "p", cwd: "C:/p", agentId: "claude", model: "", mode: "full", plan: false, sessions: {}, items: [], status: "idle", unread: false, settled: false, queue: [], updatedAt: 0, ...thread }],
  });
}

/** Claude Code finishing a turn. */
export const claudeSays = (say, text) => {
  say({ type: "system", subtype: "init", session_id: "s1" });
  say({ type: "assistant", uuid: "r1", message: { content: [{ type: "text", text }] } });
  say({ type: "result", subtype: "success", result: text, usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 3 } });
};
