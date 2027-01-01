/** What Google's Antigravity CLI (agy) says about its models and limits. It answers in plain text or JSON, all at once. */
import type { Agent, Catalog, Limit, Model } from "./types";

export const isAgy = (a: Agent) => a.driver === "text" && !a.server && /(^|[\\/])agy(\.\w+)?$/i.test(a.command);

const LEVELS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
const SLUG = new RegExp(`^(.+)-(${LEVELS.join("|")})$`);

/** `agy models` prints a line for each model at each effort level: "claude-opus-5-5-high    Claude Opus 5.5 (High)". */
export function readModels(text: string): Catalog | undefined {
  const found = new Map<string, { name: string; slug: string; efforts: string[] }>();
  for (const line of text.split("\n")) {
    const [, slug, name] = line.trim().match(/^([a-z0-9][\w.:-]*-[\w.:-]+)(?:\s+(.+))?$/i) ?? [];
    if (!slug) continue;
    const [, base = slug, effort] = slug.match(SLUG) ?? [];
    const model = found.get(base) ?? { name: (name ?? base).replace(/\s*\([^)]*\)$/, effort ? "" : "$&"), slug, efforts: [] };
    if (effort) model.efforts.push(effort);
    found.set(base, model);
  }
  if (!found.size) return;
  const models = [...found].map(([base, m]): Model => ({
    // With a single level there's nothing to choose, so the full name is used as it is.
    id: m.efforts.length > 1 ? base : m.slug,
    name: m.name,
    group: base.startsWith("gemini") ? "Gemini" : "Claude and others",
    efforts: m.efforts.length > 1 ? m.efforts.sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b)) : undefined,
  }));
  return { models: [{ id: "", name: "Default", hint: "Whatever agy is set to use" }, ...models.filter((m) => m.group === "Gemini"), ...models.filter((m) => m.group !== "Gemini")] };
}

/** `agy usage --json`. Gemini's models share one set of limits, and everyone else's another. */
export function readLimits(text: string): Limit[] | undefined {
  try {
    const groups: any[] = JSON.parse(text.slice(text.indexOf("{"))).command.data.groups;
    return groups.flatMap((g) =>
      (g.buckets ?? []).flatMap((b: any): Limit[] =>
        // A limit that's switched off has nothing left to report.
        typeof b.remaining_fraction !== "number" || b.disabled ? [] : [{ span: b.window === "weekly" ? "week" : "short", used: (1 - b.remaining_fraction) * 100, resetsAt: Date.parse(b.reset_time) || undefined, group: String(g.name).replace(/ models$/i, "") }],
      ).sort((a: Limit, b: Limit) => (a.span === b.span ? 0 : a.span === "short" ? -1 : 1)),
    );
  } catch {
    // Older versions can't say, and nor can it without a Google account.
  }
}

/** With nobody there to ask, agy turns down its own edits unless it's told they're fine. Commands stay up to its own settings. */
export const agyCoderArgs = (agent: Agent) => (agent.args.some((a) => /^--(mode|dangerously-skip-permissions)\b/.test(a)) ? [] : ["--mode", "accept-edits"]);

/** Maps Foresail's mode/plan/role to agy's execution mode flags, unless the user's options already set one. */
export const agyModeArgs = (agent: Agent, mode: string, plan: boolean, role?: string) => {
  if (agent.args.some((a) => /^--(mode|dangerously-skip-permissions)\b/.test(a))) return [];
  if (role ? role === "plan" : plan) return ["--mode", "plan"];
  if (role === "check") return [];
  if (role === "code") return ["--mode", "accept-edits"];
  if (mode === "edits") return ["--mode", "accept-edits"];
  if (mode === "auto") return ["--mode", "auto"];
  if (mode === "full") return ["--dangerously-skip-permissions"];
  return [];
};

/** The model (and effort) go in front of the person's own options, unless those already choose one. */
export const agyArgs = (agent: Agent, model: string, effort: string) => {
  const args: string[] = [];
  if (model && !agent.args.some((a) => a.startsWith("--model") || a.includes("{model}"))) {
    args.push("--model", effort ? `${model}-${effort}` : model);
  } else if (effort && !model && !agent.args.some((a) => a.startsWith("--effort"))) {
    args.push("--effort", effort);
  }
  return args;
};

/** Turns an agy tool call into a short label and detail for the chat log. */
export function describeAgyTool(name: string, params: Record<string, any> | undefined, short: (p: string) => string): { label: string; detail: string } {
  const p = params ?? {};
  switch (name) {
    case "run_command":
      return { label: "Run", detail: p.CommandLine ?? p.command ?? "" };
    case "read_file":
      return { label: "Read", detail: short(p.Path ?? p.path ?? "") };
    case "write_file":
      return { label: "Write", detail: short(p.Path ?? p.path ?? "") };
    case "edit_file":
    case "multi_replace_file_content":
    case "notebook_edit":
    case "sed_file":
      return { label: "Edit", detail: short(p.Path ?? p.TargetFile ?? p.path ?? "") };
    case "grep_search":
      return { label: "Search", detail: p.Query ?? p.Pattern ?? "" };
    case "find_by_name":
      return { label: "Search", detail: p.Pattern ?? p.SearchDirectory ?? "" };
    case "list_dir":
      return { label: "List", detail: short(p.DirectoryPath ?? p.Path ?? "") };
    case "search_web":
      return { label: "Search the web", detail: p.query ?? "" };
    case "read_url_content":
    case "open_browser_url":
      return { label: "Open page", detail: p.url ?? p.Url ?? "" };
    case "invoke_subagent":
      return { label: "Start a subagent", detail: p.Role ?? p.Prompt ?? "" };
    case "call_mcp_tool":
      return { label: [p.ServerName, p.ToolName].filter(Boolean).join(" ") || name, detail: p.Arguments && Object.keys(p.Arguments).length ? JSON.stringify(p.Arguments) : "" };
    default: {
      const detail = Object.keys(p).length ? JSON.stringify(p) : "";
      return { label: name, detail };
    }
  }
}
