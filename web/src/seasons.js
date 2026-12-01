// Calendar-bound presets. Windows may overlap; several can be active at once.
const day = (year, month, date) => new Date(year, month, date);

// Lakshmi Puja dates (Diwali's main night); the festival runs from 2 days before to 3 days after.
const LAKSHMI_PUJA = {
  2025: [9, 21], 2026: [10, 8], 2027: [9, 29], 2028: [9, 17], 2029: [10, 5], 2030: [9, 26],
};

const thanksgiving = (year) => {
  const first = day(year, 10, 1).getDay();
  return day(year, 10, 1 + ((4 - first + 7) % 7) + 21);
};

// Each rule returns [start, end) ranges (end exclusive) in the browser's local time.
export const SEASONS = [
  { id: "valentines", windows: (y) => [[day(y, 1, 7), day(y, 1, 15)]] },
  { id: "xmas", windows: (y) => [[day(y, 11, 1), day(y, 11, 27)]] },
  {
    // 28 December to 2 January, so the window spans the year boundary.
    id: "newyear",
    windows: (y) => [[day(y - 1, 11, 28), day(y, 0, 3)], [day(y, 11, 28), day(y + 1, 0, 3)]],
  },
  {
    id: "diwali",
    windows: (y) => (LAKSHMI_PUJA[y]
      ? [[day(y, LAKSHMI_PUJA[y][0], LAKSHMI_PUJA[y][1] - 2),
        day(y, LAKSHMI_PUJA[y][0], LAKSHMI_PUJA[y][1] + 4)]]
      : []),
  },
  {
    id: "thanksgiving",
    // Thanksgiving through the following Monday.
    windows: (y) => [[thanksgiving(y), day(y, 10, thanksgiving(y).getDate() + 5)]],
  },
];

const allWindows = (season, year) => season.windows(year).map(([start, end]) => ({ start, end }));

export const isActive = (season, date = new Date()) =>
  allWindows(season, date.getFullYear()).some(({ start, end }) => date >= start && date < end);

export const activeSeasons = (date = new Date()) =>
  SEASONS.filter((season) => isActive(season, date)).map((season) => season.id);

// Next start date (or the current window's start if active), looking a few years ahead.
export const nextWindow = (season, date = new Date()) => {
  for (let year = date.getFullYear(); year <= date.getFullYear() + 4; year++) {
    const found = allWindows(season, year).find(({ end }) => end > date);
    if (found) return found;
  }
  return undefined;
};
