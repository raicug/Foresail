import { useOwn } from "./OwnWindows";
import { insideOf, isRemote, placeOf } from "../lib/places";
import { isAgy } from "../lib/agy";
import { ArrowUp, CaretDown, FolderSimple, PencilSimple, Play, Plus, ShieldCheck, Stack, Stop } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppCommand } from "../lib/commands";
import { attachFile, attachPath } from "../lib/files";
import { folderIn, matchFiles, mentionAt, nameFrom, putMention } from "../lib/mentions";
import { attachIssue, taskFor, type Which } from "../lib/issues";
import { native } from "../lib/native";
import { isSpace, membersOf } from "../lib/spaces";
import { unsent } from "../lib/runner";
import { go, useStore, usePick } from "../lib/store";
import { AUTO, autoName } from "../lib/auto";
import { modelsOf, problemWith, readyAt } from "../lib/catalog";
import { MODES, type Agent, type Attachment, type Message, type Mode, type Profile } from "../lib/types";
import { FileChip } from "./FileChip";
import { githubPage } from "./FromGithub";
import { ModelList } from "./ModelList";
import { MoreMenu, WaysOn, type Page, type Way } from "./MoreMenu";
import { ProfileOptions } from "./Profiles";
import { Dot, Option, Popover, sends } from "./ui";

export function Composer({ id, placeholder, controls, ways, pages, onSend, onStop, onContinue, large, gauge, autoFocus = true, folder, others = [], commands, onCommands, onRepo }: {
  /** Whose unsent message this is. */
  id: string;
  placeholder: string;
  /** What's always in reach. The rest is behind the "+". */
  controls: ReactNode;
  ways: Way[];
  pages: Page[];
  onSend: (text: string, files: Attachment[]) => void | Promise<void>;
  onStop?: () => void;
  /** There's a turn that was stopped, to carry on with. */
  onContinue?: () => void;
  large?: boolean;
  /** Something small beside the send button. */
  gauge?: ReactNode;
  autoFocus?: boolean;
  /** Whose files "@" offers. */
  folder: string;
  /** More folders whose files it offers, in full. */
  others?: string[];
  /** What "/" offers. */
  commands: () => AppCommand[];
  /** The list is about to be shown, so it can be brought up to date. */
  onCommands: () => void;
  /** Something from this GitHub repository was attached. */
  onRepo?: (repo: string) => void;
}) {
  const [{ text, files = [] }, setMessage] = useState<Message>(() => unsent.get(id) ?? { text: "" });
  const own = useOwn();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [closed, setClosed] = useState(false);
  const [at, setAt] = useState(0);
  const [caret, setCaret] = useState(0);
  const [found, setFound] = useState<Found | null>(null);
  // In split view, dropped files go to the chat that's in use.
  const active = useRef(autoFocus);
  active.current = autoFocus;
  const input = useRef<HTMLTextAreaElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const sendKeys = useStore((s) => (s.settings.sendWith === "enter" ? "Enter" : "Ctrl+Enter"));
  // Read again when a folder's own commands arrive.
  useStore((s) => s.commands);

  const typed = closed ? null : /^\/([\w:-]*)$/.exec(text)?.[1].toLowerCase();
  const matches = typed == null ? [] : commands().filter((c) => c.name.toLowerCase().includes(typed)).sort((x, y) => +y.name.toLowerCase().startsWith(typed) - +x.name.toLowerCase().startsWith(typed));
  const listed = typed != null;
  const mention = closed ? null : mentionAt(text, caret);
  const pointing = !!mention;
  const looking = mention ? folderIn(mention.typed) : "";
  const fitting = useMemo(() => (mention && found ? fits(found, mention.typed) : []), [found, mention?.typed]);
  const options = listed ? matches.length : fitting.length;
  const chosen = Math.min(at, options - 1);
  const shell = text.startsWith("!");

  useEffect(() => {
    if (listed) onCommands();
  }, [listed]);

  // Looked up again each time, since agents add files.
  useEffect(() => {
    if (!pointing) return;
    let here = true;
    const none = () => [];
    setFound(null);
    if (looking) native.listFolder(looking).catch(none).then((inside) => here && setFound({ looking, inside }));
    else Promise.all([Promise.all([folder, ...others].filter(Boolean).map((f, i) => native.listFiles(f).catch(none).then((all: string[]) => (i ? all.map((x) => `${insideOf(f).replaceAll("\\", "/").replace(/\/$/, "")}/${x}`) : all)))).then((all) => all.flat()), isRemote(folder) ? [] : native.listOwn().catch(none)]).then(([project, own]) => here && setFound({ looking, project, own }));
    return () => void (here = false);
  }, [pointing, folder, others.join(), looking]);

  useLayoutEffect(() => {
    const el = input.current!;
    el.style.height = "0";
    el.style.height = `${Math.min(el.scrollHeight, 280)}px`;
  }, [text]);

  // Kept outside the component too, so it survives switching threads, even while a picture is still loading.
  const change = (patch: Partial<Message>) => {
    const next = { ...(unsent.get(id) ?? { text: "" }), ...patch };
    if (next.text || next.files?.length) unsent.set(id, next);
    else unsent.delete(id);
    setMessage(next);
  };

  const attach = async (all: Promise<Attachment>[], failed: (why: unknown) => void = () => setError("Some files couldn't be attached.")) => {
    if (!all.length) return;
    setError("");
    setAdding((n) => n + 1);
    const done = await Promise.allSettled(all);
    setAdding((n) => n - 1);
    const added = done.flatMap((d) => (d.status === "fulfilled" ? [d.value] : []));
    const wrong = done.find((d) => d.status === "rejected");
    if (wrong) failed(wrong.reason);
    change({ files: [...(unsent.get(id)?.files ?? []), ...added] });
    input.current?.focus();
  };
  const fromGithub = (which: Which) => {
    onRepo?.(which.repo);
    const file = attachIssue(which);
    return attach([file], (e) => setError(e instanceof Error ? e.message : String(e))).then(() => file).then((f) => !unsent.get(id)?.text.trim() && change({ text: taskFor(f) }), () => {});
  };
  const detach = (file: Attachment) => {
    change({ files: files.filter((x) => x !== file) });
    native.removeUploads([file.path]);
  };

  useEffect(() => {
    const listening = native.onDrop((over) => setDragging(over && active.current), (paths) => active.current && attach(paths.map(attachPath)), own);
    return () => void listening.then((stop) => stop());
  }, [id]);

  // From the preview next to the chat.
  useEffect(() => {
    const offered = ({ detail }: CustomEvent<{ id: string; file: File }>) => detail.id === id && attach([attachFile(detail.file)]);
    addEventListener("offer-file", offered as unknown as EventListener);
    return () => removeEventListener("offer-file", offered as unknown as EventListener);
  }, [id]);

  const submit = async (now = text) => {
    const message = now.trim();
    if ((!message && !files.length) || busy || adding || message === "!") return;
    const [, name, rest] = /^\/(\S+)\s*([\s\S]*)$/.exec(message) ?? [];
    const own = name && commands().find((c) => c.run && c.name === name);
    if (own) {
      change({ text: "" });
      setBusy(true);
      try {
        await own.run!(rest, files);
        if (own.sends && rest.trim()) change({ files: [] });
      } catch {
        // Its caller shows what went wrong.
        change({ text: message });
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      await onSend(message, shell ? [] : files);
      change({ text: "", files: shell ? files : [] });
    } catch {
      // The caller shows what went wrong; the message stays put so it can be sent again.
    } finally {
      setBusy(false);
    }
  };

  const choose = (c: AppCommand, run: boolean) => {
    // Only commands that need something after them wait for it.
    const needsMore = c.args?.startsWith("<") && !c.args.includes("optional");
    if (run && !needsMore) return submit(`/${c.name}`);
    change({ text: `/${c.name} ` });
    input.current?.focus();
  };

  const point = (path: string) => {
    const next = putMention(text, mention!.from, caret, path);
    change({ text: next.text });
    setCaret(next.caret);
    setAt(0);
    const el = input.current!;
    el.focus();
    // Once the new text is in.
    requestAnimationFrame(() => {
      el.setSelectionRange(next.caret, next.caret);
      // The key press reports where the cursor was before.
      setCaret(next.caret);
    });
  };

  // On the home screen the lists open downwards, where there can be less room.
  const [room, setRoom] = useState<number>();
  useLayoutEffect(() => {
    if (large && (listed || pointing)) setRoom(Math.max(96, Math.min(320, innerHeight - frame.current!.getBoundingClientRect().bottom - 24)));
  }, [large, listed, pointing, text]);

  const empty = !text.trim() && !files.length;
  const showStop = onStop && empty;
  const showContinue = !showStop && onContinue && empty;
  return (
    <div ref={frame} data-composer className="relative rounded-2xl bg-raised shadow-lift ring-1 ring-line transition-shadow focus-within:ring-ink/40">
      {listed && <CommandList most={room} commands={matches} at={chosen} typed={typed} below={large} onPoint={setAt} onChoose={(c) => choose(c, true)} />}
      {mention && !listed && found && (fitting.length > 0 ? <FileList most={room} paths={fitting} at={chosen} below={large} onPoint={setAt} onChoose={point} /> : <p role="status" className={`${LIST} px-4 py-3 text-sm text-soft ${large ? "top-full mt-2" : "bottom-full mb-2"}`}>{looking ? `Nothing in ${looking} fits.` : `No file${mention.typed ? ` called "${mention.typed}"` : "s"} here. Type a path like C:\\ to look anywhere on this PC.`}</p>)}
      {(files.length > 0 || adding > 0) && (
        <ul aria-label="Attached files" className="flex flex-wrap gap-2 px-4 pt-4">
          {files.map((file) => <li key={file.path}><FileChip file={file} onRemove={() => detach(file)} /></li>)}
          {adding > 0 && <li role="status" className="self-center text-sm text-soft">Adding</li>}
        </ul>
      )}
      <textarea
        ref={input}
        rows={1}
        autoFocus={autoFocus}
        value={text}
        aria-label={placeholder}
        placeholder={placeholder}
        aria-expanded={listed || fitting.length > 0}
        aria-controls={listed ? "commands" : fitting.length ? "files" : undefined}
        aria-activedescendant={listed && matches[chosen] ? `command-${matches[chosen].name}` : !listed && fitting[chosen] ? `file-${chosen}` : undefined}
        spellCheck={!shell}
        onChange={(e) => (change({ text: e.target.value }), setCaret(e.target.selectionStart), setAt(0), setClosed(false))}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
        onPaste={(e) => {
          // Office copies text along with a picture of it; the text is what's wanted then.
          const pasted = [...e.clipboardData.files];
          if (!pasted.length || e.clipboardData.getData("text/plain")) return;
          e.preventDefault();
          attach(pasted.map(attachFile));
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const enter = e.key === "Enter" && !e.shiftKey;
          if (options && (e.key === "ArrowDown" || e.key === "ArrowUp")) setAt((chosen + (e.key === "ArrowDown" ? 1 : -1) + options) % options);
          else if (!listed && options && fitting[chosen] !== mention!.typed && (enter || e.key === "Tab")) point(fitting[chosen]);
          else if (matches.length && (enter || e.key === "Tab")) choose(matches[chosen], enter);
          else if (sends(e)) submit();
          else if ((listed || pointing) && e.key === "Escape") setClosed(true);
          else if (e.key === "Escape" && onStop) onStop();
          else return;
          e.preventDefault();
        }}
        className={`block w-full resize-none bg-transparent px-5 pt-4 pb-2 leading-relaxed select-text ${shell ? "font-mono" : ""} ${large ? `min-h-24 ${shell ? "text-[15px]" : "text-[17px]"}` : `min-h-14 ${shell ? "text-sm" : ""}`}`}
      />
      {(shell || error) && <p role="status" className={`px-5 pb-2 text-[13px] ${error ? "text-cut" : "text-soft"}`}>{error || "Runs in this project's folder. The agent sees the result with your next message."}</p>}
      <div className="flex items-center gap-0.5 px-3 pb-3">
        {/* Everything in here gets narrower instead of going onto a second line. What it opens goes over whatever is below. */}
        <div className="@container relative min-w-0 flex-1 has-aria-expanded:z-40">
          {/* With little room, only the agent or folder gets shorter, and the rest are just icons. */}
          <div className="flex items-center gap-0.5 @max-md:*:not-nth-2:shrink-0">
            <div className="shrink-0"><Popover label="Add files or change how it works" up={!large} width={310} trigger={<Plus size={17} />}>{(close) => <MoreMenu close={close} onAttach={async () => attach((await native.pickFiles()).map(attachPath))} ways={ways} pages={[githubPage([folder, ...others], fromGithub), ...pages]} />}</Popover></div>
            {controls}
            <WaysOn ways={ways} />
          </div>
        </div>
        {gauge && <div className="mr-1 shrink-0">{gauge}</div>}
        <button
          type="button"
          aria-label={showStop ? "Stop the agent" : showContinue ? "Continue" : shell ? "Run" : "Send"}
          title={showStop ? "Stop the agent (Esc)" : showContinue ? "Continue where it stopped" : `${shell ? "Run" : "Send"} (${sendKeys})`}
          disabled={showContinue ? busy : !showStop && (empty || busy || adding > 0)}
          onClick={showStop ? onStop : showContinue ? onContinue : () => submit()}
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-on-accent transition hover:opacity-85 active:scale-94 disabled:bg-ink/12 disabled:text-soft disabled:opacity-100"
        >
          {showStop ? <Stop size={15} weight="fill" /> : showContinue ? <Play size={15} weight="fill" /> : <ArrowUp size={18} weight="bold" />}
        </button>
      </div>
      {dragging && <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl bg-raised text-sm font-medium ring-2 ring-ink ring-inset">Drop to attach</div>}
    </div>
  );
}

interface Found { looking: string; inside?: string[]; project?: string[]; own?: string[] }

/** The project's own files come first, then others on this PC. */
function fits({ looking, inside, project = [], own = [] }: Found, typed: string) {
  if (inside) return matchFiles(inside, typed.slice(looking.length), 200, true);
  const mine = matchFiles(project, typed);
  return [...mine, ...matchFiles(own, typed, mine.length ? 8 : 50, true)];
}

const LIST = "absolute inset-x-0 z-30 max-h-[min(320px,38vh)] overflow-y-auto rounded-xl bg-raised p-1.5 shadow-lift ring-1 ring-line";

function FileList({ most, paths, at, below, onPoint, onChoose }: { most?: number; paths: string[]; at: number; below?: boolean; onPoint: (i: number) => void; onChoose: (path: string) => void }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at, paths]);
  return (
    <ul ref={list} id="files" style={{ maxHeight: most }} role="listbox" aria-label="Files" className={`${LIST} ${below ? "top-full mt-2" : "bottom-full mb-2"}`}>
      {paths.map((path, i) => {
        const cut = nameFrom(path);
        return (
          <li key={path} id={`file-${i}`} role="option" aria-selected={i === at} title={path} onPointerMove={() => i !== at && onPoint(i)} onPointerDown={(e) => (e.preventDefault(), onChoose(path))} className="flex h-9 items-center gap-3 rounded-lg px-3 text-sm aria-selected:bg-ink/8">
            <span className="max-w-[60%] shrink-0 truncate font-medium">{path.slice(cut)}</span>
            <span className="min-w-0 truncate text-soft">{path.slice(0, cut).replace(/[\\/]$/, "")}</span>
          </li>
        );
      })}
    </ul>
  );
}

function CommandList({ most, commands, at, typed, below, onPoint, onChoose }: { most?: number; commands: AppCommand[]; at: number; typed: string; below?: boolean; onPoint: (i: number) => void; onChoose: (c: AppCommand) => void }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at, typed]);
  return (
    <ul ref={list} id="commands" style={{ maxHeight: most }} role="listbox" aria-label="Commands" className={`${LIST} ${below ? "top-full mt-2" : "bottom-full mb-2"}`}>
      {commands.map((c, i) => (
        <li
          key={c.name}
          id={`command-${c.name}`}
          role="option"
          aria-selected={i === at}
          onPointerMove={() => i !== at && onPoint(i)}
          onPointerDown={(e) => (e.preventDefault(), onChoose(c))}
          className="flex h-9 items-center gap-4 rounded-lg px-3 text-sm aria-selected:bg-ink/8"
        >
          <span className="w-44 shrink-0 truncate font-medium">/{c.name}</span>
          <span className="min-w-0 truncate text-soft">{c.hint}</span>
        </li>
      ))}
      {!commands.length && <li className="px-3 py-2 text-sm text-soft">{typed ? `No command matches "/${typed}".` : "This agent has no commands."}</li>}
    </ul>
  );
}

const Caret = () => <CaretDown size={11} className="shrink-0" />;

export function ProjectPicker({ value, onPick, onAdd }: { value: string | null; onPick: (id: string) => void; onAdd: () => void }) {
  const projects = useStore((s) => s.projects);
  const current = projects.find((p) => p.id === value);
  // Only those on the computer that's picked.
  const host = placeOf(current?.path ?? "")?.host;
  const here = projects.filter((p) => placeOf(p.path)?.host === host);
  const spaces = here.filter(isSpace);
  const edit = (id?: string) => useStore.setState({ spacing: { id, first: current?.id } });
  return (
    <Popover label="Folder" up={false} width={300} trigger={<>{isSpace(current) ? <Stack size={16} className="shrink-0" /> : <FolderSimple size={16} className="shrink-0" />}<span className="truncate">{current?.name ?? (value === "" ? "No folder" : "Choose a folder")}</span><Caret /></>}>
      {(close) => (
        <>
          {spaces.map((p) => (
            <div key={p.id} className="relative">
              <Option checked={p.id === value} hint={<span className="block truncate pr-9 pl-6">{membersOf(p).map((m) => m.name).join(", ")}</span>} onSelect={() => (onPick(p.id), close())}><Stack size={16} className="shrink-0" /><span className="truncate pr-9">{p.name}</span></Option>
              <button type="button" data-option aria-label={`Edit ${p.name}`} title="Edit workspace" onClick={() => (close(), edit(p.id))} className="absolute top-1/2 right-1 grid size-7 -translate-y-1/2 place-items-center rounded-md text-soft hover:bg-ink/8 hover:text-ink focus:bg-ink/8"><PencilSimple size={15} /></button>
            </div>
          ))}
          {spaces.length > 0 && <div className="my-1.5 border-t border-line" />}
          {here.filter((p) => !isSpace(p)).map((p) => (
            <Option key={p.id} checked={p.id === value} hint={<span className="block truncate">{placeOf(p.path)?.folder ?? p.path}</span>} onSelect={() => (onPick(p.id), close())}>{p.name}</Option>
          ))}
          {/* Stays in reach, however many projects there are. */}
          <div className={here.length ? "sticky -bottom-1.5 -mb-1.5 mt-1.5 border-t border-line bg-raised py-1.5" : ""}>
            {!host && <Option checked={value === ""} hint="Just a chat. Files it makes go in a place of its own." onSelect={() => (onPick(""), close())}>No folder</Option>}
            <Option onSelect={() => (close(), host ? useStore.setState({ placing: { host } }) : onAdd())}>{here.length ? "Add another folder" : "Choose a folder"}</Option>
            {!host && <Option onSelect={() => (close(), useStore.setState({ cloning: true }))}>Clone from GitHub</Option>}
            {here.length > 0 && <Option onSelect={() => (close(), edit())} hint={spaces.length ? undefined : "Several folders that one chat can work in"}>New workspace</Option>}
          </div>
        </>
      )}
    </Popover>
  );
}

export function ModePicker({ value, onPick, agents, up = true }: { value: Mode; onPick: (m: Mode) => void; agents: Agent[]; up?: boolean }) {
  const codex = agents.some((a) => a.driver === "codex");
  const plain = agents.some((a) => a.driver === "text" && !isAgy(a));
  return (
    <Popover label="Permissions" up={up} width={290} trigger={<><ShieldCheck size={16} className="shrink-0" /><span className="truncate @max-md:hidden">{MODES.find((m) => m.id === value)!.name}</span><CaretDown size={11} className="shrink-0 @max-md:hidden" /></>}>
      {(close) => (
        <>
          {MODES.map((m) => <Option key={m.id} checked={m.id === value} hint={m.hint} onSelect={() => (onPick(m.id), close())}>{m.name}</Option>)}
          {(codex || plain) && (
            <p className="mx-2.5 mt-1.5 border-t border-line pt-2 pb-1 text-[13px] leading-snug text-soft">
              {codex && "Codex can't stop to ask here, so Ask first makes it read-only. "}
              {plain && "Agents that only print text use their own permission settings."}
            </p>
          )}
        </>
      )}
    </Popover>
  );
}

export function AgentPicker({ folder, agentId, model, trigger, note, profileId, onProfile, onPick, auto }: { /** Said at the top. Picking then starts something, so it has to be one model. */ note?: string; folder?: string; /** The model is picked for it. */ auto?: boolean; profileId?: string; onProfile?: (p: Profile | null) => void; agentId: string; model: string; /** Said instead of what's picked now. */ trigger?: string; onPick: (agentId: string, model: string) => void }) {
  const { agents, found, catalogs, keys, settings } = usePick("agents", "found", "catalogs", "keys", "settings");
  const ready = readyAt({ found, keys }, folder);
  const profile = settings.profiles.find((p) => p.id === profileId && p.agentId === agentId);
  const current = agents.find((a) => a.id === agentId);
  const [seen, setSeen] = useState(agentId);
  const showing = agents.find((a) => a.id === seen) ?? current ?? agents[0];
  const name = auto ? autoName(model, current, catalogs) : model && modelsOf(current, catalogs).find((m) => m.id === model)?.name;
  return (
    <Popover
      label={trigger ?? "Agent and model"}
      width={320}
      onOpen={() => setSeen(agentId)}
      trigger={trigger ? <><span className="truncate">{trigger}</span><Caret /></> : <><Dot color={current?.color ?? "var(--line)"} /><span className="truncate text-ink" title={[current?.name, name].filter(Boolean).join(", ")}>{profile?.name ?? (name || current?.name) ?? "Pick an agent"}</span><Caret /></>}
    >
      {(close) => (
        <>
          {note && <p className="mb-1.5 border-b border-line px-2.5 pt-1 pb-2.5 text-[13px] leading-snug whitespace-normal text-soft">{note}</p>}
          {onProfile && settings.profiles.length > 0 && <div role="group" aria-label="Profile" className="mb-1.5 border-b border-line pb-1.5"><ProfileOptions folder={folder} value={profile?.id} onPick={(p) => (onProfile(p), close())} /></div>}
          <div role="group" aria-label="Agent" className="mb-1.5 flex flex-wrap gap-0.5 border-b border-line pb-1.5">
            {agents.map((a) => {
              const missing = problemWith(a, ready);
              return (
                <button key={a.id} type="button" disabled={!!missing} title={missing || undefined} aria-pressed={a.id === showing.id} onClick={() => setSeen(a.id)} className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-soft hover:text-ink disabled:pointer-events-none disabled:opacity-45 aria-pressed:bg-ink/10 aria-pressed:text-ink">
                  <Dot color={a.color} /> {a.name}
                </button>
              );
            })}
          </div>
          <ModelList key={showing.id} named={!!note} agent={showing} value={showing.id === agentId ? (auto ? AUTO : model) : "-"} onPick={(m) => (onPick(showing.id, m), close())} />
          <div className="mt-1.5 border-t border-line pt-1.5"><Option onSelect={() => go({ page: "agents" })}>Manage agents</Option></div>
        </>
      )}
    </Popover>
  );
}
