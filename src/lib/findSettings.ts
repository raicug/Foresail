/** Something Settings' search can find. */
export interface Setting {
  name: string;
  page: string;
  /** Other words people may look for it by. */
  words?: string;
  /** What to point at on its page, if that isn't called the same. */
  at?: string;
}

/** Every page and setting. A test checks that none are missing, and that they're all still there. */
export const SETTINGS: Setting[] = [
  { page: "General", name: "Theme", words: "appearance look colours colors dark light" },
  { page: "General", name: "Size", words: "zoom scale bigger smaller text font interface" },
  { page: "General", name: "Chat width", words: "wide wider narrow column full size messages" },
  { page: "General", name: "Terminal text", words: "size font bigger smaller" },
  { page: "General", name: "Play a sound", words: "blip audio noise volume mute silent quiet notification alert finished question" },
  { page: "General", name: "Keep running when closed", words: "tray background minimise minimize close quit exit window" },
  { page: "General", name: "Send with", words: "enter ctrl key new line message keyboard" },
  { page: "General", name: "Send right away", words: "send now force instantly immediately queue wait next commands steer interrupt busy working" },
  { page: "General", name: "Name chats automatically", words: "title rename names" },
  { page: "General", name: "Stop stuck agents", words: "timeout time limit quiet hang hanging frozen" },
  { page: "General", name: "Nudge agents going in circles", words: "loop looping repeat fails stuck" },
  { page: "General", name: "Let chats work together", words: "subchats talk message each other tools tokens" },
  { page: "General", name: "Let agents look at pages", words: "browser preview screenshot website web tokens" },
  { page: "General", name: "Longest goal", words: "rounds limit maximum" },
  { page: "General", name: "Shrink long chats at", words: "auto compact autocompact context window size tokens summary summarise" },
  { page: "General", name: "Goal token limit", words: "tokens usage maximum cost" },
  { page: "General", name: "Boss token limit", words: "tokens usage maximum cost" },
  { page: "General", name: "Always use my Claude account", words: "login sign in subscription key server" },
  { page: "General", name: "Manage agents", words: "install add codex gemini opencode antigravity provider server models command own api" },
  { page: "General", name: "Updates", words: "check version upgrade download new relaunch" },
  { page: "General", name: "Update while you're away", words: "automatic background restart relaunch itself upgrade" },
  { page: "General", name: "Animation after an update", words: "boat motion" },
  { page: "Themes", name: "Themes", words: "appearance look colours colors" },
  { page: "Themes", name: "Light or dark", words: "mode night theme windows system" },
  { page: "Themes", name: "Light themes", words: "colours colors day" },
  { page: "Themes", name: "Dark themes", words: "colours colors night mode" },
  { page: "Themes", name: "Make a theme", words: "customise customize edit own colours colors accent background", at: "make" },
  { page: "Themes", name: "Font and code font", words: "typeface jetbrains mono text add own terminal", at: "make" },
  { page: "Themes", name: "Corners", words: "round rounded square radius shape", at: "make" },
  { page: "Themes", name: "From VS Code", words: "vscode import cursor windsurf vscodium" },
  { page: "Themes", name: "Paste a theme", words: "import share copy" },
  { page: "Instructions", name: "Instructions", words: "prompt rules how to act claude.md custom system behaviour behavior" },
  { page: "Profiles", name: "Profiles", words: "role persona reviewer presets" },
  { page: "Models", name: "Models", words: "automatic auto pick cheapest difficulty router effort" },
  { page: "Team", name: "Team", words: "plan code check roles model orchestrator" },
  { page: "Team", name: "Swarms", words: "subagents helpers many cheaper model" },
  { page: "Checks", name: "Checks", words: "tests test lint command run verify" },
  { page: "Checks", name: "If they fail", words: "checks tests fix goal" },
  { page: "Checks", name: "If GitHub's checks fail", words: "ci pull request pr actions fix" },
  { page: "Memory", name: "Memory", words: "remember remembers know claude.md agents.md instructions files auto notes saved" },
  { page: "Notes", name: "Notes", words: "memory remember project facts" },
  { page: "Notes", name: "Clear all notes", words: "clean memory delete remove wipe forget reset" },
  { page: "Notes", name: "Use notes", words: "memory remember off" },
  { page: "Copies", name: "Copies", words: "worktree separate git branch setup" },
  { page: "Copies", name: "Command to run first", words: "setup install npm worktree copies" },
  { page: "Copies", name: "Files to bring along", words: "env worktree copies ignored" },
  { page: "Tools", name: "Tools", words: "mcp servers connectors plugins add" },
  { page: "Tools", name: "Search for other models", words: "web search internet exa google online look up providers" },
  { page: "Tools", name: "Keep tools short", words: "mcp tokens on demand instructions lazy load save" },
  { page: "Skills", name: "Skills", words: "know-how abilities slash" },
  { page: "Skills", name: "Share them between agents", words: "skills codex claude" },
  { page: "Keys", name: "Keys", words: "api secret token password environment variable" },
  { page: "Remote", name: "Use Foresail from your phone", words: "remote control mobile qr" },
  { page: "Remote", name: "Add a phone", words: "remote qr code pair scan mobile" },
  { page: "Import", name: "Import chats", words: "claude desktop codex chatgpt antigravity history bring" },
  { page: "Shortcuts", name: "Shortcuts", words: "keyboard keys hotkeys" },
  { page: "What's new", name: "What's new", words: "changelog versions release history changes" },
];

const plain = (text: string) => text.toLowerCase().replace(/[’']/g, "");

/** The settings that have every word, the ones with it in their name first. A word counts from its start, so "ai" doesn't find "again". */
export function findSettings(query: string, more: Setting[] = []): Setting[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (text: string) => {
    const all = ` ${plain(text).replace(/[/(,.-]+/g, " ")} ${plain(text)}`;
    return words.every((w) => all.includes(` ${w}`));
  };
  const place = (s: Setting) => (has(s.name) ? (plain(s.name).startsWith(words[0]) ? 0 : 1) : has(`${s.name} ${s.page} ${s.words ?? ""}`) ? 2 : 3);
  return [...SETTINGS, ...more].map((s) => ({ s, at: place(s) })).filter(({ at }) => at < 3).sort((a, b) => a.at - b.at).map(({ s }) => s);
}
