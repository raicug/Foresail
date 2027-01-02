import { native } from "./native";
import { useStore } from "./store";

/** Several chats can finish at once, and one sound says enough. */
const APART = 1500;
let last = -Infinity;

/** The sound for when a chat has something for you, unless that's turned off. */
export function chime() {
  if (!useStore.getState().settings.sound || performance.now() - last < APART) return;
  last = performance.now();
  native.chime().catch((e) => console.error("Couldn't play the sound", e));
}

/** A Windows alert about a chat, with the sound. */
export function alertAbout(chat: string, title: string, text: string) {
  chime();
  native.notify(chat, title, text).catch((e) => console.error("Couldn't show an alert", e));
}
