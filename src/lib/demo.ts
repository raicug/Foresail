/** Sample threads for looking at the interface in a browser. Never part of the built app. */
import { own } from "./frames";
import type { Handlers, Native } from "./native";
import type { Item, Thread } from "./types";

const now = Date.now();
const min = 60_000;
const base = { cwd: "D:/code/harbor", model: "", mode: "ask" as const, plan: false, sessions: {}, unread: false, settled: false, queue: [] };

const threads: Thread[] = [
  { ...base, id: "t1", title: "Rate limit the public search endpoint", projectId: "p1", branch: "foresail/search-rate-limit", agentId: "claude", status: "waiting", updatedAt: now - 1 * min, items: [
    { id: "1", kind: "user", text: "Add a rate limit to the public search endpoint. 60 requests a minute per API key." },
    { id: "2", kind: "tool", label: "Read", detail: "src/routes/search.ts", state: "done", output: "export const search = router.get('/search', handler)" },
    { id: "3", kind: "tool", label: "Search", detail: "rateLimit|throttle", state: "done", output: "No matches" },
    { id: "4", kind: "text", agentId: "claude", text: "Search has no limit today. I added a sliding window of 60 requests a minute per API key. The counters need a new table, so I have to run the migration." },
    { id: "5", kind: "tool", label: "Edit", detail: "src/routes/search.ts", state: "done" },
    { id: "6", kind: "ask", tool: "Bash", label: "Run", detail: "npm run db:migrate", input: {}, state: "open" },
  ] },
  { ...base, id: "t8", title: "Translate the site into French", projectId: "p1", branch: "foresail/french", agentId: "claude", status: "working", startedAt: now - 1.4 * min, updatedAt: now - 0.5 * min, items: [
    { id: "1", kind: "user", text: "/swarm translate the site into French" },
    { id: "2", kind: "tool", label: "Search", detail: "src/pages/**/*.tsx", state: "done", output: "6 files" },
    { id: "3", kind: "text", agentId: "claude", text: "Every page has its own text file, so each one can be translated on its own. I'll start with these six." },
    ...([["Translate the home page", "Edit", "text/fr/home.json"], ["Translate the booking form", "Read", "src/pages/booking.tsx"], ["Translate the ferry times", "Edit", "text/fr/ferries.json"], ["Translate the prices", "Run", "npm test -- prices"], ["Translate the help pages", "Read", "text/en/help.json"], ["Translate the emails", "Write", "text/fr/emails.json"]] as const).map(([task, label, detail], i): Item => ({
      id: `h${i}`, kind: "helper", task, type: "general-purpose", prompt: `${task} into French. Keep names and prices as they are.`, startedAt: now - (72 - i * 2) * 1000, taskId: `h${i}`,
      ...(i === 3 ? { state: "done", seconds: 48, reply: "All prices are translated, and their tests pass." } : { state: "running" }),
      steps: [{ id: "s", kind: "tool", label, detail, state: i === 3 ? "done" : "running" }],
    })),
  ] },
  { ...base, id: "t2", title: "Sync offline edits on reconnect", projectId: "p1", branch: "foresail/offline-sync", agentId: "codex", status: "working", startedAt: now - 2 * min, updatedAt: now - 2 * min, items: [
    { id: "1", kind: "user", text: "Notes typed offline are lost on reload. Queue edits locally and sync them when we reconnect." },
    { id: "2", kind: "thinking", text: "Edits go straight to the API. I need a queue that survives a reload, so IndexedDB." },
    { id: "3", kind: "tool", label: "Read", detail: "src/notes/store.ts", state: "done" },
    { id: "4", kind: "tool", label: "Edit", detail: "src/notes/queue.ts", state: "done" },
    { id: "5", kind: "tool", label: "Run", detail: "npm test -- notes", state: "running" },
  ] },
  { ...base, id: "t3", title: "Fix the flaky checkout test", projectId: "p1", branch: "main", agentId: "claude", status: "idle", unread: true, updatedAt: now - 24 * min, items: [
    { id: "1", kind: "user", text: "The checkout test fails about one run in ten. Find out why and fix it.", saves: [{ root: "D:/code/harbor", before: "a", after: "b" }] },
    { id: "2", kind: "tool", label: "Run", detail: "npx vitest run checkout --repeat 40", state: "failed", output: "3 of 40 runs failed\nExpected 'paid', received 'pending'" },
    { id: "3", kind: "tool", label: "Edit", detail: "test/checkout.test.ts", state: "done" },
    { id: "4", kind: "text", agentId: "claude", text: "The test read the order before the payment webhook had been handled, so it passed only when the webhook won the race.\n\nIt now waits for the order to change state instead of sleeping for 200 ms.\n\n| Check | Result |\n| --- | --- |\n| Checkout test, 200 runs | All passed |\n| Full suite | 312 passed |\n\nThe fix is one helper in `test/checkout.test.ts`:\n\n```ts\nawait waitFor(() => orders.get(id).status === \"paid\");\n```" },
    { id: "5", kind: "end", seconds: 134 },
    { id: "6", kind: "user", text: "Is anything else in the suite waiting with a sleep?" },
    { id: "7", kind: "text", agentId: "claude", text: "Two more, both in the refunds tests. They haven't failed yet, but they have the same race. Want me to change them too?" },
    { id: "8", kind: "end", seconds: 19 },
  ] },
  { ...base, id: "t4", title: "Rewrite the quickstart guide", projectId: "p2", agentId: "opencode", status: "idle", updatedAt: now - 130 * min, items: [{ id: "1", kind: "user", text: "Rewrite the quickstart so someone can follow it in five minutes." }] },
  { ...base, id: "t5", title: "Export notes as CSV", projectId: "p2", agentId: "gemini", status: "idle", limited: { until: now + 31 * 60 * min, agentId: "gemini", message: { text: "Add a CSV export to the notes list." } }, updatedAt: now - 300 * min, items: [
    { id: "1", kind: "user", text: "Add a CSV export to the notes list." },
    { id: "2", kind: "error", text: "Individual quota reached. Resets in 31h0m14s." },
  ] },
  { ...base, id: "t7", title: "Add keyboard shortcuts", projectId: "p2", agentId: "codex", team: true, status: "working", startedAt: now - 3 * min, updatedAt: now - 3 * min, items: [
    { id: "1", kind: "user", text: "Add keyboard shortcuts for making, finding and deleting notes." },
    { id: "2", kind: "step", role: "plan", agentId: "codex", model: "GPT-6.3-Astra", state: "done" },
    { id: "3", kind: "tool", label: "Read", detail: "src/notes/list.tsx", state: "done" },
    { id: "4", kind: "text", agentId: "codex", text: "## Plan\n\n1. Add `src/keys.ts`, with one list of shortcuts.\n2. Listen for them in `src/app.tsx`, except while someone is typing.\n3. Show each one beside its action in the menu.\n\nCtrl+N makes a note, Ctrl+K finds one, and Delete removes the one that's selected. Deleting can be undone for ten seconds." },
    { id: "5", kind: "step", role: "code", agentId: "claude", model: "Haiku 5.5", state: "done" },
    { id: "6", kind: "tool", label: "Write", detail: "src/keys.ts", state: "done" },
    { id: "7", kind: "tool", label: "Edit", detail: "src/app.tsx", state: "done" },
    { id: "8", kind: "tool", label: "Edit", detail: "src/notes/menu.tsx", state: "done" },
    { id: "9", kind: "text", agentId: "claude", text: "All three shortcuts work, and each is shown in the menu. They do nothing while you're typing in a note, so Delete still deletes text there." },
    { id: "10", kind: "step", role: "check", agentId: "opencode", model: "DeepSeek V4.1 Flash", state: "running" },
    { id: "11", kind: "tool", label: "Run", detail: "npm test", state: "done" },
    { id: "12", kind: "tool", label: "Read", detail: "src/keys.ts", state: "running" },
  ] },
  { ...base, id: "t6", title: "Upgrade to Node 24", projectId: "p1", branch: "main", agentId: "codex", status: "idle", settled: true, updatedAt: now - 2000 * min, items: [{ id: "1", kind: "user", text: "Upgrade to Node 24." }] },
  ...["Paginate the notes list", "Cache avatars", "Log slow queries", "Move emails to templates", "Tidy the build script", "Add a health check"].map((title, i): Thread => ({ ...base, id: `m${i}`, title, projectId: "p1", branch: "main", agentId: i % 2 ? "codex" : "claude", status: "idle", updatedAt: now - (400 + i * 300) * min, items: [{ id: "1", kind: "user", text: title }] })),
  ...["Plan a week of dinners", "Names for a running club"].map((title, i): Thread => ({ ...base, id: `n${i}`, title, projectId: "", cwd: "C:/Users/you/.foresail/chats", agentId: "claude", status: "idle", pinned: !i, updatedAt: now - (90 + i * 700) * min, items: [{ id: "1", kind: "user", text: title }] })),
];

const patch = (a: string) => a.trim();
let h: Handlers;
const emit = (run: string, o: unknown) => h.line(run, "out", JSON.stringify(o));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const answers = new Map<string, () => void>();
const stopped = new Set<string>();
const shells = new Map<string, (text: string) => void>();

async function pretend(run: string) {
  await wait(500);
  emit(run, { type: "system", subtype: "init", session_id: "demo" });
  emit(run, { type: "assistant", message: { content: [{ type: "tool_use", id: run + "a", name: "Read", input: { file_path: "README.md" } }] } });
  await wait(900);
  emit(run, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: run + "a", content: "# Harbor" }] } });
  emit(run, { type: "control_request", request_id: run + "q", request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "npm test" } } });
  await new Promise<void>((r) => answers.set(run, r));
  const text = "This is a sample reply, because agents only run in the desktop app. **Formatting** works, and so does `code`.";
  for (const word of text.split(/(?<= )/)) {
    if (stopped.has(run)) return;
    emit(run, { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: word } } });
    await wait(40);
  }
  emit(run, { type: "assistant", message: { content: [{ type: "text", text }] } });
  emit(run, { type: "result", subtype: "success", result: text });
}

/** Made-up themes, as if they were in VS Code. */
const THEMES = [["Harbour Night", "#12222e", "#dbe7ee", "#e8a33d"], ["Lantern", "#231a12", "#f0e2cf", "#f28c38"], ["Moss", "#1a211a", "#dde5d4", "#8fb573"], ["Pier", "#262a33", "#d5dae5", "#6ea2f7"], ["Sandbar", "#f4ead6", "#3b3325", "#a8571b"], ["Shoreline", "#f3f7f9", "#1d2f38", "#0a7a8f"]];

export const demo: Native = {
  async listen(handlers) { h = handlers; },
  load: async () => ({ chats: {}, state: {
    threads,
    projects: [{ id: "p1", name: "harbor", path: "D:/code/harbor" }, { id: "p2", name: "fieldnotes", path: "D:/code/fieldnotes" }],
    draft: { projectId: "p1" },
  } }),
  save: async () => {},
  find: async (c) => Object.fromEntries(c.map((x) => [x, `C:/tools/${x}.exe`])),
  start: async ({ run, args, command }) => {
    const later = (hours: number) => new Date(now + hours * 60 * min).toISOString();
    // Git, the way hub.ts asks.
    if (command === "git" && args[0] === "-c") {
      const said = args.includes("status") ? "# branch.oid 1\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +2 -1" : args.at(-1) === "remote" ? "origin" : args.includes("ls-files") ? ".env\nkeys/lighthouse.pem" : "";
      return h.line(run, "out", said), h.exit(run, 0);
    }
    if (command === "gh" && args[0] === "api" && args[1].startsWith("user")) {
      const repo = (full_name: string, description: string, hours: number, hidden = false) => ({ full_name, description, private: hidden, pushed_at: later(-hours) });
      return h.line(run, "out", JSON.stringify(args[1] === "user" ? { login: "ada", id: 1 } : args[1].startsWith("user/orgs") ? [{ login: "harbour-club" }] : [repo("ada/harbor", "Berths, tides and bookings", 2), repo("ada/lantern", "Lights that follow the sunset", 30, true), repo("harbour-club/tide-tables", "Tide times for every port we visit", 75), repo("ada/dotfiles", "", 400, true), repo("harbour-club/website", "What visitors see first", 900)])), h.exit(run, 0);
    }
    if (command === "git" && args[0] === "remote") return h.line(run, "out", "origin\thttps://github.com/ada/harbor.git (fetch)"), h.exit(run, 0);
    if (command === "gh") {
      const one = (number: number, title: string, login: string, hours: number) => ({ number, title, author: { login }, updatedAt: later(-hours), labels: [], state: "OPEN", url: `https://github.com/ada/harbor/${args[0] === "pr" ? "pull" : "issues"}/${number}`, body: title, comments: [] });
      const all = args[0] === "api" ? [] : args[0] === "pr" ? [one(48, "Show tide times on the map", "joan", 5)] : [one(51, "Search is slow with a lot of boats", "grace", 1), one(50, "Dates are a day off in New Zealand", "alan", 20), one(43, "Let people export their bookings", "katherine", 70)];
      return h.line(run, "out", JSON.stringify(args[1] === "view" ? (all.find((i) => String(i.number) === args[2]) ?? all[0]) : all)), h.exit(run, 0);
    }
    if (args[0] === "models") {
      for (const [slug, name, levels] of [["gemini-4-neon", "Gemini 4 Neon", "Low Medium High XHigh"], ["gemini-4-hydrogen", "Gemini 4 Hydrogen", "Low Medium High XHigh"], ["claude-opus-5-5", "Claude Opus 5.5", "Low Medium High"]]) for (const l of levels.split(" ")) h.line(run, "out", `${slug}-${l.toLowerCase()}\t${name} (${l})`);
      return h.exit(run, 0);
    }
    if (args[0] === "usage") {
      const bucket = (window: string, remaining_fraction: number, hours: number) => ({ window, remaining_fraction, reset_time: later(hours) });
      emit(run, { status: "SUCCESS", command: { data: { groups: [{ name: "Gemini Models", buckets: [bucket("weekly", 0.66, 90), bucket("5h", 0.88, 3)] }, { name: "Claude and GPT models", buckets: [bucket("weekly", 0.99, 90), bucket("5h", 1, 5)] }] } } });
      return h.exit(run, 0);
    }
    if (args.includes("app-server")) emit(run, { id: 1, result: { rateLimits: { primary: { usedPercent: 5, windowDurationMins: 300, resetsAt: Date.parse(later(4)) / 1000 }, secondary: { usedPercent: 26, windowDurationMins: 10_080, resetsAt: Date.parse(later(130)) / 1000 } }, rateLimitResetCredits: { availableCount: 2, credits: [70, 400].map((h) => ({ status: "available", expiresAt: Date.parse(later(h)) / 1000 })) } } });
    if (args.includes("--strict-mcp-config")) emit(run, { response: { request_id: "get_usage", response: { rate_limits: { five_hour: { utilization: 40, resets_at: later(2) }, seven_day: { utilization: 80, resets_at: later(60) } } } } });
    if (!args.includes("--strict-mcp-config")) return void pretend(run);
    const model = (value: string, displayName: string, description = "") => ({ value, displayName, description, supportsEffort: !value.includes("sonnet"), supportedEffortLevels: ["low", "medium", "high", "xhigh", "max"] });
    emit(run, { type: "control_response", response: { response: { account: { subscriptionType: "Sample plan" }, commands: [{ name: "compact", description: "Free up context by summarizing the conversation so far" }, { name: "context", description: "Show current context usage" }], models: [model("default", "Default (recommended)", "Opus 5.5 · Best for everyday, complex tasks"), model("opus", "Opus 5.5", "For complex work and everyday tasks"), model("haiku", "Haiku 5.5", "Fastest for quick answers"), model("claude-opus-5", "Opus 5"), model("claude-sonnet-5", "Sonnet 5")] } } });
  },
  write: async (run) => answers.get(run)?.(),
  finish: async () => {},
  stop: async (run) => void stopped.add(run),
  repo: async () => ({ branch: "main", has_commits: true }),
  changes: async () => [
    { path: "test/checkout.test.ts", added: false, patch: patch(`
@@ -14,9 +14,9 @@ describe("checkout", () => {
   const id = await checkout(cart);
   await webhook.deliver(id);
-  await sleep(200);
+  await waitFor(() => orders.get(id).status === "paid");
 
-  expect(orders.get(id).status).toBe("paid");
+  expect(orders.get(id)).toMatchObject({ status: "paid", total: 4200 });
 });`) },
    { path: "test/helpers/wait-for.ts", added: true, patch: patch(`
@@ -0,0 +1,7 @@
+export async function waitFor(ready: () => boolean, limit = 5000) {
+  const end = Date.now() + limit;
+  while (!ready()) {
+    if (Date.now() > end) throw new Error("Timed out waiting");
+    await new Promise((r) => setTimeout(r, 10));
+  }
+}`) },
  ],
  folderExists: async () => true,
  pathsHere: async (paths) => paths.map((p) => (/missing|[ ,.]$/.test(p) || / /.test(p.replace("my game", "")) ? null : /\.\w+$/.test(p) ? "file" : "folder")),
  memory: async (project) => {
    const one = (kind: "claude" | "codex" | "told", by: string, path: string, text: string, hours: number, everywhere = false) => ({ kind, by, everywhere, path, text, at: now - hours * 60 * min });
    const own = "C:/Users/you/.claude/projects/D--code-harbor/memory";
    return [
      ...(project ? [
        one("claude", "Claude", `${own}/MEMORY.md`, "- [Tests need the database](tests-need-the-database.md), start it first\n- [Tide times are in UTC](tide-times-are-utc.md), shown in the port's own time\n- [Short replies](short-replies.md), no long summaries", 3),
        one("claude", "Claude", `${own}/tests-need-the-database.md`, "---\nname: tests-need-the-database\ndescription: npm test fails with a timeout unless the database is running\n---\n\nRun `npm run db` before `npm test`. Without it, every checkout test times out after **30 seconds** and it looks like a real failure.\n\nFound out while fixing the flaky checkout test.", 3),
        one("claude", "Claude", `${own}/tide-times-are-utc.md`, "---\nname: tide-times-are-utc\ndescription: Tide times are kept in UTC and only changed when they're shown\n---\n\nSee `src/tides.ts`.", 30),
        one("claude", "Claude", `${own}/short-replies.md`, "---\nname: short-replies\ndescription: Keep replies short, and leave out the summary at the end\n---\n\nAsked for twice.", 200),
        one("told", "Codex and others", `${project}/AGENTS.md`, "# Harbor\n\nRun `npm run lint` before you finish. Prices are in cents.", 400),
      ] : []),
      one("told", "Claude", "C:/Users/you/.claude/CLAUDE.md", "Use British spelling. Ask before adding a dependency.", 900, true),
    ];
  },
  showPath: async (path) => console.info("show", path),
  importSessions: async () => [],
  importSession: async () => ({ entries: [], lastReply: null, spent: null }),
  chime: async () => console.info("A sound"),
  notify: async (_, title, text) => console.info(`${title}: ${text}`),
  onOpenChat: async () => {},
  updateCheck: async () => ({ version: "9.9.9", automatic: true, ready: false }),
  updateDownload: () => new Promise((r) => setTimeout(r, 1500)),
  updateRelaunch: async () => location.reload(),
  cameBack: async () => null,
  arrived: async () => {},
  importExportList: async () => [],
  codexHelper: async () => null,
  codexFilled: async () => null,
  importExportRead: async () => [],
  pickExport: async () => null,
  chatFolder: async (name) => `D:/chats/${name}`,
  tidyChatFolder: async () => {},
  worktree: async (_c, name) => ({ path: `D:/copies/${name}`, branch: `foresail/${name}` }),
  snapshot: async (root) => ({ root, id: "same" }),
  filesChanged: async () => [],
  linesChanged: async () => null,
  checkCommand: async (script) => ["cmd", [script], {}],
  setTray: async () => {},
  quit: async () => {},
  onQuit: async () => {},
  listFiles: async () => ["README.md", "package.json", "src/App.tsx", "src/lib/parse.ts", "src/lib/store.ts", "src/components/Composer.tsx", "tests/parse test.ts"],
  listOwn: async () => ["C:\\Users\\you\\Downloads\\invoice (1).pdf", "C:\\Users\\you\\Desktop\\notes.txt"],
  listFolder: async (path) => [`${path}Photos\\`, `${path}todo.txt`],
  suggestCopies: async () => [".env", "web/.env.local"],
  copyFiles: async () => [],
  suggestSetup: async () => "npm ci",
  suggestChecks: async () => "npm test",
  tidySnapshots: async () => {},
  undoPlan: async () => [
    { root: "D:/code/harbor", path: "test/checkout.test.ts", kind: "changed", touched: false, now: "1" },
    { root: "D:/code/harbor", path: "test/helpers/wait-for.ts", kind: "added", touched: false, now: "2" },
    { root: "D:/code/harbor", path: "test/helpers/sleep.ts", kind: "deleted", touched: false, now: "" },
    { root: "D:/code/harbor", path: "package.json", kind: "changed", touched: true, now: "3" },
  ],
  undoApply: async (_, picks) => ({ turns: [{ root: "D:/code/harbor", before: "b", after: "a" }], done: picks.map((p) => p.path), failed: [] }),
  loadRemote: async () => null,
  saveRemote: async () => {},
  versionChanges: async (copy) => (await demo.changes(copy)).slice(copy.length % 2),
  keepVersion: async (copy) => ({ files: (await demo.versionChanges(copy, "")).map((c) => c.path), already: false, conflicts: [] }),
  commit: async () => {},
  ignore: async () => {},
  openTerminal: async (id, cwd, _c, _r, onData) => {
    shells.set(id, (text) => onData(new TextEncoder().encode(text).buffer));
    shells.get(id)!(`Sample terminal. The desktop app opens a real shell here.\r\n\x1b[32m${cwd}\x1b[0m> `);
  },
  writeTerminal: async (id, data) => shells.get(id)?.(data === "\r" ? "\r\n> " : data),
  resizeTerminal: async () => {},
  endTerminal: async (id) => void shells.delete(id),
  onTerminalEnded: async () => {},
  shellCommand: async (script) => ["shell", [script]],
  saveUpload: async (name) => name,
  readUpload: async () => "",
  removeUploads: async () => {},
  pruneUploads: async () => {},
  setZoom: async () => {},
  fontsInstalled: async () => [["Arial"], ["Cascadia Code", 1], ["Consolas", 1], ["Georgia"], ["Segoe UI"], ["Trebuchet MS"]].map(([name, fixed]) => ({ name: name as string, fixed: !!fixed })),
  fontsAdded: async () => [],
  fontAdd: async () => "",
  fontRead: async () => new ArrayBuffer(0),
  fontRemove: async () => {},
  pickFonts: async () => [],
  editorThemes: async () => THEMES.map(([name, ground]) => ({ name, dark: ground < "#8", path: name })),
  editorThemesRead: async (paths) => paths.map((p) => THEMES.filter(([name]) => name === p).map(([, ground, ink, accent]) => JSON.stringify({ colors: { "editor.background": ground, "editor.foreground": ink, "button.background": accent } }))),
  readSkill: async () => "",
  chatWindow: async (id, what) => void (what === "close" && own.get(id)?.close()),
  expectWindow: async () => {},
  onChatWindowClosed: async (closed) => void setInterval(() => own.forEach((w, id) => w.closed && closed(id)), 300),
  previewReady: async () => false,
  previewWay: async (_, port) => port,
  previewSuggest: async () => "npm run dev",
  previewWindows: async () => [{ id: "1", title: "Weather Station", own: true }, { id: "2", title: "Notes", own: false }],
  previewPicture: async () => {
    const data = new Uint8Array(8 + 480 * 300 * 4).fill(210);
    new Uint32Array(data.buffer, 0, 2).set([480, 300]);
    return data.buffer;
  },
  pageOpen: async () => {},
  pageAsk: async () => ({}),
  pageClose: async () => {},
  sshHosts: async () => ["studio", "me@192.168.1.20"],
  sshCheck: async (_, commands) => ({ asks: null, home: "/home/me", found: Object.fromEntries(commands.map((c) => [c, ["claude", "codex"].includes(c) ? `/usr/bin/${c}` : null])) }),
  sshKeys: async () => ["C:/Users/me/.ssh/id_ed25519", "C:/Users/me/.ssh/studio"],
  sshCheckKey: async (path) => path,
  sshUseKey: async () => {},
  pickKey: async () => "D:/keys/studio",
  sshFolders: async (_, path) => (path === "/home/me" ? ["bakery-site", "notes", "weather-station"] : []),
  sshAnswer: async () => {},
  sshForget: async () => {},
  sshRun: async () => ({ code: 0, out: "" }),
  sshStop: async () => {},
  bridgeProgram: async () => null,
  onBridge: async () => {},
  bridgeAnswer: async () => {},
  sshRecall: async () => {},
  sshUpload: async (_, path) => path,
  saveToolSecrets: async () => {},
  removeToolSecrets: async () => {},
  adoptTool: async () => ({ command: "npx", args: ["-y", "sample-tool"], secrets: ["API_KEY"] }),
  claudeExtras: async () => ({ codex: [{ name: "docs-search", on: true }, { name: "browser", on: true }], tools: ["playwright", "photoshop"], skills: ([{ folder: "frontend-design", name: "frontend-design", hint: "Guidance for distinctive visual design." }] as { folder: string; name: string; hint: string }[]).map((s, i) => ({ ...s, from: [i % 3 === 2 ? "codex" as const : "claude" as const], path: `C:\\Users\\you\\.claude\\skills\\${s.folder}\\SKILL.md` })) }),
  modelSizes: async () => null,
  providerModels: async () => null,
  providerEfforts: async () => null,
  providerSave: async () => ({ status: 401, body: "" }),
  providerRemove: async () => {},
  dataDir: async () => "",
  onDrop: async () => () => {},
  pickFiles: async () => ["D:/notes/brief.pdf"],
  pickFolder: async () => "D:/code/new-project",
};
