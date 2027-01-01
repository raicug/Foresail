import { useEffect, useRef, useState } from "react";
import { version } from "../../package.json";
import { water } from "../lib/boat";
import { desktop } from "../lib/native";
import { useStore } from "../lib/store";
import { Boat, Wave } from "./Boat";

/** The version that was open last time. */
const before = desktop ? localStorage.getItem("opened") : version;
/** Kept here as well as in the settings, which aren't loaded yet when the boat sets off. */
const off = localStorage.getItem("boat") === "off";
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How long the boat is on its way at least, and how long the sky and the water take to part. */
const RIDE = 2100;
const PART = 1150;
/** On the home screen a wave builds, throws the boat to its place above the heading, and it bobs there until it lies still. */
const SWELL = 420;
const FLY = 960;
const SETTLE = 950;
/** How far up the window the wave lifts it. */
const HEAVE = 0.15;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const easeOut = (n: number) => 1 - (1 - n) ** 3;
/** Lets go gently, then moves off with some weight. */
const easeAway = (n: number) => (n < 0.5 ? 8 * n ** 4 : 1 - (2 - 2 * n) ** 4 / 2);

const mix = (from: number, to: number, n: number) => from + (to - from) * n;

/** The first time a new version opens, the boat rides in while the app loads. Then the sky and the water part from the horizon outwards, and a wave throws it to its place on the home screen. */
export function Voyage() {
  const ready = useStore((s) => s.ready);
  // Versions before this one didn't keep track. Someone who has used the app before must have updated.
  const used = useStore((s) => s.ready && (s.projects.length > 0 || s.threads.length > 0));
  const wanted = useStore((s) => s.settings.updateBoat);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (desktop && ready) localStorage.setItem("opened", version);
  }, [ready]);
  useEffect(() => {
    if (ready) localStorage.setItem("boat", wanted ? "on" : "off");
  }, [ready, wanted]);
  if (off || over || before === version || (!before && !used)) return null;
  return <Sea onOver={() => setOver(true)} />;
}

/** Each drop's direction, speed and size, the same every time. */
const DROPS = Array.from({ length: 18 }, (_, i) => ({ way: (i / 17) * 2 - 1, fast: 0.55 + ((i * 7) % 11) / 22, big: 0.45 + ((i * 5) % 9) / 14 }));

/** Moves the drops of a splash that began `s` seconds ago. */
function splash(group: SVGGElement, s: number, x: number, y: number, speed: number, fall: number, size: number) {
  DROPS.forEach((d, i) => {
    const drop = group.children[i];
    drop.setAttribute("cx", (x + d.way * speed * 0.62 * s).toFixed(1));
    drop.setAttribute("cy", (y - d.fast * speed * (1.15 - 0.5 * Math.abs(d.way)) * s + (fall * s * s) / 2).toFixed(1));
    drop.setAttribute("r", (s ? size * d.big * clamp(1.6 - s * 2.4) : 0).toFixed(2));
  });
}

function Sea({ onOver }: { onOver: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const boat = useRef<SVGGElement>(null);
  const far = useRef<SVGPathElement>(null);
  const near = useRef<SVGPathElement>(null);
  const crest = useRef<SVGPathElement>(null);
  const sky = useRef<SVGGElement>(null);
  const air = useRef<SVGPathElement>(null);
  const rim = useRef<SVGPathElement>(null);
  const sea = useRef<SVGGElement>(null);
  const front = useRef<SVGGElement>(null);
  const ripple = useRef<SVGGElement>(null);
  const leap = useRef<SVGGElement>(null);
  const plop = useRef<SVGGElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const over = useRef(onOver);
  over.current = onOver;

  useEffect(() => {
    let frame = 0;
    let began = 0;
    let opened = 0;
    let hurry = false;
    const draw = (now: number) => {
      const el = box.current!;
      began ||= now;
      const t = now - began;
      if (!opened && useStore.getState().ready && (hurry || t > (still ? 1100 : RIDE))) opened = now;
      const since = opened ? now - opened : 0;
      // Only the home screen has a place for the boat, and only when the window is tall enough.
      const place = still || !opened ? undefined : document.querySelector("[data-mooring]")?.getBoundingClientRect();
      const mooring = place?.width ? place : undefined;
      // The water stays until it has thrown the boat.
      const out = clamp((since - (mooring ? SWELL * 0.75 : 0)) / (still ? 250 : PART));
      if (mooring ? since >= SWELL + FLY + SETTLE : out === 1) return over.current();
      frame = requestAnimationFrame(draw);

      const { clientWidth: w, clientHeight: h } = el;
      const scale = Math.min(0.32, w / 3000, h / 2000);
      const x = w / 2;
      const y = h * 0.5;
      const rough = still ? 0 : 1;
      const come = still ? 1 : easeOut(clamp(t / 900));
      const level = y + 75 * scale + (1 - come) * h * 0.3;
      const drift = (still ? 0 : t / 1000) * 2.4;

      // The wave that throws the boat: the water draws back first, then heaves up, and drops once the boat has left it.
      const swell = mooring ? clamp(since / SWELL) : 0;
      const fly = mooring ? clamp((since - SWELL) / FLY) : 0;
      const settle = mooring ? clamp((since - SWELL - FLY) / SETTLE) : 0;
      const heave = h * HEAVE * (swell < 0.45 ? -0.3 * Math.sin((Math.PI * swell) / 0.45) : ((swell - 0.45) / 0.55) ** 2) * (1 - clamp(fly * 2.5));

      /** Where the boat floats `ms` after setting off, in the window's measurements. */
      const afloat = (ms: number) => {
        const across = still ? 0 : 40 * Math.sin((ms / 1000) * 2.1) - (1 - easeOut(clamp(ms / 900))) * (w / scale) * 0.35;
        const at = (n: number) => water(627 + across + n, rough, still ? 0 : (ms / 1000) * 2.4);
        return { x: x + across * scale, y: level + (at(0) - 951 - 15) * scale, tilt: (Math.atan((at(60) - at(-60)) / 120) * 90) / Math.PI };
      };
      const here = afloat(t);

      // From the logo's measurements to the window's, with the boat's middle at `x` and the water at `y`.
      const line = (height: number, drift: number, slow: number, lift: number) =>
        Array.from({ length: Math.ceil(w / 14) + 2 }, (_, i) => {
          const hump = lift * Math.exp(-(((i * 14 - here.x) / (w * 0.13)) ** 2));
          return `${i ? "L" : "M"}${i * 14} ${(height - hump + (water((i * 14 - x) / scale / slow + 627, rough, drift) - 951) * scale).toFixed(1)}`;
        }).join("");
      const top = line(level, drift, 1, heave);
      crest.current!.setAttribute("d", top);
      air.current!.setAttribute("d", `${top}V-20H0Z`);
      rim.current!.setAttribute("d", top);
      near.current!.setAttribute("d", `${top}V${h * 1.3}H0Z`);
      far.current!.setAttribute("d", `${line(level - 46 * scale, 1.7 - drift * 0.6, 1.7, heave * 0.7)}V${h * 1.3}H0Z`);

      const away = still ? 0 : easeAway(out);
      const sink = away * (h - level + 780 * scale);
      const pose = { ...here, size: scale, turn: 880, squash: 1 };
      if (!mooring) {
        // With nowhere to go, it catches the wind as the water carries it down.
        pose.x += away * w * 0.12;
        pose.y += sink;
      } else if (!fly) {
        pose.y -= heave;
        pose.tilt -= 16 * swell ** 2;
      } else {
        // The mooring shows 744 of the logo's measurements across, starting at 255 and 236.
        const small = mooring.width / 744;
        const to = { x: mooring.x + (627 - 255) * small, y: mooring.y + (880 - 236) * small };
        const from = afloat(opened - began + SWELL);
        const start = from.y - h * HEAVE;
        // Thrown like a real thing: it slows on the way up, and falls the last bit into place.
        const peak = to.y - Math.min(70, mooring.y * 0.6);
        const rise = Math.sqrt(Math.max(1, start - peak));
        const half = rise / (rise + Math.sqrt(to.y - peak));
        const bob = Math.sin(settle * 15) * Math.exp(-4.5 * settle) * (1 - settle);
        pose.x = mix(from.x, to.x, fly);
        pose.y = (fly < half ? peak + (start - peak) * (1 - fly / half) ** 2 : peak + (to.y - peak) * ((fly - half) / (1 - half)) ** 2) + 130 * small * bob;
        pose.size = mix(scale, small, 1 - (1 - fly) ** 2);
        // One flip backwards on the way, around its middle rather than its hull.
        pose.tilt = mix(from.tilt - 16, -360, 1 - (1 - fly) ** 1.6) + 16 * Math.sin(settle * 13) * Math.exp(-4 * settle) * (1 - settle);
        pose.turn = 880 - 290 * Math.sqrt(Math.sin(Math.PI * fly));
        pose.squash = 1 - 0.35 * bob;
        // The whole boat stays in the window while it turns, easing off before the top instead of stopping dead.
        const middle = pose.y - (880 - pose.turn) * pose.size;
        const room = 400 * pose.size + 10;
        pose.y += (Math.sqrt((middle - room) ** 2 + 400 * Math.sin(Math.PI * fly)) - (middle - room)) / 2;

        const spread = 1 - (1 - settle) ** 4;
        ripple.current!.setAttribute(
          "transform",
          `translate(${to.x} ${to.y + 71 * small}) scale(${small * mix(0.3, 1, spread)} ${small * (1 + 2.4 * Math.cos(settle * 17) * Math.exp(-5 * settle) * (1 - settle))}) translate(-627 -951)`,
        );
        ripple.current!.style.opacity = String(clamp(settle * 14));
        el.style.pointerEvents = settle ? "none" : "";
        splash(leap.current!, (fly * FLY) / 1000, from.x, start, h * 0.75, h * 1.5, 9);
        splash(plop.current!, (settle * SETTLE) / 1000, to.x, to.y + 40 * small, h * 0.34, h * 1.15, 3.4);
      }
      boat.current!.setAttribute(
        "transform",
        `translate(${pose.x.toFixed(2)} ${(pose.y - (880 - pose.turn) * pose.size).toFixed(2)}) rotate(${pose.tilt.toFixed(2)}) scale(${(pose.size * (2 - pose.squash)).toFixed(5)} ${(pose.size * pose.squash).toFixed(5)}) translate(-627 ${-pose.turn})`,
      );
      boat.current!.style.setProperty("--landed", clamp((fly - 0.55) / 0.35).toFixed(3));

      // In the middle of the water, right under the boat.
      words.current!.style.top = `${(y + 75 * scale + h) / 2}px`;
      words.current!.style.opacity = String(Math.min(clamp((t - 250) / 400), 1 - clamp(since / 280)));

      if (still) el.style.opacity = String(1 - out);
      sky.current!.setAttribute("transform", `translate(0 ${(-away * (level + 40)).toFixed(1)})`);
      // Far enough that the mast is gone too.
      for (const part of [sea, front]) part.current!.setAttribute("transform", `translate(0 ${sink.toFixed(1)})`);
    };
    frame = requestAnimationFrame(draw);
    const skip = () => void (hurry = true);
    addEventListener("keydown", skip);
    addEventListener("pointerdown", skip);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("keydown", skip);
      removeEventListener("pointerdown", skip);
    };
  }, []);

  return (
    <div ref={box} data-bar data-voyage={still ? "still" : "boat"} className="fixed inset-0 z-[1000] overflow-hidden text-white">
      <svg aria-hidden className="absolute inset-0 size-full">
        <radialGradient id="voyage-sky" cx=".15" cy=".1" r="1.05">
          <stop stopColor="#0c93fe" /><stop offset=".35" stopColor="#036ff6" /><stop offset=".62" stopColor="#0058e9" /><stop offset="1" stopColor="#0048d9" />
        </radialGradient>
        <g ref={sky}>
          <path ref={air} fill="url(#voyage-sky)" />
          <path ref={rim} fill="none" stroke="#8fccfb" strokeWidth="9" />
        </g>
        <g ref={sea}>
          <path ref={far} fill="#0769f2" />
        </g>
        <g ref={leap} fill="#8fccfb">{DROPS.map((_, i) => <circle key={i} r="0" />)}</g>
        <g ref={plop} fill="var(--boat-wave)">{DROPS.map((_, i) => <circle key={i} r="0" />)}</g>
        <g ref={ripple} opacity="0"><Wave /></g>
        <g ref={boat}><Boat /></g>
        <g ref={front}>
          <path ref={near} fill="#0043cc" />
          <path ref={crest} fill="none" stroke="#8fccfb" strokeWidth="9" />
        </g>
      </svg>
      <p ref={words} role="status" className="absolute inset-x-0 -translate-y-1/2 text-center text-xl font-medium opacity-0">Updated to {version}</p>
    </div>
  );
}
