import { signal } from "@preact/signals";
import { useEffect, useState } from "preact/hooks";
import { Icon } from "./Icon.jsx";
import { Leds } from "./Leds.jsx";
import { Menu } from "./Menu.jsx";
import { effectById } from "../effects.js";
import { offFrame } from "../pixels.js";
import { favourites, me, nameOf, apply, toggleFavourite, target } from "../store.js";

// Only one browser-side preview runs at a time; it loops until stopped.
export const previewKey = signal(undefined);

// The first moment an effect is visibly lit, so a preview never opens on dark LEDs.
const firstLit = (frameAt, duration) => {
  for (let t = 0; t < duration; t += 0.05) {
    if (frameAt(t).some((pixel) => pixel[3] >= 0.02)) return t;
  }
  return 0;
};

const useFrame = (item) => {
  const [frame, setFrame] = useState();
  const active = previewKey.value === item.key;
  useEffect(() => {
    if (!active || !item.effect) { setFrame(undefined); return undefined; }
    const effect = effectById(item.effect);
    const next = effect.create(Date.now() / 1000);
    const offset = firstLit(next, effect.duration);
    const start = performance.now();
    let timer;
    const tick = () => {
      setFrame(next((((performance.now() - start) / 1000) + offset) % effect.duration));
      timer = setTimeout(tick, 50);
    };
    tick();
    return () => clearTimeout(timer);
  }, [active]);
  return active ? frame ?? item.pixels ?? offFrame() : undefined;
};

// item: { key, emoji, label, description, pixels?, effect?, deletable?, ariaLabel? }
export const Tile = ({ item, onEdit, onRename, onDelete }) => {
  const frame = useFrame(item);
  const fav = favourites.value.includes(item.key);
  const to = target.value;
  const previewing = previewKey.value === item.key;
  const mine = me.value;
  const name = item.label || item.emoji;
  const hoverPlay = (event) => {
    if (item.effect && event.pointerType === "mouse") previewKey.value = item.key;
  };
  const hoverStop = () => { if (previewKey.value === item.key) previewKey.value = undefined; };
  const menu = [
    item.effect && {
      label: previewing ? "Stop preview" : "Preview",
      icon: previewing ? "stop" : "play",
      onClick: () => { previewKey.value = previewing ? undefined : item.key; },
    },
    to !== mine && { label: "Show on my device", icon: "send", onClick: () => apply(mine, item) },
    !item.secret && { label: fav ? "Remove favourite" : "Favourite", icon: "star", onClick: () => toggleFavourite(item.key) },
    item.pixels && !item.effect && onEdit && { label: "Edit as new…", icon: "edit", onClick: () => onEdit(item) },
    item.deletable && { label: "Edit details", icon: "edit", onClick: () => onRename(item) },
    item.deletable && { label: "Delete", icon: "trash", danger: true, onClick: () => onDelete(item) },
  ];
  return (
    <div class="tile" onPointerEnter={hoverPlay} onPointerLeave={hoverStop}>
      <button class="tile-main" onClick={() => { previewKey.value = undefined; apply(to, item); }}
        title={[item.label, item.description].filter(Boolean).join(" – ") || undefined}
        aria-label={`Send ${item.ariaLabel || name} to ${nameOf(to)}`}>
        <span class="tile-emoji" aria-hidden="true">{item.emoji}</span>
        <Leds pixels={frame ?? item.pixels} size="sm" />
      </button>
      <span class="tile-badges">
        {item.effect && <span role="img" aria-label="Animated" title="Animated"><Icon name="play" size={14} fill="currentColor" /></span>}
        {fav && !item.secret && <span role="img" aria-label="Favourite"><Icon name="star" size={14} fill="currentColor" /></span>}
      </span>
      <Menu label={`More for ${item.ariaLabel || name}`} items={menu} />
    </div>
  );
};
