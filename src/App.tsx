import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useLayoutEffect } from "react";
import { AgentsPage } from "./components/AgentsPage";
import { Home } from "./components/Home";
import { LeadWire } from "./components/LeadWire";
import { Palette } from "./components/Palette";
import { Settings } from "./components/Settings";
import { Sidebar } from "./components/Sidebar";
import { CompareDialog } from "./components/CompareDialog";
import { PlaceDialog } from "./components/PlaceDialog";
import { CloneDialog, PublishDialog } from "./components/HubDialogs";
import { SpaceDialog } from "./components/SpaceDialog";
import { UndoDialog } from "./components/UndoDialog";
import { DeleteDialog, ThreadMenu } from "./components/ThreadMenu";
import { InFront, OwnWindows } from "./components/OwnWindows";
import { Panes } from "./components/Panes";
import { TopBar } from "./components/TopBar";
import { Voyage } from "./components/Voyage";
import { lookOf, wear } from "./lib/looks";
import { moveByBar } from "./lib/drag";
import { native, win } from "./lib/native";
import { go, togglePanel, toggleTerminal, usePick, useStore } from "./lib/store";

const NARROW = 960;

/** The width of this system's scrollbar, so scrolling content lines up with what's below it. */
function measureScrollbar() {
  const probe = Object.assign(document.createElement("div"), { style: "position:absolute;width:100px;height:100px;overflow:scroll" });
  document.body.append(probe);
  document.documentElement.style.setProperty("--bar", `${Math.min(probe.offsetWidth - probe.clientWidth, 24)}px`);
  probe.remove();
}

export default function App() {
  return (
    <>
      <Main />
      <Voyage />
    </>
  );
}

function Main() {
  const { ready, view, theme, sidebar } = usePick("ready", "view", "theme", "sidebar");
  const [menuOpen, deleting, undoing, placing, comparing, spacing, publishing, cloning] = [useStore((s) => !!s.menu), useStore((s) => !!s.deleting), useStore((s) => !!s.undoing), useStore((s) => !!s.placing), useStore((s) => !!s.comparing), useStore((s) => !!s.spacing), useStore((s) => !!s.publishing), useStore((s) => s.cloning)];
  const zoom = useStore((s) => s.settings.zoom);
  const { looks, ownLooks } = useStore((s) => s.settings);

  useLayoutEffect(measureScrollbar, []);
  useEffect(() => moveByBar(window, () => win.drag(), () => win.maximize()), []);
  useEffect(() => {
    if (ready) native.setZoom(zoom).then(measureScrollbar, (e) => console.error("Couldn't change the size", e));
  }, [ready, zoom]);

  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "system" ? system.matches : theme === "dark";
      const side = dark ? "dark" : "light";
      const look = lookOf(side, looks[side], ownLooks);
      wear(look, document.documentElement);
      useStore.setState({ dark, look });
    };
    apply();
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [theme, looks, ownLooks]);

  useEffect(() => {
    let narrow = innerWidth < NARROW;
    if (narrow) useStore.setState({ sidebar: false });
    const resize = () => {
      const now = innerWidth < NARROW;
      if (now !== narrow) useStore.setState({ sidebar: !now });
      narrow = now;
    };
    const keys = (e: KeyboardEvent) => {
      const target = e.target as Element;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === ",") {
        e.preventDefault();
        return useStore.setState((s) => (s.deleting || s.undoing || s.comparing ? {} : { settingsOpen: !s.settingsOpen, palette: false, menu: null }));
      }
      if (target.closest?.("dialog")) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) {
        // Start typing anywhere and it lands in the message box.
        const typing = e.key.length === 1 && e.key !== " " && !e.altKey && !e.ctrlKey && !e.metaKey;
        if (typing && !target.closest?.("input, textarea, select, .xterm, [role=menu], [role=dialog]")) {
          const { view } = useStore.getState();
          document.querySelector<HTMLElement>(`${view.page === "thread" ? `[data-pane="${view.id}"] ` : ""}:is([data-asking] input, [data-composer] textarea)`)?.focus();
        };
        return;
      }
      const key = e.key.toLowerCase();
      // Inside a terminal, Ctrl+D, Ctrl+K and the rest belong to the shell.
      if (key !== "j" && (e.target as Element).closest?.(".xterm")) return;
      if (key === "k") useStore.setState((s) => ({ palette: !s.palette }));
      else if (key === "n") go({ page: "home" });
      else if (key === "b") useStore.setState((s) => ({ sidebar: !s.sidebar }));
      else if (key === "d") togglePanel();
      else if (key === "j") {
        const { view } = useStore.getState();
        if (view.page === "thread") toggleTerminal(view.id);
      } else return;
      e.preventDefault();
    };
    // The web view's own menu (Back, Reload, Print) has no place here, except for text.
    const context = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.("input, textarea, .xterm") && !getSelection()?.toString()) e.preventDefault();
    };
    addEventListener("contextmenu", context);
    addEventListener("resize", resize);
    addEventListener("keydown", keys);
    return () => {
      removeEventListener("contextmenu", context);
      removeEventListener("resize", resize);
      removeEventListener("keydown", keys);
    };
  }, []);

  if (!ready) return null;
  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex h-full">
        <AnimatePresence initial={false}>
          {sidebar && (
            <motion.div className="h-full shrink-0 overflow-hidden" initial={{ width: 0 }} animate={{ width: 300 }} exit={{ width: 0 }} transition={{ type: "spring", stiffness: 420, damping: 42 }}>
              <Sidebar />
            </motion.div>
          )}
        </AnimatePresence>
        <main className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          {view.page === "home" && <Home />}
          {view.page === "agents" && <AgentsPage />}
          {view.page === "thread" && <Panes id={view.id} />}
        </main>
        <LeadWire />
      </div>
      <Palette />
      <OwnWindows />
      <InFront when={menuOpen}><ThreadMenu /></InFront>
      <InFront when={deleting}><DeleteDialog /></InFront>
      <InFront when={undoing}><UndoDialog /></InFront>
      <InFront when={placing}><PlaceDialog /></InFront>
      <InFront when={comparing}><CompareDialog /></InFront>
      <InFront when={spacing}><SpaceDialog /></InFront>
      <InFront when={publishing}><PublishDialog /></InFront>
      <InFront when={cloning}><CloneDialog /></InFront>
      <Settings />
    </MotionConfig>
  );
}
