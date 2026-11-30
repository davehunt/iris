import { signal } from "@preact/signals";

const read = () => (globalThis.location?.hash || "#/").replace(/^#/, "") || "/";
export const route = signal(read());
if (typeof window !== "undefined")
  window.addEventListener("hashchange", () => { route.value = read(); window.scrollTo(0, 0); });
export const go = (path) => { location.hash = path; };

// Preset handed from the home page to the editor ("Edit" on a tile).
export const draft = signal(undefined);
