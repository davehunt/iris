import { useMemo } from "preact/hooks";
import { DeviceStrip } from "../components/DeviceStrip.jsx";
import { Tile } from "../components/Tile.jsx";
import { Menu } from "../components/Menu.jsx";
import { Icon } from "../components/Icon.jsx";
import { askConfirm, askPreset } from "../components/Dialogs.jsx";
import {
  devices, favourites, me, nameOf, powerOff, pressButton, recent, refresh, secret,
  target, deletePreset, renamePreset, unlockSecret,
} from "../store.js";
import { activeSeasons, nextWindow } from "../seasons.js";
import { alwaysEffects, presetItems, allKnownItems } from "../items.js";
import { EVENTS, eventItems } from "../events.js";
import { draft, go } from "../router.js";
import { formatPresetName, isEmoji } from "../emoji.js";

const fmt = (date, year) => date.toLocaleDateString(undefined, year
  ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" });

// Window ends are exclusive; show the last day it is on.
const range = (window, now) => {
  const last = new Date(window.end.getFullYear(), window.end.getMonth(), window.end.getDate() - 1);
  const year = window.start.getFullYear() !== now.getFullYear();
  return `${fmt(window.start, year)} – ${fmt(last, year)}`;
};

const Section = ({ title, children, action, note }) => (
  <section class="section">
    <div class="section-head"><h2>{title}</h2>{action}</div>
    {note && <p class="muted small-text">{note}</p>}
    {children}
  </section>
);

const EventCard = ({ event, tile, dates, live, to }) => (
  <section class={`event${live ? " live" : ""}`} aria-label={event.name}>
    <div class="event-head">
      <span class="event-emoji" aria-hidden="true">{event.emoji}</span>
      <div>
        <h2>{dates === undefined || live ? event.greeting : event.name}</h2>
        {dates !== undefined && (
          <p class="muted small-text">{live && <strong class="tag accent">On now</strong>} {dates}</p>
        )}
      </div>
      <button type="button" class="shuffle-btn" title={`Play ${event.name} presets in a random order for an hour`}
        aria-label={`Send ${event.name} Shuffle to ${nameOf(to)}`} onClick={() => pressButton(to, event.shuffle)}>
        <Icon name="shuffle" size={16} />
      </button>
    </div>
    <div class="grid">{eventItems(event).map(tile)}</div>
  </section>
);

export const Home = () => {
  const to = target.value;
  const device = devices.value[to];
  const now = new Date();
  const active = activeSeasons(now);
  const items = useMemo(() => presetItems(device.presets), [device.presets]);
  const known = useMemo(() => allKnownItems(device.presets), [device.presets]);

  const edit = (item) => {
    draft.value = { pixels: item.pixels.map((p) => [...p]), emoji: item.emoji, label: "", description: "" };
    go("/create");
  };
  const rename = async (item) => {
    const next = await askPreset("Edit details", item.emoji, item.label, item.description);
    if (!next || (next.emoji === item.emoji && next.label === item.label && next.description === item.description)) return;
    renamePreset(to, item.key, formatPresetName(next.emoji, next.label), next.description);
  };
  const remove = async (item) => {
    if (await askConfirm(`Delete ${item.emoji} ${item.label}?`, `It will be removed from ${nameOf(to)}'s device.`))
      deletePreset(to, item.key);
  };
  const tile = (item) => (
    <Tile key={item.key} item={item} onEdit={edit} onRename={rename} onDelete={remove} />
  );

  const favItems = favourites.value.map((key) => known.find((i) => i.key === key)).filter((i) => i && !i.secret);
  const recentItems = recent.value
    .map((r) => known.find((i) => i.key === r.key)).filter(Boolean);

  return (
    <main>
      <h1 class="sr-only">Iris</h1>
      <DeviceStrip />

      {active.length > 0 && (
        <div class="events">
          {EVENTS.filter((event) => active.includes(event.id)).map((event) => (
            <EventCard key={event.id} event={event} tile={tile} to={to} />
          ))}
        </div>
      )}

      {favItems.length > 0 && <Section title="Favourites"><div class="grid">{favItems.map(tile)}</div></Section>}
      {recentItems.length > 0 && <Section title="Recently sent"><div class="grid">{recentItems.map(tile)}</div></Section>}

      <Section title={`Presets for ${nameOf(to)}`} action={
        <Menu label={`Controls for ${nameOf(to)}`} items={[
          { label: "Refresh", icon: "refresh", onClick: () => refresh(to) },
          { label: "Turn off", icon: "power", onClick: () => powerOff(to) },
          { label: "Random colours", icon: "shuffle", onClick: () => pressButton(to, "D") },
          { label: "Random preset", icon: "bookmark", onClick: () => pressButton(to, "B") },
          { label: "Favourite preset", icon: "heart", onClick: () => pressButton(to, "C") },
          to !== me.value && { label: `Mirror ${nameOf(me.value)}'s lights`, icon: "send", onClick: () => pressButton(me.value, "A") },
        ]} />
      }>
        {device.presets === undefined
          ? <p class="muted">Loading presets…</p>
          : <div class="grid">
            {items.map(tile)}
            {alwaysEffects().map(tile)}
            <a class="tile add" href="#/create" aria-label="New preset"><span class="tile-emoji">＋</span><span>New</span></a>
          </div>}
      </Section>

      {secret.value && (
        <Section title="🔓 Secret menu"
          action={<span class="row">
            <a class="btn small" href="#/diagnostics"><Icon name="wrench" size={16} /> Diagnostics</a>
            <button class="btn small" onClick={() => unlockSecret(false)}>Hide</button>
          </span>}>
          <div class="events">
            {EVENTS.map((event) => ({ event, window: nextWindow(event.season, now), live: active.includes(event.id) }))
              .sort((a, b) => (b.live - a.live) || ((a.window?.start ?? Infinity) - (b.window?.start ?? Infinity)))
              .map(({ event, window, live }) => {
              return (
                <EventCard key={event.id} event={event} tile={tile} live={live} to={to}
                  dates={window && range(window, now)} />
              );
            })}
          </div>
        </Section>
      )}

    </main>
  );
};
