import { useEffect, useRef, useState } from "preact/hooks";
import { theme } from "../store.js";

// Full searchable emoji picker (emoji-picker-element), loaded only when first opened.
const Panel = ({ onPick }) => {
  const ref = useRef();
  const dark = (theme.value ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
  useEffect(() => {
    let alive = true;
    Promise.all([
      import("emoji-picker-element"),
      import("emoji-picker-element-data/en/emojibase/data.json?url"),
    ]).then(([, data]) => {
      if (alive && ref.current) ref.current.dataSource = data.default;
    });
    const el = ref.current;
    const click = (event) => onPick(event.detail.unicode);
    el.addEventListener("emoji-click", click);
    return () => { alive = false; el.removeEventListener("emoji-click", click); };
  }, []);
  return <emoji-picker ref={ref} class={dark ? "dark" : "light"} />;
};

export const EmojiPicker = ({ value, onChange }) => {
  const [open, setOpen] = useState(false);
  return (
    <div class="emoji-field">
      <div class="emoji-row">
        <button type="button" class="emoji-current" aria-expanded={open} aria-label="Choose emoji"
          onClick={() => setOpen(!open)}>{value || "🙂"}</button>
        <span class="muted">{open ? "Pick an emoji" : "Tap to change"}</span>
      </div>
      {open && <Panel onPick={(emoji) => { onChange(emoji); setOpen(false); }} />}
    </div>
  );
};
