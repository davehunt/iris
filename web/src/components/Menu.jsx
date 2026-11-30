import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "./Icon.jsx";

// Small popover menu; items are { label, icon, onClick, danger, disabled }.
export const Menu = ({ label, items, icon = "more", align = "right" }) => {
  const [open, setOpen] = useState(false);
  const root = useRef();
  const list = useRef();
  const [side, setSide] = useState(align);
  // Flip to the other side if the popover would leave the viewport.
  useLayoutEffect(() => {
    if (!open) { setSide(align); return; }
    const rect = list.current?.getBoundingClientRect();
    if (!rect) return;
    if (rect.left < 8) setSide("left");
    else if (rect.right > window.innerWidth - 8) setSide("right");
  }, [open, align]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    const key = (event) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <span class="menu" ref={root}>
      <button class="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open}
        onClick={(event) => { event.stopPropagation(); setOpen(!open); }}>
        <Icon name={icon} />
      </button>
      {open && (
        <ul ref={list} class={`menu-list menu-${side}`} role="menu">
          {items.filter(Boolean).map((item) => (
            <li key={item.label} role="none">
              <button role="menuitem" class={item.danger ? "danger" : ""} disabled={item.disabled}
                onClick={(event) => { event.stopPropagation(); setOpen(false); item.onClick(); }}>
                {item.icon && <Icon name={item.icon} size={16} />}{item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
};
