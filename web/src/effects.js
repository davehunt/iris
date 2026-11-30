// Single source of truth for browser-side effect frames lives next to the firmware
// (src/effects.js, a classic script covered by the Python tests).
import source from "../../src/effects.js?raw";

export const SPECIAL_PRESETS = new Function(`${source}\nreturn SPECIAL_PRESETS;`)();
export const effectById = (id) => SPECIAL_PRESETS.find((effect) => effect.id === id);
