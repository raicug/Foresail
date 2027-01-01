import assert from "node:assert/strict";
import { after, test } from "node:test";
import { answers, chat, fresh, runner, rust, server, sleep, store, until } from "./app.mjs";

const { answerAsk } = await server.ssrLoadModule("/src/lib/adapters.ts");
const { acpOptions, agySaid } = await server.ssrLoadModule("/src/lib/agy.ts");
after(() => server.close());

const say = (o, m) => o.say(JSON.stringify({ jsonrpc: "2.0", ...m }));
/** One message to a pretend `agy acp`. Gives back what it was started with and told. */
async function play(thread, { args, options, allow, refuse = () => false, now, config } = {}) {
  fresh({ agentId: "gemini", ...thread });
  const before = store.useStore.getState().agents;
  if (args) store.useStore.setState({ agents: before.map((a) => (a.id === "gemini" ? { ...a, args } : a)) });
  const told = [];
  let started, answer, prompt;
  let over = false;
  rust.agent = (o) => {
    started = o.args;
    const handle = (line) => {
      const m = JSON.parse(line);
      told.push(m);
      const finish = () => (say(o, { id: prompt, result: { stopReason: "end_turn" } }), o.exit(0), (over = true));
      if (m.method === "initialize") say(o, { id: m.id, result: {} });
      if (m.method === "session/new") say(o, { id: m.id, result: { sessionId: "s", configOptions: config ?? [{ id: "mode" }, { id: "model" }] } });
      if (m.method === "session/set_config_option") say(o, { id: m.id, ...(refuse(m.params) ? { error: { message: "no" } } : { result: now ? { configOptions: [{ id: m.params.configId, currentValue: now }] } : {} }) });
      if (m.method === "session/prompt") {
        prompt = m.id;
        if (options) say(o, { id: 900, method: "session/request_permission", params: { toolCall: { name: "run_command", rawInput: { CommandLine: "npm test" } }, options } });
        else finish();
      }
      if (m.id === 900) (answer = m.result.outcome), finish();
    };
    rust.onWrite = ({ run, line }) => run === o.run && queueMicrotask(() => handle(line));
    queueMicrotask(() => handle(o.input));
  };
  runner.send("c", "go");
  if (options) {
    await until(() => chat("c").status === "waiting");
    const ask = chat("c").items.find((i) => i.kind === "ask");
    await answerAsk(ask.id.split(":ask:")[0], "c", ask, allow);
  }
  await until(() => over || chat("c").status === "failed");
  await sleep(20);
  store.useStore.setState({ agents: before });
  return {
    args: started,
    answer: answer?.optionId ?? answer?.outcome,
    set: told.filter((m) => m.method === "session/set_config_option").map((m) => `${m.params.configId}=${m.params.value}`),
    folder: told.find((m) => m.method === "session/new")?.params.cwd,
    sent: told.some((m) => m.method === "session/prompt"),
    items: chat("c").items,
  };
}

test("a yes to agy is for one time, and a no is never a yes", async () => {
  const [always, once, no] = [{ optionId: "a", kind: "allow_always" }, { optionId: "b", kind: "allow_once" }, { optionId: "c", kind: "reject_once" }];
  assert.equal((await play({}, { options: [always, once, no], allow: true })).answer, "b");
  assert.equal((await play({}, { options: [always, once, no], allow: false })).answer, "c");
  assert.equal((await play({}, { options: [once, always], allow: false })).answer, "cancelled");
  assert.equal((await play({}, { options: [always, no], allow: true })).answer, "cancelled");
  assert.equal((await play({}, { options: [{ optionId: "allow-always" }, { optionId: "allow" }, { optionId: "deny" }], allow: true })).answer, "allow");
});

test("agy isn't sent anything when it can't be held to planning", async () => {
  const refused = await play({ plan: true }, { refuse: (p) => p.configId === "mode" });
  assert.equal(refused.sent, false);
  assert.match(refused.items.find((i) => i.kind === "error").text, /couldn't be switched to planning only/);
  assert.equal((await play({ plan: true }, { now: "auto" })).sent, false, "it says it did, and didn't");
  const asked = await play({ plan: true, mode: "full" }, { config: [], args: ["--dangerously-skip-permissions", "-p", "{prompt}"] });
  assert.deepEqual([asked.args, asked.set, asked.sent], [["acp"], ["mode=plan"], true]);
  assert.deepEqual((await play({ mode: "full" })).args, ["acp", "--dangerously-skip-permissions"]);
  const auto = await play({ mode: "auto" }, { refuse: (p) => p.value === "auto" });
  assert.deepEqual([auto.set, auto.sent], [["mode=auto", "mode=default"], true]);
});

test("agy keeps the person's own options", async () => {
  const own = await play({ mode: "edits" }, { args: ["--sandbox", "--mode", "plan", "--model=mine", "-p", "{prompt}"] });
  assert.deepEqual([own.args, own.set], [["acp", "--sandbox"], ["mode=plan", "model=mine"]]);
  const of = (...args) => acpOptions({ args });
  assert.deepEqual(of("-p", "{prompt}"), { args: [] });
  assert.deepEqual(of("--model", "{model}", "--add-dir C:/a b", "--sandbox=false"), { args: ["--add-dir", "C:/a b"] });
  for (const other of [["--settings", "x.json"], ["--output-format", "text"], ["--agent"], ["hello {prompt}"]]) assert.equal(of(...other), undefined, "goes to agy itself");
});

test("agy gets its model the way it knows it, and says when it isn't there", async () => {
  const config = [{ id: "model", options: [{ value: "gemini-4-pro" }, { value: "gemini-4-flash" }] }];
  assert.ok((await play({ model: "gemini-4-pro-high" }, { config })).set.includes("model=gemini-4-pro"));
  const gone = await play({ model: "old" }, { refuse: (p) => p.configId === "model" });
  assert.equal(gone.sent, true);
  assert.match(gone.items.find((i) => i.kind === "tool").detail, /old isn't available/);
});

test("agy on another computer is given the folder as that one knows it", async () => {
  assert.equal((await play({ cwd: "ssh://me@box/home/app" })).folder, "/home/app");
});

test("says what went wrong with a tool agy used", () => {
  assert.equal(agySaid({ type: "exec", message: "not found" }), "not found");
  assert.deepEqual([agySaid("ok"), agySaid(undefined), agySaid({ a: 1 })], ["ok", undefined, '{"a":1}']);
});
