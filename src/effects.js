// Browser-only frames matching the eight-LED effects in iris.py.
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const mix = (a, b, amount) => a.map((value, i) => value + (b[i] - value) * amount);
const roundChannel = (value) => {
    // Python's round() resolves exact half-channel ties to the even integer.
    const lower = Math.floor(value);
    return value - lower === 0.5 ? lower + lower % 2 : Math.round(value);
};

const marqueeFrame = (pattern, t) => {
    // The Valentine's marquee advances every 0.1s.
    const steps = Math.floor(t * 10) + 1;
    return Array.from({ length: 8 }, (_, i) => {
        const index = steps - 8 + i;
        return index < 0 ? [0, 0, 0, 0] : pattern[index % pattern.length];
    });
};

const rainbowFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const hue = mod(t * 40 + i * 45, 360) / 60;
    const x = 1 - Math.abs(hue % 2 - 1);
    const sectors = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]];
    return christmasPixel(
        [...sectors[Math.floor(hue)].map(c => c * 255), 0.15 + 0.04 * Math.sin(t * 1.5 - i * 0.4)],
        christmasFade(t, 30));
});

const firefoxFrame = (t) => {
    const fade = clamp(Math.min(t, 30 - t) / 1.5);
    const head = t * 8 / 6;
    return Array.from({ length: 8 }, (_, i) => {
        const globe = (1 + Math.sin(2 * Math.PI * i / 8 - t * 0.4)) / 2;
        let pixel = mix([18, 35, 160, 0.06], [85, 24, 185, 0.08], globe);
        // Circular lobes wrap the tail smoothly from LED 7 back to LED 0.
        for (const [offset, width, strength, colour] of [
            [2.5, 1.6, 0.65, [240, 48, 12, 0.18]],
            [1.25, 0.95, 0.85, [255, 106, 16, 0.24]],
            [0, 0.65, 1, [255, 192, 52, 0.28]],
        ]) {
            const angle = 2 * Math.PI * (i - head + offset) / 8;
            const lobe = Math.exp((Math.cos(angle) - 1) / (width * 2 * Math.PI / 8) ** 2);
            pixel = mix(pixel, colour, lobe * strength);
        }
        return [...pixel.slice(0, 3).map(roundChannel),
            Math.round(clamp(pixel[3] * fade, 0, 0.3) * 1000) / 1000];
    });
};

const thanksgivingFrame = (t) => {
    const colours = [
        [190, 38, 12, 0.16], [240, 85, 12, 0.19],
        [255, 170, 35, 0.22], [165, 72, 12, 0.15],
    ];
    const fade = clamp(t / 2);
    const movement = clamp((30 - t) / 3);
    const modulo = n => ((n % colours.length) + colours.length) % colours.length;
    return Array.from({ length: 8 }, (_, i) => {
        const phase = i / 2 - t * 0.35;
        const index = Math.floor(phase);
        const colour = mix(colours[modulo(index)], colours[modulo(index + 1)], phase - index);
        const pixel = mix(colours[i % colours.length], colour, movement);
        return [...pixel.slice(0, 3).map(roundChannel), Math.round(pixel[3] * fade * 1000) / 1000];
    });
};

// Christmas effects. Randomness comes from an integer hash (not Math.random or sin) so the
// browser and device produce identical frames. Keep these in step with iris.py.
const smooth = (x) => x * x * (3 - 2 * x);
const hash = (n) => {
    let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
    x ^= x >>> 13;
    x = Math.imul(x, 0xc2b2ae35);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
};
// Matches Python's % for a positive divisor, so floats stay bit-identical.
const mod = (a, n) => {
    const r = a % n;
    return r < 0 ? r + n : r;
};
const christmasPixel = (pixel, fade = 1) => [
    ...pixel.slice(0, 3).map(roundChannel),
    Math.round(clamp(pixel[3] * fade, 0, 0.3) * 1000) / 1000,
];
const christmasFade = (t, duration = 60) => clamp(Math.min(t, duration - t) / 1.5);

const candyCaneFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    // Two red and two white LEDs per stripe cycle, drifting one LED every 1.2s.
    const phase = mod(i - t / 1.2, 4);
    const white = smooth(clamp(Math.abs(phase - 2) - 0.5));
    return christmasPixel(mix([255, 0, 0, 0.2], [255, 255, 255, 0.2], white), christmasFade(t));
});

const BAUBLES = [[255, 20, 20], [255, 60, 150], [40, 90, 255], [150, 50, 255]];
const treeFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const base = [0, 150, 25, 0.08];
    let pixel = base;
    if (i === 7) {
        pixel = [255, 190, 40, 0.22 + 0.04 * Math.sin(t * 1.5)];
    } else if (i !== 6) {
        // LED 6 stays plain green so the gold star stands apart from the baubles.
        const period = 3 + hash(i) * 3;
        const cycle = Math.floor(t / period);
        const on = Math.sin(Math.PI * clamp((t / period - cycle - 0.15) / 0.7)) ** 2;
        if (hash(i * 31 + cycle + 100) > 0.35) {
            const colour = BAUBLES[Math.floor(hash(i * 17 + cycle + 200) * BAUBLES.length)];
            pixel = mix(base, [...colour, 0.25], on);
        }
    }
    return christmasPixel(pixel, christmasFade(t));
});

const FLAKES = Array.from({ length: 7 }, (_, k) => [
    hash(k) * 8, 0.5 + hash(k + 9) * 0.9, 0.15 + hash(k + 4) * 0.15,
]);
const snowfallFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    let pixel = [30, 70, 180, 0.04];
    for (const [start, speed, brightness] of FLAKES) {
        let distance = Math.abs(i - (start + speed * t) % 8);
        distance = Math.min(distance, 8 - distance);
        pixel = mix(pixel, [235, 245, 255, brightness], Math.exp(-distance * distance / 0.3));
    }
    return christmasPixel(pixel, christmasFade(t));
});

const fairyLightsFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const breath = (1 + Math.sin(t * 0.9 + i * 2.1 + hash(i) * 3)) / 2;
    return christmasPixel(
        mix([255, 120, 20, 0.05], [255, 200, 90, 0.25], smooth(breath)), christmasFade(t));
});

const wreathFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    // A red and green wave rolling along the LEDs.
    const wave = smooth((1 + Math.sin(t * 0.8 - i * 0.9)) / 2);
    return christmasPixel(mix([0, 200, 30, 0.2], [255, 0, 0, 0.22], wave), christmasFade(t));
});

// Advent: one more of the eight candles per 3 days (Dec 1-3 is one, Dec 22-24 all eight).
// On Christmas morning (Dec 25, and outside the season) all eight burn gold with sparkles.
const adventDay = (date = new Date()) =>
    date.getMonth() === 11 && date.getDate() <= 26 ? date.getDate() : 25;

const adventFrame = (day, t) => {
    const fade = clamp(t / 1.5);
    const lit = Math.ceil(day / 3);
    const dawn = smooth(clamp(t / 6));
    return Array.from({ length: 8 }, (_, i) => {
        if (day < 25) {
            if (i >= lit) return christmasPixel([90, 40, 120, 0.05], fade);
            const flicker = 0.85 + 0.15 * Math.sin(t * 7 + i * 3) * Math.sin(t * 3.1 + i);
            return christmasPixel([255, 140 + 40 * flicker, 30, 0.25 * flicker], fade);
        }
        const swell = (1 + Math.sin(t * 0.5 - i * 0.6)) / 2;
        let pixel = mix([255, 110, 15, 0.04], [255, 185, 60, 0.2], smooth(swell) * 0.6 + 0.2);
        pixel = mix([255, 110, 15, 0.03], pixel, dawn);
        const period = 1.6 + hash(i + 50) * 1.6;
        const cycle = Math.floor(t / period);
        if (hash(i * 13 + cycle + 300) > 0.4) {
            const flash = Math.exp(-((t / period - cycle - 0.2) ** 2) / 0.01) * dawn;
            pixel = mix(pixel, [255, 250, 235, 0.3], flash);
        }
        return christmasPixel(pixel, fade);
    });
};

// New Year effects. Same hash-based randomness as above; keep these in step with iris.py.
const NEW_YEAR_COLOURS = [
    [255, 40, 60], [255, 170, 30], [60, 220, 120],
    [40, 150, 255], [190, 70, 255], [255, 255, 255],
];

// Fireworks share one burst engine with Diwali's bursts: a ring of colour spreading from a
// launch point (random unless fixed), over a base, with a bright flash at the core.
const burstFrame = ({ colours, base, flash, centre }) => (t) => Array.from({ length: 8 }, (_, i) => {
    const period = 2.2;
    const cycle = Math.floor(t / period);
    const age = t - cycle * period;
    const launch = centre === undefined ? 1.5 + hash(cycle * 7 + 500) * 5 : centre;
    const colour = colours[Math.floor(hash(cycle * 11 + 600) * colours.length)];
    const distance = Math.abs(i - launch);
    const ring = Math.exp(-((distance - age * 4) ** 2) / 0.5) * clamp(1 - age / 1.6);
    const core = Math.exp(-age * age / 0.01) * Math.exp(-distance * distance / 1.5);
    const pixel = mix(base, [...colour, 0.28], clamp(ring));
    return christmasPixel(mix(pixel, flash, core), christmasFade(t));
});

const fireworksFrame = burstFrame({
    colours: NEW_YEAR_COLOURS.slice(0, 5), base: [10, 15, 40, 0.03], flash: [255, 255, 255, 0.3],
});

// Ten seconds of LEDs going out one by one, then a golden midnight flash.
const COUNTDOWN_DURATION = 20;
const countdownFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    let pixel;
    if (t < 10) {
        const level = clamp(((8 - i) * 1.25 - t) / 0.3);
        pixel = mix([20, 25, 60, 0.03], [190, 215, 255, 0.22], level);
    } else {
        const age = t - 10;
        let glow = [255, 175, 40, 0.06 + 0.2 * clamp(1 - age / 8)];
        const period = 0.9 + hash(i + 700) * 0.8;
        const cycle = Math.floor(age / period);
        if (hash(i * 13 + cycle + 800) > 0.5) {
            const spark = Math.exp(-((age / period - cycle - 0.2) ** 2) / 0.01);
            glow = mix(glow, [255, 255, 255, 0.3], spark);
        }
        pixel = mix(glow, [255, 255, 255, 0.3], Math.exp(-age * age / 0.4));
    }
    return christmasPixel(pixel, christmasFade(t, COUNTDOWN_DURATION));
});

const BUBBLES = Array.from({ length: 6 }, (_, k) => [
    hash(k + 900) * 8, 0.8 + hash(k + 910) * 1.2, 0.12 + hash(k + 920) * 0.15,
]);
const champagneFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const swell = (1 + Math.sin(t * 0.7 + i * 0.5)) / 2;
    let pixel = mix([200, 110, 15, 0.04], [255, 170, 40, 0.1], swell);
    BUBBLES.forEach(([start, speed, brightness], k) => {
        let distance = Math.abs(i - (start + speed * t) % 8);
        distance = Math.min(distance, 8 - distance);
        const shimmer = 0.7 + 0.3 * Math.sin(t * 5 + k);
        pixel = mix(pixel, [255, 240, 200, brightness * shimmer], Math.exp(-distance * distance / 0.15));
    });
    return christmasPixel(pixel, christmasFade(t));
});

const confettiFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const period = 0.4 + hash(i + 1300) * 0.5;
    const cycle = Math.floor(t / period);
    const phase = t / period - cycle;
    const colour = NEW_YEAR_COLOURS[Math.floor(hash(i * 29 + cycle + 1400) * 6)];
    const on = clamp(phase / 0.1) * (1 - phase);
    return christmasPixel(mix([10, 10, 20, 0.03], [...colour, 0.25], on), christmasFade(t));
});

// Diwali effects and medleys. Keep these in step with iris.py.
const DIYA_COLOURS = [
    [255, 110, 20], [255, 147, 41], [255, 183, 76], [255, 147, 41],
    [255, 147, 41], [255, 183, 76], [255, 147, 41], [255, 110, 20],
];
const diyaLights = (duration = 60) => {
    const frame = (t) => Array.from({ length: 8 }, (_, i) => {
        const lit = clamp((t - i * 0.5) / 0.4);
        if (lit === 0) return [0, 0, 0, 0];
        const p1 = hash(i * 4 + 1000) * 2 * Math.PI;
        const p2 = hash(i * 4 + 1001) * 2 * Math.PI;
        const w1 = 1.3 + hash(i * 4 + 1002) * 0.8;
        const w2 = 2.9 + hash(i * 4 + 1003) * 1.4;
        const amplitude = clamp((duration - t) / 3);
        const wave = 0.3 * Math.sin(w1 * t + p1) + 0.2 * Math.sin(w2 * t + p2);
        const level = 0.5 + wave * amplitude;
        const [r, g, b] = DIYA_COLOURS[i];
        return christmasPixel([r, g * (0.85 + 0.15 * level), b, (0.08 + 0.12 * level) * lit]);
    });
    return { offset: 0, frame, resting: () => frame(duration) };
};

const RANGOLI_COLOURS = [[255, 0, 144], [0, 206, 190], [148, 0, 211], [255, 183, 76]];
const rangoliFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const phase = Math.abs(i - 3.5) - 1.5 * t;
    const index = Math.floor(phase);
    const frac = clamp((phase - index - 0.7) / 0.3);
    const pixel = mix([...RANGOLI_COLOURS[mod(index, 4)], 0],
        [...RANGOLI_COLOURS[mod(index + 1, 4)], 0], frac);
    pixel[3] = 0.15 + 0.03 * Math.sin(4 * t + i);
    return christmasPixel(pixel, christmasFade(t));
});

const burstsFrame = burstFrame({
    colours: [[255, 0, 144], [0, 206, 190], [148, 0, 211], [0, 230, 90], [255, 183, 76]],
    base: [30, 10, 60, 0.04], flash: [255, 183, 76, 0.3], centre: 3.5,
});

// Valentine's effects. Keep these in step with iris.py.
const chaseFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const behind = mod(t * 8 / 3 - i, 8);
    const glow = Math.exp(-behind / 1.6);
    const drift = (1 + Math.sin(t * 0.3)) / 2;
    const colour = mix([247, 0, 162, 0.28], [235, 0, 40, 0.28], drift);
    return christmasPixel(mix([60, 0, 30, 0.03], colour, glow), christmasFade(t));
});

const heartbeatFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const tau = mod(t, 1.4) - Math.abs(i - 3.5) * 0.05;
    let pulse = Math.exp(-((tau - 0.1) ** 2) / 0.006);
    pulse += 0.65 * Math.exp(-((tau - 0.4) ** 2) / 0.01);
    return christmasPixel(mix([70, 0, 10, 0.04], [255, 10, 50, 0.3], clamp(pulse)), christmasFade(t));
});

const candlelightFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const p1 = hash(i * 4 + 1500) * 2 * Math.PI;
    const p2 = hash(i * 4 + 1501) * 2 * Math.PI;
    const w1 = 1.5 + hash(i * 4 + 1502);
    const w2 = 3.1 + hash(i * 4 + 1503) * 1.5;
    const level = 0.5 + 0.3 * Math.sin(w1 * t + p1) + 0.2 * Math.sin(w2 * t + p2);
    return christmasPixel([255, 40 + 50 * level, 50 + 20 * level, 0.06 + 0.16 * level], christmasFade(t));
});

const sweetheartsFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const apart = (1 + Math.cos(2 * Math.PI * t / 14)) / 2;
    const pink = 3.5 - 3 * apart;
    const red = 3.5 + 3 * apart;
    let pixel = [40, 0, 25, 0.03];
    pixel = mix(pixel, [255, 60, 160, 0.25], Math.exp(-((i - pink) ** 2) / 0.5));
    pixel = mix(pixel, [255, 0, 40, 0.25], Math.exp(-((i - red) ** 2) / 0.5));
    const merge = clamp(1 - apart * 4) * Math.exp(-((i - 3.5) ** 2) / 3);
    return christmasPixel(mix(pixel, [255, 120, 170, 0.3], merge), christmasFade(t));
});

// Thanksgiving effects. Keep these in step with iris.py.
const LEAF_COLOURS = [[190, 38, 12], [240, 85, 12], [255, 170, 35], [165, 72, 12]];
const LEAVES = Array.from({ length: 6 }, (_, k) => [
    hash(k + 2200) * 8, 0.4 + hash(k + 2210) * 0.6,
    Math.floor(hash(k + 2220) * 4), 0.15 + hash(k + 2230) * 0.1,
]);
const leavesFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    let pixel = [60, 25, 5, 0.04];
    for (const [start, speed, colour, brightness] of LEAVES) {
        let distance = Math.abs(i - (start + speed * t) % 8);
        distance = Math.min(distance, 8 - distance);
        pixel = mix(pixel, [...LEAF_COLOURS[colour], brightness], Math.exp(-distance * distance / 0.4));
    }
    return christmasPixel(pixel, christmasFade(t));
});

const FEATHERS = [[190, 38, 12], [240, 85, 12], [255, 170, 35], [150, 70, 15]];
const turkeyFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const spread = (1 + Math.sin(2 * Math.PI * t / 9)) / 2;
    const d = Math.abs(i - 3.5) / 3.5;
    const on = clamp((0.25 + 0.75 * spread - d) / 0.2);
    const colour = FEATHERS[Math.min(3, Math.floor(d * 4))];
    return christmasPixel(mix([40, 15, 5, 0.03], [...colour, 0.22], on), christmasFade(t));
});

const blackFridayFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const phase = mod(t, 3);
    const pos = phase / 1.2 * 10 - 1;
    const sweep = phase < 1.2 ? Math.exp(-((i - pos) ** 2) / 0.8) : 0;
    const flash = Math.exp(-((phase - 2.2) ** 2) / 0.05);
    const pixel = mix([200, 0, 20, 0.1], [255, 255, 255, 0.28], sweep);
    return christmasPixel(mix(pixel, [255, 40, 40, 0.3], flash), christmasFade(t));
});

const gratitudeFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const lit = smooth(clamp((t - 1 - i * 5) / 2));
    const breath = (1 + Math.sin(t * 0.8 + i * 0.9)) / 2;
    return christmasPixel(mix([0, 0, 0, 0], [255, 170, 60, 0.12 + 0.06 * breath], lit), christmasFade(t));
});

const WORDLE_WORDS = (
    "able acid aged also area army away baby back ball band bank base bath bear beat " +
    "bell belt bird blue boat body bone book born both bowl calm came camp card care " +
    "cast cave city clay club coal coat cold cook cool corn cost crew dark data date " +
    "dawn dear deep desk dirt dish door down draw drop duck dust each earn east easy " +
    "edge face fact fair fall farm fast fear feel fill film find fire fish five flag " +
    "flat flow food foot form four free from fuel full game gift girl glad goal gold " +
    "good grow hair half hall hand hard harm hate heat help herb hill hold home hope " +
    "hour huge idea iron join jump keep kind king lake lamp land last late lead leaf " +
    "left life lift lime line list live lock long look loud love luck made mail main " +
    "make many mark meal mean milk mind mint moon more most move much name near neck " +
    "news nice nine none nose note once only open pack page pain pair park part past " +
    "path pick pink plan play pond pool poor port rain rate read real rest rice rich " +
    "ride ring rise road rock roof room root rose sale salt sand seed seem sell ship " +
    "shop show sick side sing size skin slow snow soft soil some song soon sort soul " +
    "star stay step stop such sure swim take talk tall team tell tent test than that " +
    "them then they thin this time tiny told tone tool town tree trip true tune turn " +
    "twin unit upon used very view wait wake walk wall want warm wash wave weak wear " +
    "week well west what when whom wide wife wild will wind wine wing wise wish with " +
    "wood word work yard year your zero zone").split(" ");
const WORDLE_COLOURS = [
    [0, 0, 0, 0], [0, 0, 0, 0], [255, 204, 0, 0.2], [0, 143, 0, 0.2]];
const WORDLE_SOLVED = [255, 255, 200, 0.3];
const wordleFeedback = (guess, answer) => {
    const row = [0, 1, 2, 3].map((p) => (guess[p] === answer[p] ? 2 : 0));
    const spare = {};
    for (let p = 0; p < 4; p++) if (row[p] !== 2) spare[answer[p]] = (spare[answer[p]] || 0) + 1;
    for (let p = 0; p < 4; p++) {
        if (row[p] === 0 && spare[guess[p]] > 0) {
            row[p] = 1;
            spare[guess[p]]--;
        }
    }
    return row;
};
// A real four-letter hard-mode game; keep in step with Wordle.play in iris.py.
let wordleCache = { cycle: null, rows: null };
const wordleGame = (cycle) => {
    if (wordleCache.cycle === cycle) return wordleCache.rows;
    const roll = (n) => hash(cycle * 1000 + n);
    const secret = WORDLE_WORDS[Math.floor(roll(0) * WORDLE_WORDS.length)];
    const guesses = [], rows = [];
    for (;;) {
        const fits = WORDLE_WORDS.filter((w) => w !== secret && guesses.every(
            (g, k) => wordleFeedback(g, w).join() === rows[k].join()));
        const guess = guesses.length === 5 || !fits.length
            ? secret : fits[Math.floor(roll(100 + guesses.length) * fits.length)];
        guesses.push(guess);
        rows.push(wordleFeedback(guess, secret));
        if (guess === secret) break;
    }
    wordleCache = { cycle, rows };
    return rows;
};
const wordleFrame = (t) => {
    const cycle = Math.floor(t / 17);
    const local = t - cycle * 17;
    const rows = wordleGame(cycle);
    const r = Math.min(Math.floor(local / 2.2), rows.length - 1);
    const celebrate = local - ((rows.length - 1) * 2.2 + 1.6);
    return Array.from({ length: 8 }, (_, i) => {
        const slot = Math.floor(i / 2);
        const before = r ? rows[r - 1][slot] + 1 : 0;
        const after = rows[r][slot] + 1;
        const flip = clamp((local - r * 2.2 - slot * 0.3) / 0.5);
        let pixel;
        if (before === after) pixel = WORDLE_COLOURS[after];
        else if (flip < 0.5) pixel = mix(WORDLE_COLOURS[before], WORDLE_COLOURS[0], smooth(flip * 2));
        else pixel = mix(WORDLE_COLOURS[0], WORDLE_COLOURS[after], smooth(flip * 2 - 1));
        if (celebrate > 0) {
            const glint = Math.exp(-((i - mod(celebrate * 8, 12) + 2) ** 2) / 1.2);
            const burst = 0.5 * Math.exp(-celebrate * 4);
            pixel = mix(pixel, WORDLE_SOLVED, Math.max(glint * 0.8, burst));
        }
        return christmasPixel(
            mix(pixel, WORDLE_COLOURS[0], smooth(clamp((local - 16) / 1))), christmasFade(t));
    });
};

const spellingBeeFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const wave = (1 + Math.sin(t * 1.8 - i * 0.8)) / 2;
    const centre = i === 3 || i === 4 ? 0.08 : 0;
    const on = smooth(clamp((wave - 0.4) / 0.4));
    const pixel = mix([0, 0, 0, 0], [255, 204, 0, 0.2 + centre], on);
    const sweep = Math.exp(-((i - (mod(t, 10) * 4 - 2)) ** 2) / 0.8);
    return christmasPixel(mix(pixel, [255, 250, 200, 0.3], sweep), christmasFade(t));
});

const CONNECTIONS_NEUTRAL = [0, 0, 0, 0];
const CONNECTIONS_COLOURS = [[255, 204, 0], [0, 143, 0], [10, 37, 255], [121, 57, 155]];
const connectionsFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const cycle = Math.floor(t / 14);
    const local = t - cycle * 14;
    const group = Math.floor(i / 2);
    const order = [0, 1, 2, 3].sort(
        (a, b) => hash(cycle * 4 + a + 400) - hash(cycle * 4 + b + 400));
    let reveal = 1.5;
    for (let k = 0; k < order.indexOf(group); k++) reveal += 1.5 + hash(cycle * 4 + k + 450) * 1.5;
    const on = smooth(clamp((local - reveal) / 0.6));
    let pixel = mix(CONNECTIONS_NEUTRAL, [...CONNECTIONS_COLOURS[group], 0.2], on);
    pixel = mix(pixel, [255, 255, 255, 0.3], 0.5 * Math.exp(-((local - reveal - 0.2) ** 2) / 0.08));
    return christmasPixel(
        mix(pixel, CONNECTIONS_NEUTRAL, smooth(clamp((local - 12.5) / 1.5))), christmasFade(t));
});

const miniFrame = (t) => {
    const cycle = Math.floor(t / 18);
    const local = t - cycle * 18;
    const black = [0, 0, 0, 0];
    const blacks = [...Array(8).keys()]
        .sort((a, b) => hash(cycle * 8 + a + 900) - hash(cycle * 8 + b + 900)).slice(0, 2);
    const whites = [...Array(8).keys()].filter((n) => !blacks.includes(n));
    return Array.from({ length: 8 }, (_, i) => {
        if (blacks.includes(i)) return christmasPixel(black, 1);
        const k = whites.indexOf(i);
        const typed = 1 + (k + 1) * 1.3;
        let pixel = mix([70, 70, 80, 0.05], [235, 235, 240, 0.18], smooth(clamp((local - typed) / 0.3)));
        const cursor = smooth(clamp((local - 1 - k * 1.3) / 0.2));
        pixel = mix(pixel, [10, 37, 255, 0.25], cursor * (1 - smooth(clamp((local - typed) / 0.2))));
        const done = 1 + whites.length * 1.3;
        const gold = Math.exp(-((local - done - i * 0.15 - 0.4) ** 2) / 0.15);
        pixel = mix(pixel, [255, 200, 50, 0.3], gold);
        pixel = mix(black, pixel, smooth(clamp(local / 0.8)));
        return christmasPixel(
            mix(pixel, black, smooth(clamp((local - 16.5) / 1.5))), christmasFade(t));
    });
};

// A plain effect as a shuffle segment, run from `offset` so it starts past its own fade-in.
const segment = (frame, offset = 5) => ({ offset, frame });

// Plays an event's effects in a random order for an hour, crossfading between each.
// `opening` and `finale` pin the first and last segment; a finale leaves the lights on.
const shuffle = (effects, seed = Math.floor(Math.random() * (1 << 20)), opening, finale) => {
    const duration = 3600, length = 45, blend = 3;
    const sequence = [opening || effects[Math.floor(hash(seed) * effects.length)]];
    for (let k = 1; k < Math.floor(duration / length); k++) {
        const options = effects.filter((e) => e !== sequence[sequence.length - 1]);
        sequence.push(options[Math.floor(hash(seed + k) * options.length)]);
    }
    if (finale) sequence[sequence.length - 1] = finale;
    const start = (k) => Math.max(0, k * length - blend);
    const segmentFrame = (k, t) => sequence[k].frame(t - start(k) + sequence[k].offset);
    return (t) => {
        const last = sequence.length - 1;
        const k = Math.min(Math.floor(t / length), last);
        let pixels = segmentFrame(k, t);
        const blendStart = (k + 1) * length - blend;
        if (k < last && t >= blendStart) {
            const amount = smooth(clamp((t - blendStart) / blend));
            const next = segmentFrame(k + 1, t);
            pixels = pixels.map((p, i) => mix(p, next[i], amount));
        }
        const fade = Math.min(clamp(t / 1.5), finale ? 1 : clamp((duration - t) / 1.5));
        return pixels.map((p) => christmasPixel(p, fade));
    };
};

const diwaliShuffle = (seed) => shuffle(
    [segment(rangoliFrame), segment(burstsFrame)], seed, diyaLights(45), diyaLights(45));
const christmasShuffle = (seed) => shuffle([
    segment(candyCaneFrame), segment(treeFrame),
    segment(snowfallFrame), segment(fairyLightsFrame), segment(wreathFrame)], seed);
const newYearShuffle = (seed) => shuffle([
    segment(fireworksFrame), segment(champagneFrame), segment(confettiFrame)], seed);
const valentinesShuffle = (seed) => shuffle([
    segment(chaseFrame), segment(heartbeatFrame),
    segment(candlelightFrame), segment(sweetheartsFrame)], seed);
const thanksgivingShuffle = (seed) => shuffle([
    segment(leavesFrame), segment(turkeyFrame),
    segment(blackFridayFrame), segment(gratitudeFrame, 0)], seed);

const SPECIAL_PRESETS = [
    { id: "rainbow", emoji: "🌈", name: "Rainbow", duration: 30,
        create: () => rainbowFrame },
    { id: "valentines", emoji: "💝", name: "Chase", duration: 60,
        create: () => chaseFrame },
    { id: "heartbeat", emoji: "❤️", name: "Heartbeat", duration: 60,
        create: () => heartbeatFrame },
    { id: "candlelight", emoji: "🕯️", name: "Candlelight", duration: 60,
        create: () => candlelightFrame },
    { id: "sweethearts", emoji: "💑", name: "Sweethearts", duration: 60,
        create: () => sweetheartsFrame },
    { id: "valentines_shuffle", emoji: "🔀", name: "Valentine's shuffle", duration: 3600,
        create: () => valentinesShuffle() },
    { id: "candy_cane", emoji: "🍭", name: "Candy cane", duration: 60,
        create: () => candyCaneFrame },
    { id: "xmas_tree", emoji: "🎄", name: "Tree", duration: 60,
        create: () => treeFrame },
    { id: "snowfall", emoji: "❄️", name: "Snowfall", duration: 60,
        create: () => snowfallFrame },
    { id: "fairy_lights", emoji: "✨", name: "Fairy lights", duration: 60,
        create: () => fairyLightsFrame },
    { id: "wreath", emoji: "🎁", name: "Wreath", duration: 60,
        create: () => wreathFrame },
    { id: "advent", emoji: "🕯️", name: "Advent", duration: 60, staysLit: true,
        create: () => {
            const day = adventDay(new Date());
            return (t) => adventFrame(day, t);
        } },
    { id: "fireworks", emoji: "🎆", name: "Fireworks", duration: 60,
        create: () => fireworksFrame },
    { id: "countdown", emoji: "🕛", name: "Countdown", duration: COUNTDOWN_DURATION,
        create: () => countdownFrame },
    { id: "champagne", emoji: "🥂", name: "Champagne", duration: 60,
        create: () => champagneFrame },
    { id: "confetti", emoji: "🎊", name: "Confetti", duration: 60,
        create: () => confettiFrame },
    { id: "diya_lights", emoji: "🪔", name: "Diya lights", duration: 60, staysLit: true,
        create: () => diyaLights().frame },
    { id: "rangoli", emoji: "🌸", name: "Rangoli", duration: 60,
        create: () => rangoliFrame },
    { id: "bursts", emoji: "🎇", name: "Bursts", duration: 60,
        create: () => burstsFrame },
    { id: "diwali_shuffle", emoji: "🔀", name: "Diwali shuffle", duration: 3600, staysLit: true,
        create: () => diwaliShuffle() },
    { id: "xmas_shuffle", emoji: "🔀", name: "Christmas shuffle", duration: 3600,
        create: () => christmasShuffle() },
    { id: "newyear_shuffle", emoji: "🔀", name: "New Year shuffle", duration: 3600,
        create: () => newYearShuffle() },
    { id: "leaves", emoji: "🍁", name: "Falling leaves", duration: 60,
        create: () => leavesFrame },
    { id: "turkey", emoji: "🦃", name: "Turkey", duration: 60,
        create: () => turkeyFrame },
    { id: "black_friday", emoji: "🛍️", name: "Black Friday", duration: 60,
        create: () => blackFridayFrame },
    { id: "gratitude", emoji: "🙏", name: "Gratitude", duration: 60, staysLit: true,
        create: () => gratitudeFrame },
    { id: "thanksgiving_shuffle", emoji: "🔀", name: "Thanksgiving shuffle", duration: 3600,
        create: () => thanksgivingShuffle() },
    { id: "wordle", emoji: "🟩", name: "Wordle", duration: 60,
        create: () => wordleFrame },
    { id: "spelling_bee", emoji: "🐝", name: "Spelling Bee", duration: 60,
        create: () => spellingBeeFrame },
    { id: "connections", emoji: "🟦", name: "Connections", duration: 60,
        create: () => connectionsFrame },
    { id: "mini", emoji: "🧩", name: "Mini", duration: 60,
        create: () => miniFrame },
    { id: "firefox", emoji: "🦊", name: "Firefox", duration: 30,
        create: () => firefoxFrame },
    { id: "thanksgiving", emoji: "🍂", name: "Thanksgiving", duration: 30, staysLit: true,
        create: () => thanksgivingFrame },
];
