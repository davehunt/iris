// Browser-only frames matching the eight-LED effects in iris.py.
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const mix = (a, b, amount) => a.map((value, i) => value + (b[i] - value) * amount);
const roundChannel = (value) => {
    // Python's round() resolves exact half-channel ties to the even integer.
    const lower = Math.floor(value);
    return value - lower === 0.5 ? lower + lower % 2 : Math.round(value);
};

class DiwaliPreview {
    constructor(random = Math.random) {
        this.duration = 60;
        this.lampColours = [
            [255, 110, 20], [255, 147, 41], [255, 183, 76], [255, 147, 41],
            [255, 147, 41], [255, 183, 76], [255, 147, 41], [255, 110, 20],
        ];
        this.rangoliColours = [[255, 0, 144], [0, 206, 190], [148, 0, 211], [255, 183, 76]];
        const sparkleColours = [[255, 0, 144], [0, 206, 190], [148, 0, 211], [0, 230, 90]];
        this.flicker = this.lampColours.map(() => [
            random() * 2 * Math.PI, random() * 2 * Math.PI,
            1.3 + random() * 0.8, 2.9 + random() * 1.4,
        ]);
        this.bursts = Array.from({ length: 3 }, (_, k) => [
            30.5 + k * 1.8, sparkleColours[Math.floor(random() * sparkleColours.length)],
        ]);
    }

    envelope(t, start, end) {
        return t >= start && t <= end ? clamp(Math.min(t - start, end - t)) : 0;
    }

    lamp(i, t) {
        const [p1, p2, w1, w2] = this.flicker[i];
        const wave = 0.3 * Math.sin(w1 * t + p1) + 0.2 * Math.sin(w2 * t + p2);
        const level = 0.5 + wave * clamp((this.duration - t) / 3);
        const [r, g, b] = this.lampColours[i];
        return [r, g * (0.85 + 0.15 * level), b, 0.08 + 0.12 * level];
    }

    rangoli(i, t) {
        const phase = Math.abs(i - 3.5) - 1.5 * (t - 16);
        const index = Math.floor(phase);
        const colours = this.rangoliColours;
        const modulo = (n) => ((n % colours.length) + colours.length) % colours.length;
        const colour = mix(colours[modulo(index)], colours[modulo(index + 1)],
            clamp((phase - index - 0.7) / 0.3));
        return [...colour, 0.15 + 0.03 * Math.sin(4 * t + i)];
    }

    sparkle(i, t) {
        let pixel = [255, 183, 76, 0.08];
        const distance = Math.abs(i - 3.5) - 0.5;
        this.bursts.forEach(([start, colour]) => {
            const age = t - start;
            if (age < 0 || age >= 1.2)
                return;
            const intensity = clamp(1 - Math.abs(distance - age * 5))
                * (1 - age / 1.2) * clamp(age / 0.15);
            pixel = mix(pixel, [...colour, 0.28], intensity);
        });
        return pixel;
    }

    frame(t) {
        return this.lampColours.map((_, i) => {
            const lit = clamp((t - i * 0.5) / 0.4);
            if (lit === 0)
                return [0, 0, 0, 0];
            let pixel = this.lamp(i, t);
            pixel[3] *= lit;
            pixel = mix(pixel, this.rangoli(i, t), this.envelope(t, 16, 24));
            pixel = mix(pixel, this.sparkle(i, t), this.envelope(t, 30, 36));
            return [...pixel.slice(0, 3).map(roundChannel),
                Math.round(clamp(pixel[3], 0, 0.3) * 1000) / 1000];
        });
    }
}

const marqueeFrame = (pattern, t) => {
    // The Valentine's marquee advances every 0.1s.
    const steps = Math.floor(t * 10) + 1;
    return Array.from({ length: 8 }, (_, i) => {
        const index = steps - 8 + i;
        return index < 0 ? [0, 0, 0, 0] : pattern[index % pattern.length];
    });
};

const rainbowFrame = (seconds) => Array.from({ length: 8 }, (_, i) => {
    const hue = ((Math.floor(seconds * 100) % 360) + i * 22.5) % 360 / 60;
    const x = 1 - Math.abs(hue % 2 - 1);
    const sectors = [[1, x, 0], [x, 1, 0], [0, 1, x], [0, x, 1], [x, 0, 1], [1, 0, x]];
    return [...sectors[Math.floor(hue)].map(c => Math.floor(c * 255)), 0.1];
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

const fireworksFrame = (t) => Array.from({ length: 8 }, (_, i) => {
    const period = 2.2;
    const cycle = Math.floor(t / period);
    const age = t - cycle * period;
    const centre = 1.5 + hash(cycle * 7 + 500) * 5;
    const colour = NEW_YEAR_COLOURS[Math.floor(hash(cycle * 11 + 600) * 5)];
    const distance = Math.abs(i - centre);
    const ring = Math.exp(-((distance - age * 4) ** 2) / 0.5) * clamp(1 - age / 1.6);
    const core = Math.exp(-age * age / 0.01) * Math.exp(-distance * distance / 1.5);
    const pixel = mix([10, 15, 40, 0.03], [...colour, 0.28], clamp(ring));
    return christmasPixel(mix(pixel, [255, 255, 255, 0.3], core), christmasFade(t));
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

const SPECIAL_PRESETS = [
    { id: "rainbow", emoji: "🌈", name: "Rainbow", duration: 30,
        create: (epoch = 0) => (t) => rainbowFrame(epoch + t) },
    { id: "valentines", emoji: "💝", name: "Valentine's", duration: 10,
        create: () => (t) => marqueeFrame(
            [0.1, 0.1, 0.5, 0.5, 0.9, 0.9, 0.5, 0.5].map(b => [247, 0, 162, b]), t) },
    { id: "candy_cane", emoji: "🍭", name: "Candy cane", duration: 60,
        create: () => candyCaneFrame },
    { id: "xmas_tree", emoji: "🎄", name: "Tree", duration: 60,
        create: () => treeFrame },
    { id: "snowfall", emoji: "❄️", name: "Snowfall", duration: 60,
        create: () => snowfallFrame },
    { id: "fairy_lights", emoji: "✨", name: "Fairy lights", duration: 60,
        create: () => fairyLightsFrame },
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
    { id: "diwali", emoji: "🪔", name: "Diwali", duration: 60, staysLit: true,
        create: () => {
            const celebration = new DiwaliPreview();
            return (t) => celebration.frame(t);
        } },
    { id: "firefox", emoji: "🦊", name: "Firefox", duration: 30,
        create: () => firefoxFrame },
    { id: "thanksgiving", emoji: "🍂", name: "Thanksgiving", duration: 30, staysLit: true,
        create: () => thanksgivingFrame },
];
