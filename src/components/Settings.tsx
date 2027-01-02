import { canAuto, modelFor, WORK } from "../lib/auto";
import { modelsOf, problemWith } from "../lib/catalog";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import { version } from "../../package.json";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { tokensIn } from "../lib/workflows";
import { LEAST_COMPACT } from "../lib/providers";
import { shortly } from "../lib/usage";
import { chime } from "../lib/sound";
import { RELEASES } from "../lib/changelog";
import { loadExtras } from "../lib/claude";
import { findSettings, type Setting } from "../lib/findSettings";
import { clearMemory, NOTES_ROOM } from "../lib/notes";
import { findAgents } from "../lib/models";
import { native, openLink } from "../lib/native";
import { CHAT_FULL, CHAT_WIDTH, go, patchProject, setInstructions, setSettings, useStore, usePick } from "../lib/store";
import type { Project } from "../lib/types";
import { checkForUpdates, relaunch } from "../lib/updates";
import { ImportPage } from "./ImportPage";
import { KeysPage } from "./KeysPage";
import { ProfilesPage } from "./Profiles";
import { RemotePage } from "./RemotePage";
import { MemoryPage } from "./MemoryPage";
import { Select } from "./Select";
import { TeamRoles } from "./TeamPicker";
import { ThemesPage } from "./ThemesPage";
import { ToolsPage } from "./ToolsPage";
import { Button, IconButton, Switch, SureButton } from "./ui";

const close = () => useStore.setState({ settingsOpen: false });

const SHORTCUTS: [string, string[]][] = [
  ["New chat", ["Ctrl", "N"]],
  ["Search chats and actions", ["Ctrl", "K"]],
  ["Settings", ["Ctrl", ","]],
  ["Show or hide the sidebar", ["Ctrl", "B"]],
  ["Show or hide changes", ["Ctrl", "D"]],
  ["Show or hide the terminal", ["Ctrl", "J"]],
  ["Stop the agent, from the message box", ["Esc"]],
  ["Commands", ["/"]],
  ["Point at a file", ["@"]],
  ["Run a terminal command", ["!"]],
  ["Rename the focused chat", ["F2"]],
  ["Delete the focused chat", ["Delete"]],
  ["Select a chat", ["Ctrl", "Click"]],
  ["Select every chat up to one", ["Shift", "Click"]],
];

export function Settings() {
  const open = useStore((s) => s.settingsOpen);
  return open ? <Panel /> : null;
}

const PAGES = ["General", "Themes", "Instructions", "Profiles", "Models", "Team", "Checks", "Memory", "Notes", "Copies", "Tools", "Skills", "Keys", "Remote", "Import", "Shortcuts", "What's new"] as const;
/** Opens settings on one page. */
export const openSettings = (page: (typeof PAGES)[number]) => ((lastPage = page), useStore.setState({ settingsOpen: true, palette: false }));

let lastPage: (typeof PAGES)[number] = "General";

/** Brings a setting into view and lights it up for a moment. */
function pointAt(page: HTMLElement, name: string) {
  const el = page.querySelector<HTMLElement>(`[data-setting="${CSS.escape(name)}"]`) ?? [...page.querySelectorAll<HTMLElement>("p, h4, button, dt, code")].find((e) => e.firstChild?.nodeValue?.trim() === name);
  if (!el) return;
  const row = el.closest<HTMLElement>("[data-row]") ?? el;
  row.scrollIntoView({ block: "center" });
  (row.matches("button") ? row : (row.querySelector<HTMLElement>("input:checked") ?? row.querySelector<HTMLElement>("button, input")))?.focus({ preventScroll: true });
  const lit = "color-mix(in srgb, var(--ink) 14%, transparent)";
  const [on, off] = [lit, "transparent"].map((c) => ({ backgroundColor: c, boxShadow: `0 0 0 8px ${c}`, clipPath: "inset(0 -8px round 8px)" }));
  row.animate([on, { ...on, offset: 0.5 }, off], 1800);
}

function Panel() {
  const root = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(() => PAGES.find((p) => p === useStore.getState().settingsPage) ?? lastPage);
  lastPage = page;
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [target, setTarget] = useState<Setting | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const skills = useStore((s) => s.extras.skills);
  const searching = !!query.trim();
  const results = searching ? findSettings(query, [...SHORTCUTS.map(([name]) => ({ name, page: "Shortcuts" })), ...skills.map((s) => ({ name: s.folder, page: "Skills" }))]) : [];
  const show = (p: (typeof PAGES)[number], s: Setting | null = null) => {
    setPage(p);
    setTarget(s);
    setQuery("");
  };
  const choose = (s?: Setting) => s && show(s.page as (typeof PAGES)[number], s);
  useEffect(() => {
    if (target && target.name !== target.page) pointAt(content.current!, target.at ?? target.name);
  }, [target]);
  // Without void, what scrolling gives back would be taken for a clean-up.
  useEffect(() => void document.getElementById(`setting-${at}`)?.scrollIntoView({ block: "nearest" }), [at]);

  const keys = (e: KeyboardEvent<HTMLDialogElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      // The chat behind has a search of its own.
      e.preventDefault();
      e.stopPropagation();
      input.current?.select();
    } else if (e.target === e.currentTarget && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) input.current?.focus();
  };
  const move = (e: KeyboardEvent) => {
    if (!searching) return;
    if (e.key === "Escape") setQuery("");
    else if (e.key === "Enter") choose(results[at]);
    else if (e.key === "ArrowDown") setAt((at + 1) % Math.max(results.length, 1));
    else if (e.key === "ArrowUp") setAt((at - 1 + results.length) % Math.max(results.length, 1));
    else return;
    e.preventDefault();
  };

  useEffect(() => {
    if (!root.current?.open) root.current?.showModal();
    useStore.setState({ settingsPage: undefined });
    // Otherwise the close button starts out focused, with its outline showing.
    root.current?.focus();
    loadExtras().catch((e) => console.error("Couldn't read Claude's tools and skills", e));
  }, []);
  return (
    <dialog
      ref={root}
      tabIndex={-1}
      aria-labelledby="settings-title"
      onClose={close}
      onKeyDown={keys}
      onPointerDown={(e) => e.target === e.currentTarget && close()}
      className="m-auto outline-none h-[min(700px,calc(100vh-64px))] w-[min(780px,calc(100vw-48px))] overflow-hidden rounded-2xl bg-raised text-ink shadow-lift ring-1 ring-line backdrop:bg-ground/60"
    >
      <div className="flex h-full">
        <nav aria-label="Settings" className="flex w-44 shrink-0 flex-col border-r border-line pt-3">
          <h2 id="settings-title" className="px-6 pt-2 pb-3 text-xl font-semibold tracking-tight">Settings</h2>
          <label className="mx-3 mb-3 flex h-9 shrink-0 items-center gap-2 rounded-lg bg-ground px-2.5 ring-1 ring-line ring-inset focus-within:ring-ink/50">
            <MagnifyingGlass size={14} className="shrink-0 text-soft" />
            <input
              ref={input} role="combobox" aria-expanded={searching} aria-controls="settings-found" aria-activedescendant={results[at] && `setting-${at}`} aria-label="Search settings" placeholder="Search" spellCheck={false} autoComplete="off"
              value={query} onChange={(e) => (setQuery(e.target.value), setAt(0))} onKeyDown={move}
              className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none select-text placeholder:text-soft"
            />
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {PAGES.map((p) => (
            <button key={p} type="button" aria-current={p === page && !searching ? "page" : undefined} onClick={() => show(p)} className="block h-8 w-full rounded-lg px-3 text-left text-sm font-medium text-soft transition-colors hover:text-ink aria-[current=page]:bg-sunk aria-[current=page]:text-ink">{p}</button>
          ))}
          </div>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 shrink-0 items-center pr-4 pl-6">
            <h3 className="flex-1 text-base font-semibold">{searching ? "Search" : page}</h3>
            <IconButton label="Close settings (Esc)" onClick={close}><X size={17} /></IconButton>
          </header>
          {searching && (
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
              <ul id="settings-found" role="listbox" aria-label="Settings found">
                {results.map((s, i) => (
                  <li key={`${s.page} ${s.name}`} id={`setting-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => choose(s)} className="flex min-h-10 items-center gap-4 rounded-lg px-3 py-1.5 text-sm aria-selected:bg-ink/8">
                    <span className="min-w-0 flex-1 font-medium break-words">{s.name}</span>
                    {s.name !== s.page && <span className="shrink-0 text-[13px] text-soft">{s.page}</span>}
                  </li>
                ))}
              </ul>
              {!results.length && <p role="status" className="px-3 text-sm text-soft">No setting matches "{query.trim()}".</p>}
            </div>
          )}
          {/* Stays, so something half filled in isn't lost by searching. */}
          <div key={page} ref={content} hidden={searching} className={`min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-6 ${searching ? "hidden" : "flex"}`}>
            {page === "General" && <General onThemes={() => show("Themes")} />}
            {page === "Themes" && <ThemesPage />}
            {page === "Instructions" && <Instructions />}
            {page === "Profiles" && <ProfilesPage />}
            {page === "Models" && <ModelsPage />}
            {page === "Team" && <TeamPage />}
            {page === "Checks" && <ChecksPage />}
            {page === "Memory" && <Remembered show={show} />}
            {page === "Notes" && <NotesPage />}
            {page === "Copies" && <CopiesPage />}
            {page === "Tools" && <ToolsPage />}
            {page === "Skills" && <Skills />}
            {page === "Keys" && <KeysPage />}
            {page === "Remote" && <RemotePage />}
            {page === "Import" && <ImportPage />}
            {page === "Shortcuts" && <Shortcuts />}
            {page === "What's new" && <WhatsNew />}
          </div>
        </div>
      </div>
    </dialog>
  );
}

function General({ onThemes }: { onThemes: () => void }) {
  const { settings, agents, found, keys } = usePick("settings", "agents", "found", "keys");
  const installed = agents.filter((a) => found[a.command] && !problemWith(a, { found, keys })).map((a) => a.name);
  return (
    <>
      <Group title="Appearance">
        <Row name="Theme" hint="Colours, fonts and corners"><Button onClick={onThemes}>Change theme</Button></Row>
        <Row name="Size" hint="Makes everything in the app smaller or larger">
          <Choice label="Size" value={settings.zoom} options={[[0.9, "90%"], [1, "100%"], [1.1, "110%"], [1.25, "125%"]]} onPick={(zoom) => setSettings({ zoom })} />
        </Row>
        <Row name="Chat width" hint="You can also drag either edge of a chat">
          <Choice label="Chat width" value={settings.chatWidth} options={[[CHAT_WIDTH, "Normal"], [1100, "Wide"], [CHAT_FULL, "Full"]]} onPick={(chatWidth) => setSettings({ chatWidth })} />
        </Row>
        <Row name="Terminal text">
          <Choice label="Terminal text" value={settings.terminalText} options={[[12, "Small"], [13, "Normal"], [15, "Large"]]} onPick={(terminalText) => setSettings({ terminalText })} />
        </Row>
      </Group>
      <Group title="Alerts">
        <Row name="Play a sound" hint="When a chat finishes, fails or needs you, even while you're looking at it.">
          <Switch label="Play a sound" on={settings.sound} onChange={(sound) => (setSettings({ sound }), chime())} />
        </Row>
      </Group>
      <Group title="Window">
        <Row name="Keep running when closed" hint="Foresail stays in the tray without using your graphics card, and agents carry on. Right-click its icon there to quit.">
          <Switch label="Keep running when closed" on={settings.tray} onChange={(tray) => setSettings({ tray })} />
        </Row>
      </Group>
      <Group title="Messages">
        <Row name="Send with" hint={settings.sendWith === "enter" ? "Shift+Enter starts a new line" : "Enter starts a new line"}>
          <Choice label="Send with" value={settings.sendWith} options={[["enter", "Enter"], ["ctrl", "Ctrl+Enter"]]} onPick={(sendWith) => setSettings({ sendWith })} />
        </Row>
        <Row name="Send right away" hint={{ none: "Everything you send while an agent works waits until it's done, unless you press Send now", commands: "While an agent works, commands go to it at once. Messages wait until it's done.", all: "All you send while an agent works goes to it at once. Claude reads it at its next step. Others are stopped, and carry on with it in mind." }[settings.sendNow]}>
          <Choice label="Send right away" value={settings.sendNow} options={[["none", "Nothing"], ["commands", "Commands"], ["all", "Everything"]]} onPick={(sendNow) => setSettings({ sendNow })} />
        </Row>
        <Row name="Name chats automatically" hint="Claude gives new chats a short name from your first message">
          <Switch label="Name chats automatically" on={settings.autoName} onChange={(autoName) => setSettings({ autoName })} />
        </Row>
      </Group>
      <Group title="Agents">
        <Row name="Stop stuck agents" hint="After this long without printing anything. Gemini and others that only print once they're done need a longer limit.">
          <Choice label="Stop stuck agents" value={settings.quietLimit} options={[[10, "10 min"], [30, "30 min"], [120, "2 hours"], [0, "Never"]]} onPick={(quietLimit) => setSettings({ quietLimit })} />
        </Row>
        <Row name="Nudge agents going in circles" hint="When the same thing fails 3 times in the same way, Foresail tells Claude to try something else. For other agents, it tells you.">
          <Switch label="Nudge agents going in circles" on={settings.nudge} onChange={(nudge) => setSettings({ nudge })} />
        </Row>
        <Row name="Let chats work together" hint="Agents can start subchats, look up your other chats and message them. They never get to do more than the chat they're in. Adds a few hundred tokens to each chat. Works with Claude, Codex and OpenCode.">
          <Switch label="Let chats work together" on={settings.chatTools} onChange={(chatTools) => setSettings({ chatTools })} />
        </Row>
        <Row name="Let agents look at pages" hint="Agents open the page they're building, see how it looks, read its errors and try it out. They only get to pages on this computer, in a browser without your sign-ins. Each picture costs about a thousand tokens.">
          <Switch label="Let agents look at pages" on={settings.pageTools} onChange={(pageTools) => setSettings({ pageTools })} />
        </Row>
        <Row name="Longest goal" hint="How many rounds /goal carries on for by itself. Each round uses more of your limit.">
          <Choice label="Longest goal" value={settings.goalMaxRounds} options={[[5, "5"], [20, "20"], [50, "50"], [0, "No limit"]]} onPick={(goalMaxRounds) => setSettings({ goalMaxRounds })} />
        </Row>
        <Row name="Shrink long chats at" hint="How many tokens a chat gets to before its agent sums it up by itself, also called auto compact. Type any number, like 300k. Empty leaves it to the agent. Works with Claude and Codex.">
          <CompactAt />
        </Row>
        <Row name="Goal token limit" hint="A goal stops and asks you once it has used this many, counted like the number at the top of a chat. One chat can have a limit too, with /limit.">
          <Choice label="Goal token limit" value={settings.goalMaxTokens} options={[[1_000_000, "1M"], [5_000_000, "5M"], [20_000_000, "20M"], [0, "No limit"]]} onPick={(goalMaxTokens) => setSettings({ goalMaxTokens })} />
        </Row>
        <Row name="Boss token limit" hint="A boss chat and the chats it starts stop and ask you once they've used this many together.">
          <Choice label="Boss token limit" value={settings.bossTokens} options={[[5_000_000, "5M"], [20_000_000, "20M"], [50_000_000, "50M"], [0, "No limit"]]} onPick={(bossTokens) => setSettings({ bossTokens })} />
        </Row>
        <Row name="Always use my Claude account" hint="Ignores any other server or key saved in Claude Code's settings">
          <Switch label="Always use my Claude account" on={settings.ownAccount} onChange={(ownAccount) => (setSettings({ ownAccount }), findAgents())} />
        </Row>
        <Row name={installed.length ? installed.join(", ") : "None installed yet"} hint="Commands, options, colours and extra models">
          <Button onClick={() => (close(), go({ page: "agents" }))}>Manage agents</Button>
        </Row>
      </Group>
      <Updates />
    </>
  );
}

function WhatsNew() {
  return RELEASES.map((r) => (
    <section key={r.version} aria-label={`Version ${r.version}`} className="grid grid-cols-[104px_1fr] gap-x-4 border-t border-line py-4 first:border-0 first:pt-1">
      <div>
        <h4 className="text-sm font-semibold tabular-nums">{r.version}</h4>
        {r.date && <p className="text-[13px] text-soft">{new Date(`${r.date}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p>}
        {r.version === version && <p className="text-[13px] text-soft">Installed</p>}
      </div>
      <ul className="space-y-1.5 text-sm leading-relaxed select-text">{r.changes.map((c) => <li key={c}>{c}</li>)}</ul>
    </section>
  ));
}

const DOWNLOAD = "https://github.com/raicug/Foresail/releases/latest/download/Foresail-Setup.exe";

function Updates() {
  const { step, version: newest, note } = useStore((s) => s.update);
  const { updateBoat: boat, updateAway, tray } = useStore((s) => s.settings);
  const hint = {
    checking: "Checking",
    downloading: `Downloading ${newest}`,
    ready: `Version ${newest} is ready. It installs when you ${tray ? "quit" : "close"} Foresail, or relaunch now.`,
    manual: `Version ${newest} is out. Download it, close Foresail and open the file. Your chats stay.`,
  };
  return (
    <Group title="Updates">
      <div role="status">
        <Row name={`Foresail ${version}`} hint={step ? hint[step] : (note ?? "New versions download by themselves")}>
          {step === "ready" ? <Button solid onClick={() => relaunch()}>Relaunch</Button> : step === "manual" ? <Button solid onClick={() => openLink(DOWNLOAD)}>Download {newest}</Button> : <Button disabled={!!step} onClick={() => checkForUpdates(true)}>Check for updates</Button>}
        </Row>
      </div>
      <Row name="Update while you're away" hint="When nothing is running and you haven't used Foresail for a few minutes, it switches to the new version and comes back as you left it">
        <Switch label="Update while you're away" on={updateAway} onChange={(updateAway) => setSettings({ updateAway })} />
      </Row>
      <Row name="Animation after an update" hint="The boat sails in the first time a new version opens">
        <Switch label="Animation after an update" on={boat} onChange={(updateBoat) => setSettings({ updateBoat })} />
      </Row>
    </Group>
  );
}

const EXAMPLE = "Keep answers short.\nJust do small things. Ask before deleting anything.\nRun the tests before saying it's done.";

function Instructions() {
  const { settings, projects, draft } = usePick("settings", "projects", "draft");
  const [projectId, setProjectId] = useState("");
  const project = projects.find((p) => p.id === projectId);
  // The project in use comes first, since that's the likely one.
  const sorted = [...projects].sort((a, b) => Number(b.id === draft.projectId) - Number(a.id === draft.projectId));
  return (
    <>
      <p className="mb-4 text-sm text-soft">Tell Claude how you want it to act. Changes apply from your next message, in chats you've already started too.</p>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <span>Use in</span>
        <Select
          className="w-60"
          label="Use in"
          value={projectId}
          choices={[{ value: "", name: "Every chat" }, ...sorted.map((p) => ({ value: p.id, name: `${p.name}${p.instructions?.trim() ? " (has its own)" : ""}`, group: "One project" }))]}
          onPick={setProjectId}
        />
      </div>
      <textarea
        aria-label="Instructions for Claude"
        maxLength={10_000}
        placeholder={project ? `Only for ${project.name}, on top of the ones for every chat.` : EXAMPLE}
        value={project ? (project.instructions ?? "") : settings.instructions}
        onChange={(e) => setInstructions(project?.id ?? null, e.target.value)}
        className="min-h-40 w-full flex-1 resize-none rounded-lg bg-ground p-3 text-sm leading-relaxed ring-1 ring-line ring-inset select-text placeholder:text-soft focus:ring-ink/50"
      />
    </>
  );
}

function TeamPage() {
  return (
    <>
      <p className="mb-5 text-sm text-soft">One model plans, one codes and one checks, each handing over to the next. Turn it on for a chat with Team, below the message box.</p>
      <TeamRoles />
      <div className="mt-6"><SwarmModels /></div>
    </>
  );
}

/** Which project a page is about. The one in use comes first, since that's the likely one. */
function useProject(about: (p: Project) => string, /** Workspaces too. The rest is set for each of their projects. */ spaces = false) {
  const { projects: all, draft, view } = usePick("projects", "draft", "view");
  // The chat that's open, or else the one that's being started.
  const now = useStore((s) => (view.page === "thread" && s.threads.find((t) => t.id === view.id)?.projectId) || draft.projectId);
  const projects = spaces ? all : all.filter((p) => !p.folders);
  const sorted = [...projects].sort((a, b) => Number(b.id === now) - Number(a.id === now));
  const [picked, setPicked] = useState(sorted[0]?.id ?? "");
  const project = projects.find((p) => p.id === picked);
  return [
    project,
    <div className="mb-3 flex items-center gap-3 text-sm">
      <span>Project</span>
      <Select className="w-60" label="Project" value={picked} choices={sorted.map((p) => ({ value: p.id, name: p.name + about(p) }))} onPick={setPicked} />
    </div>,
  ] as const;
}

function Remembered({ show }: { show: (page: (typeof PAGES)[number]) => void }) {
  const [project, picker] = useProject(() => "", true);
  return <MemoryPage project={project} picker={picker} onNotes={() => show("Notes")} onInstructions={() => show("Instructions")} />;
}

/** What agents found out about each project. */
function NotesPage() {
  const on = useStore((s) => s.settings.notes);
  const hasAny = useStore((s) => s.projects.some((p) => !!p.notes?.trim()));
  const [project, picker] = useProject((p) => (p.notes?.trim() ? " (has notes)" : ""), true);
  return (
    <>
      <p className="mb-4 text-sm text-soft">Agents write down what they find out about a project, and every new chat there starts with it. So they don't spend tokens working it out again.</p>
      {project ? (
        <>
          {picker}
          <textarea
            key={project.id}
            aria-label={`Notes about ${project.name}`}
            aria-describedby="notes-hint"
            maxLength={NOTES_ROOM}
            placeholder={"The tests need the database running first.\nPrices are worked out in src/lib/price.ts."}
            value={project.notes ?? ""}
            onChange={(e) => patchProject(project.id, { notes: e.target.value })}
            className="min-h-40 w-full flex-1 resize-none rounded-lg bg-ground p-3 text-sm leading-relaxed ring-1 ring-line ring-inset select-text placeholder:text-soft focus:ring-ink/50"
          />
          <div className="mt-2 mb-4 flex items-start justify-between gap-3">
            <p id="notes-hint" className="text-[13px] leading-snug text-soft">{(project.notes?.length ?? 0) > NOTES_ROOM - 200 ? "This is nearly full, so agents may not be able to add more. Remove what's no longer true." : "One note to a line. Change or remove any of them, and add your own."}</p>
            <SureButton key={project.id} label="Clear" sure="Clear these notes" disabled={!project.notes?.trim()} onSure={() => clearMemory(project.id)} />
          </div>
        </>
      ) : <p className="mb-4 text-sm">Start a chat in a folder first, then its notes show up here.</p>}
      <div className="border-t border-line pt-2">
        <Row name="Use notes" hint="In every project. When this is off, agents don't read or add any.">
          <Switch label="Use notes" on={on} onChange={(notes) => setSettings({ notes })} />
        </Row>
        <Row name="Clear all notes" hint="In every project, so later chats start fresh. What Claude and Codex remember themselves stays.">
          <SureButton label="Clear all" sure="Clear every note" disabled={!hasAny} onSure={() => clearMemory()} />
        </Row>
      </div>
    </>
  );
}

/** What a separate copy of each project needs before an agent can work in it. */
function CopiesPage() {
  const [project, picker] = useProject((p) => (p.setup?.trim() || p.copies?.length ? " (set up)" : ""));
  const [likely, setLikely] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  useEffect(() => {
    let here = true;
    setLikely("");
    setFiles([]);
    if (project) {
      native.suggestSetup(project.path).then((command) => here && setLikely(command ?? "")).catch(() => {});
      native.suggestCopies(project.path).then((all) => here && setFiles(all)).catch(() => {});
    }
    return () => void (here = false);
  }, [project?.path]);
  const about = <p className="mb-4 text-sm text-soft">When agents work in a separate copy of a project, that copy starts without the things git leaves out, like installed packages and .env files. Choose what it needs, and Foresail gets it ready before the agent starts.</p>;
  if (!project) return <>{about}<p className="text-sm">Start a chat in a folder first, then set up its copies here.</p></>;
  const { setup = "", copies = [] } = project;
  const all = [...new Set([...copies, ...files])];
  return (
    <>
      {about}
      {picker}
      <h4 className="mt-2 mb-2 text-sm font-semibold">Command to run first</h4>
      <textarea
        key={project.id}
        aria-label={`Command that gets a copy of ${project.name} ready`}
        aria-describedby="setup-hint"
        maxLength={2000}
        rows={2}
        spellCheck={false}
        placeholder={likely || "npm ci"}
        value={setup}
        onChange={(e) => patchProject(project.id, { setup: e.target.value })}
        className="w-full shrink-0 resize-none rounded-lg bg-ground p-3 font-mono text-[13px] leading-relaxed ring-1 ring-line ring-inset select-text placeholder:text-soft focus:ring-ink/50"
      />
      <div className="mt-2 mb-4 flex min-h-9 items-center gap-3">
        <p id="setup-hint" className="flex-1 text-[13px] leading-snug text-soft">{setup.trim() ? "Runs once in each new copy, on this computer, without asking." : "Nothing runs until you add a command."}</p>
        {likely && !setup.trim() && <Button onClick={() => patchProject(project.id, { setup: likely })}>Use {likely}</Button>}
      </div>
      <h4 className="mb-1 text-sm font-semibold">Files to bring along</h4>
      <p className="mb-2 text-[13px] leading-snug text-soft">{all.length ? "Agents working in a copy can read these, including any keys in them." : "This project has no small files that git leaves out."}</p>
      <ul>
        {all.map((f) => (
          <li key={f}>
            <label className="flex min-h-9 items-center gap-3 rounded-lg px-2 text-sm hover:bg-ink/5">
              <input type="checkbox" checked={copies.includes(f)} onChange={(e) => patchProject(project.id, { copies: e.target.checked ? [...copies, f] : copies.filter((c) => c !== f) })} className="size-4 shrink-0 accent-accent" />
              <span className="min-w-0 truncate font-mono text-[13px]" title={f}>{f}</span>
            </label>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The command that checks each project, which the app runs itself when an agent has changed files. */
/** Which model does what, for chats set to Automatic. */
function ModelsPage() {
  const { agents, catalogs, settings } = usePick("agents", "catalogs", "settings");
  const able = agents.filter((a) => canAuto(a, catalogs));
  return (
    <>
      <p className="mb-4 text-sm text-soft">Pick Automatic as a chat's model, and the agent's cheapest model first reads your message to see how hard the work is. The chat then stays on the model for that, and moves up to a stronger one if it gets stuck or the checks keep failing.</p>
      {!able.length && <p className="text-sm">None of your agents has enough models to choose from yet.</p>}
      {able.map((a) => {
        const models = modelsOf(a, catalogs).filter((m) => m.id);
        return (
          <Group key={a.id} title={a.name}>
            {WORK.map((w) => (
              <Row key={w.id} name={w.name} hint={w.hint}>
                <Select className="w-56" label={`${a.name}'s model for ${w.name.toLowerCase()} work`} value={modelFor(a, w.id, catalogs)} choices={models.map((m) => ({ value: m.id, name: m.name, group: m.group ?? (m.older ? "More models" : undefined) }))} onPick={(id) => setSettings({ autoModels: { ...settings.autoModels, [a.id]: { ...settings.autoModels[a.id], [w.id]: id } } })} />
              </Row>
            ))}
          </Group>
        );
      })}
    </>
  );
}

function ChecksPage() {
  const settings = useStore((s) => s.settings);
  const [project, picker] = useProject((p) => (p.checks?.trim() ? " (has checks)" : ""));
  const [likely, setLikely] = useState("");
  useEffect(() => {
    let here = true;
    setLikely("");
    if (project) native.suggestChecks(project.path).then((command) => here && setLikely(command ?? "")).catch(() => {});
    return () => void (here = false);
  }, [project?.path]);
  const about = <p className="mb-4 text-sm text-soft">When an agent changes files, Foresail can run your project's tests by itself. If they pass, that costs no tokens. If they fail, the agent only gets the errors to fix.</p>;
  if (!project) return <>{about}<p className="text-sm">Start a chat in a folder first, then set its checks here.</p></>;
  const command = project.checks ?? "";
  return (
    <>
      {about}
      {picker}
      <textarea
        key={project.id}
        aria-label={`Command that checks ${project.name}`}
        aria-describedby="checks-hint"
        maxLength={2000}
        rows={3}
        spellCheck={false}
        placeholder={likely || "npm test"}
        value={command}
        onChange={(e) => patchProject(project.id, { checks: e.target.value })}
        className="w-full shrink-0 resize-none rounded-lg bg-ground p-3 font-mono text-[13px] leading-relaxed ring-1 ring-line ring-inset select-text placeholder:text-soft focus:ring-ink/50"
      />
      <div className="mt-2 mb-4 flex min-h-9 items-center gap-3">
        <p id="checks-hint" className="flex-1 text-[13px] leading-snug text-soft">{command.trim() ? "Runs on this computer without asking, in the chat's folder. Put each command on its own line." : "Off for this project until you add a command."}</p>
        {likely && !command.trim() && <Button onClick={() => patchProject(project.id, { checks: likely })}>Use {likely}</Button>}
      </div>
      <div className="border-t border-line pt-2">
        <Row name="If they fail" hint="In every project. A goal keeps going until they pass.">
          <Select
            className="w-42"
            label="If the checks fail"
            value={settings.checkFixes}
            choices={[{ value: 0, name: "Just tell me" }, { value: 1, name: "Fix once" }, { value: 2, name: "Fix up to twice" }, { value: 3, name: "Fix up to 3 times" }]}
            onPick={(checkFixes) => setSettings({ checkFixes })}
          />
        </Row>
        <Row name="If GitHub's checks fail" hint="On a pull request a chat opened. The agent gets the errors, fixes them and pushes again. Nothing is ever merged. Needs GitHub's own program, gh.">
          <Select
            className="w-42"
            label="If GitHub's checks fail"
            value={settings.prFixes}
            choices={[{ value: 0, name: "Just tell me" }, { value: 1, name: "Fix once" }, { value: 2, name: "Fix up to twice" }, { value: 3, name: "Fix up to 3 times" }]}
            onPick={(prFixes) => setSettings({ prFixes })}
          />
        </Row>
      </div>
    </>
  );
}

/** Which model a swarm's subagents use, for each agent that can lead one. */
function SwarmModels() {
  const { settings, agents, catalogs, found, keys } = usePick("settings", "agents", "catalogs", "found", "keys");
  const able = agents.filter((a) => a.driver !== "text" && found[a.command] && !problemWith(a, { found, keys }));
  if (!able.length) return null;
  return (
    <Group title="Swarms">
      <p className="mb-1 text-[13px] leading-snug text-soft">/swarm splits a big task between lots of subagents. A cheaper model for them uses less of your limit, and the chat's own model still leads.</p>
      {able.map((a) => {
        const value = settings.swarmModels[a.id] ?? "";
        const models = modelsOf(a, catalogs).filter((m) => m.id);
        return (
          <Row key={a.id} name={`${a.name}'s subagents`}>
            <Select
              className="w-60"
              label={`Model for ${a.name}'s subagents`}
              value={value}
              choices={[{ value: "", name: "Same as the chat" }, ...(value && !models.some((m) => m.id === value) ? [{ value, name: value }] : []), ...models.map((m) => ({ value: m.id, name: m.name, group: m.older ? "More models" : undefined }))]}
              onPick={(model) => setSettings({ swarmModels: { ...settings.swarmModels, [a.id]: model } })}
            />
          </Row>
        );
      })}
    </Group>
  );
}

function Skills() {
  const { settings, extras } = usePick("settings", "extras");
  const [find, setFind] = useState("");
  const { skills } = extras;
  const shown = skills.filter((s) => `${s.folder} ${s.hint}`.toLowerCase().includes(find.trim().toLowerCase()));
  const off = new Set(settings.skillsOff);
  const allOff = shown.every((s) => off.has(s.folder));
  const turn = (folders: string[], on: boolean) => setSettings({ skillsOff: on ? settings.skillsOff.filter((f) => !folders.includes(f)) : [...new Set([...settings.skillsOff, ...folders])] });
  if (!skills.length) return <p className="text-sm">No skills yet. Put one in <code className="font-mono text-[13px]">.claude/skills</code> in your user folder, and every agent can use it.</p>;
  return (
    <>
      <p className="mb-2 text-sm text-soft">Know-how agents pick up when a job calls for it. You can also start one yourself by typing / and its name.</p>
      <div className="mb-3 border-b border-line pb-1">
        <Row name="Share them between agents" hint="Every agent can use every skill, whoever it was set up for. Each new chat gets a short list of them, so turn off the ones you don't need.">
          <Switch label="Share them between agents" on={settings.shareSkills} onChange={(shareSkills) => setSettings({ shareSkills })} />
        </Row>
      </div>
      <div className="mb-2 flex gap-2">
        <input type="search" aria-label="Find a skill" placeholder={`Find in ${skills.length} skills`} value={find} onChange={(e) => setFind(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg bg-ground px-3 text-sm ring-1 ring-line ring-inset select-text placeholder:text-soft focus:ring-ink/50" />
        <Button disabled={!shown.length} onClick={() => turn(shown.map((s) => s.folder), allOff)}>{allOff ? "Turn on" : "Turn off"} {find.trim() ? "these" : "all"}</Button>
      </div>
      {!shown.length && <p className="py-3 text-sm">No skill matches that.</p>}
      {shown.map((s) => (
        <Row key={s.folder} name={s.folder} hint={`${s.from.includes("claude") ? "" : s.from.includes("agents") ? "From .agents. Codex always has it. " : "From Codex, which always has it. "}${s.hint}`} clamp>
          <Switch label={s.folder} on={!off.has(s.folder)} onChange={(on) => turn([s.folder], on)} />
        </Row>
      ))}
    </>
  );
}

function Shortcuts() {
  return (
    <dl>
      {SHORTCUTS.map(([name, keys]) => (
        <div key={name} className="flex h-9 items-center text-sm">
          <dt className="flex-1">{name}</dt>
          <dd className="flex gap-1">{keys.map((k) => <kbd key={k} className="grid h-6 min-w-6 place-items-center rounded-md bg-sunk px-1.5 font-sans text-[13px] text-soft">{k}</kbd>)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-0 first:pt-0">
      <h4 className="mb-1 text-sm font-semibold">{title}</h4>
      {children}
    </section>
  );
}

export function Row({ name, hint, clamp, children }: { name: string; hint?: string; clamp?: boolean; children: ReactNode }) {
  return (
    <div data-row className="flex min-h-13 shrink-0 items-center gap-4 py-1.5">
      <div className="min-w-0 flex-1 text-sm">
        <p>{name}</p>
        {hint && <p title={clamp ? hint : undefined} className={`text-[13px] leading-snug text-soft ${clamp ? "line-clamp-2" : ""}`}>{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Choice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-sunk p-0.5">
      {options.map(([v, name]) => (
        <label key={v} className="relative grid h-8 min-w-14 place-items-center rounded-md px-3 text-sm font-medium text-soft transition-colors hover:text-ink has-checked:bg-raised has-checked:text-ink has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-ink">
          <input type="radio" name={label} checked={v === value} onChange={() => onPick(v)} className="absolute inset-0 appearance-none" />
          <span className="pointer-events-none relative">{name}</span>
        </label>
      ))}
    </div>
  );
}

/** Any number of tokens, typed the way people say it. */
function CompactAt() {
  const at = useStore((s) => s.settings.compactAt);
  const shown = at ? shortly(at) : "";
  const [text, setText] = useState(shown);
  const [problem, setProblem] = useState("");
  useEffect(() => setText(shown), [shown]);
  const save = () => {
    const typed = text.trim();
    const compactAt = !typed || /^(0|off|automatic)$/i.test(typed) ? 0 : tokensIn(typed);
    if (compactAt === undefined) return setProblem("Type a number, like 300k or 1M");
    if (compactAt && compactAt < LEAST_COMPACT) return setProblem(`The least is ${shortly(LEAST_COMPACT)}`);
    setProblem("");
    setSettings({ compactAt });
    setText(compactAt ? shortly(compactAt) : "");
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <input aria-label="Shrink long chats at" aria-invalid={!!problem} placeholder="Automatic" spellCheck={false} autoComplete="off" value={text} onChange={(e) => (setText(e.target.value), setProblem(""))} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} className="h-9 w-28 rounded-lg bg-ground px-3 text-right text-sm tabular-nums ring-1 ring-line ring-inset select-text placeholder:text-soft focus:ring-ink" />
      {problem && <span role="alert" className="text-[13px] text-cut">{problem}</span>}
    </div>
  );
}
