import { useRef } from "preact/hooks";
import { Icon } from "./Icon.jsx";
import { Logo } from "./Logo.jsx";
import {
  mock, secret, setTheme, theme, toast, unlockSecret,
} from "../store.js";
import { go, route } from "../router.js";

const TAPS = 5;
const TAP_WINDOW = 2500;

const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

const ThemeToggle = () => {
  const current = theme.value ?? (systemDark() ? "dark" : "light");
  return (
    <div class="pill-toggle" role="group" aria-label="Theme" data-current={current}>
      <span class="thumb" aria-hidden="true" />
      {[["light", "sun", "Light mode"], ["dark", "moon", "Dark mode"]].map(([value, icon, label]) => (
        <button key={value} type="button" aria-pressed={current === value} aria-label={label}
          title={label} onClick={() => setTheme(value)}><Icon name={icon} size={15} /></button>
      ))}
    </div>
  );
};

export const Header = () => {
  const taps = useRef([]);
  const onLogo = () => {
    if (route.value !== "/") go("/");
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < TAP_WINDOW), now];
    if (taps.current.length >= TAPS) {
      taps.current = [];
      unlockSecret(!secret.value);
      toast(secret.value ? "🔓 Secret menu unlocked" : "🔒 Secret menu hidden");
    }
  };
  return (
    <header class="app-header">
      <button class="logo" onClick={onLogo} aria-label="Iris">
        <Logo /> <span class="logo-text">Iris</span>
      </button>
      {mock && <span class="pill">demo</span>}
      <span class="spacer" />
      <ThemeToggle />
    </header>
  );
};
