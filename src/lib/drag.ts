/** Moving a window by its top bar. The page does this itself, because the ready-made way only works on empty parts of the bar, and not at all with a dialog open. */

/** How tall the top bar is. */
const BAR = 52;
/** How far something that can also be pressed has to be pulled before the window comes along. */
const PULL = 4;

/** What pressing here does: "now" moves the window, "pulled" only does once the mouse moves, and "cover" is the same for what's around a dialog. */
export function grabs(at: Element, y: number): "now" | "pulled" | "cover" | "" {
  if (y >= BAR) return "";
  if (at.matches("dialog, [data-cover]")) return "cover";
  if (!at.closest("[data-bar]") || at.closest("input, textarea, [popover], [role=menu], [role=dialog]")) return "";
  if (at.closest("[data-pull]")) return "pulled";
  return at.closest("button, a") ? "" : "now";
}

/** Gives back how to stop. */
export function moveByBar(w: Window, move: () => void, maximize: () => void) {
  let held: { at: Element; kind: string; x: number; y: number } | undefined;
  let moved = false;

  const press = (e: PointerEvent) => {
    // Not the one sent on below.
    if (!e.isTrusted) return;
    moved = false;
    held = undefined;
    const at = e.target as Element;
    const kind = e.button === 0 && at.nodeType === 1 ? grabs(at, e.clientY) : "";
    if (!kind) return;
    held = { at, kind, x: e.clientX, y: e.clientY };
    // It would close the dialog before the window could be moved.
    if (kind === "cover") e.stopPropagation();
  };
  const down = (e: MouseEvent) => {
    if (held?.kind !== "now") return;
    held = undefined;
    e.preventDefault();
    if (e.detail && e.detail % 2 === 0) maximize();
    else move();
  };
  const pull = (e: MouseEvent) => {
    if (!held || Math.hypot(e.clientX - held.x, e.clientY - held.y) < PULL) return;
    held = undefined;
    if (!(e.buttons & 1)) return;
    moved = true;
    move();
  };
  const release = () => {
    const was = held;
    held = undefined;
    // Only a click, so it closes the dialog after all.
    if (was?.kind === "cover") was.at.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: was.x, clientY: was.y }));
  };
  const click = (e: MouseEvent) => {
    if (!moved) return;
    moved = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const all = { pointerdown: press, mousedown: down, mousemove: pull, mouseup: release, click } as unknown as Record<string, (e: Event) => void>;
  for (const [name, run] of Object.entries(all)) w.addEventListener(name, run, true);
  return () => {
    for (const [name, run] of Object.entries(all)) w.removeEventListener(name, run, true);
  };
}
