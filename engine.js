// All maths and rules. No DOM, no storage, no clock: every function takes `now` (UTC ms).

export const MIN = 60000;
export const HOUR = 60 * MIN;
const ELIMINATION = 0.010 / 60; // BAC % per minute

export const DRINKS = {
  beer:   { name: 'Beer',         ml: 500, abv: 0.05, dur: 20, half: 15, factor: 1.0 },
  wine:   { name: 'Wine',         ml: 150, abv: 0.12, dur: 20, half: 11, factor: 1.1 },
  liquor: { name: 'Hard liquor',  ml: 50,  abv: 0.40, dur: 1,  half: 5,  factor: 1.25 },
  mixed:  { name: 'Mixed drink',  ml: 50,  abv: 0.40, dur: 10, half: 5,  factor: 1.25 },
  strong: { name: 'Strong mixed', ml: 100, abv: 0.40, dur: 10, half: 5,  factor: 1.25 },
  custom: { name: 'Custom',       ml: 0,   abv: 0,    dur: 1,  half: 5,  factor: 1.25 },
};

export const FOOD = {
  none:   { name: "Haven't eaten", mult: 1 },
  half:   { name: 'About 50% full', mult: 1.25 },
  full:   { name: 'Full',          mult: 1.5 },
  very:   { name: 'Very full',     mult: 2 },
  unsure: { name: 'Not sure',      mult: 1 },
};
const notEaten = (food) => food === 'none' || food === 'unsure';

// Levels in hundredths of BAC %, indexed by band: nudge, hard stop, danger, big stop.
export const NUDGE = 1, HARD = 2, DANGER = 3, BIG = 4;
const STRICT = [4, 8, 14, 16];
const EATEN = [6, 10, 14, 16];

/* ---------- formulas ---------- */

export function bodyWater({ sex, kg, m, age }) {
  return sex === 'man'
    ? 2.447 + 0.3362 * kg + 10.74 * m - 0.09516 * age
    : 2.097 + 0.2466 * kg + 10.69 * m;
}

export const fullDrink = (d, water) => (d.ml * d.abv * 0.789 * d.factor * 0.8) / (water * 10);

export function absorbed(D, t, s, k) {
  if (t <= 0) return 0;
  if (t <= s) return (D / s) * (t - (1 - Math.exp(-k * t)) / k);
  return D * (1 - ((Math.exp(k * s) - 1) / (k * s)) * Math.exp(-k * t));
}

/** Real drinking time: cut short by Fast, Finished, or the next drink. Never longer, never under 1 minute. */
export function drinkingTime(d, next) {
  let s = d.fast ? 1 : d.dur;
  if (d.finished != null) s = Math.min(s, d.finished);
  if (next) s = Math.min(s, (next.start - d.start) / MIN);
  return Math.max(1, s);
}

export const cents = (bac) => Math.round(bac * 100 + 1e-9);

/** Now, and the highest BAC from now on if nothing more is drunk. */
export function estimate(drinks, water, now, trace, untilZero = false) {
  if (!drinks.length) return { now: 0, peak: 0, peakAt: now, nowC: 0, peakC: 0 };
  const list = [...drinks].sort((a, b) => a.start - b.start);
  const t0 = list[0].start;
  const parts = list.map((d, i) => ({
    at: (d.start - t0) / MIN,
    D: fullDrink(d, water),
    s: drinkingTime(d, list[i + 1]),
    k: Math.LN2 / (d.half * d.mult),
  }));
  const total = (t) => parts.reduce((sum, p) => sum + absorbed(p.D, t - p.at, p.s, p.k), 0);

  const tNow = Math.max(0, (now - t0) / MIN);
  const last = parts[parts.length - 1].at;
  let t = 0, bac = 0, prev = 0;
  const stepTo = (next) => {
    const a = total(next);
    bac = Math.max(0, bac + (a - prev) - ELIMINATION * (next - t));
    prev = a;
    t = next;
    trace?.push([t, bac]);
  };
  while (t < tNow) {
    if (bac === 0 && t > last + 1440) { t = tNow; prev = total(t); break; }
    stepTo(Math.min(Math.floor(t) + 1, tNow));
  }
  const current = bac;
  let peak = bac, peakT = tNow;
  const end = Math.max(tNow, last) + 720;
  while (t < end) {
    stepTo(Math.floor(t) + 1);
    if (bac > peak) { peak = bac; peakT = t; }
  }
  const result = { now: current, peak, peakAt: t0 + peakT * MIN, nowC: cents(current), peakC: cents(peak) };
  if (untilZero && peak > 0) {
    // Start again from now, pass the peak, and go on until everything is cleared (at most a week ahead).
    t = tNow; bac = current; prev = total(t);
    while (t < tNow + 7 * 1440 && (t < peakT || bac > 0)) stepTo(Math.floor(t) + 1);
    result.zeroAt = t0 + t * MIN;
  }
  return result;
}

/* ---------- state ---------- */

export const newState = () => ({ v: 1, profile: null, night: null, awaiting: null, history: [], dry: [], sizes: {} });

/** Validates raw form strings. Returns { profile } or { errors }. */
export function readProfile(f) {
  const num = (x) => { const s = String(x ?? '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN; };
  const p = { kg: num(f.kg), m: num(f.m), age: num(f.age), sex: f.sex, message: String(f.message ?? '').trim(), ride: readLink(f.ride), dependence: f.dependence };
  const errors = {};
  if (!(p.kg >= 30 && p.kg <= 300)) errors.kg = 'Enter your weight in kilograms, between 30 and 300.';
  if (!(p.m >= 1.2 && p.m <= 2.3)) errors.m = 'Enter your height in metres, like 1.75.';
  if (!(p.age >= 18 && p.age <= 100)) errors.age = 'Enter your age, between 18 and 100.';
  if (p.sex !== 'man' && p.sex !== 'woman') errors.sex = 'Choose one.';
  if (!p.message) errors.message = 'Write yourself a message. You will see it when it is time to stop.';
  if (!p.ride) errors.ride = 'Enter a web link or a taxi phone number.';
  if (p.dependence !== 'yes' && p.dependence !== 'no') errors.dependence = 'Choose yes or no.';
  return Object.keys(errors).length ? { errors } : { profile: p };
}

export function readLink(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (/^\+?[\d\s()-]{3,20}$/.test(s)) return 'tel:' + s.replace(/[^\d+]/g, '');
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(s)) return null;
  if (/^[a-z][a-z0-9+-]*:\/\/\S+$/i.test(s) || /^tel:\+?\d+$/i.test(s)) return s;
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s)) return 'https://' + s;
  return null;
}

export function readCustom(f) {
  const n = (x) => Number(String(x ?? '').trim().replace(',', '.'));
  const ml = n(f.ml), pct = n(f.abv), errors = {};
  if (!(ml >= 5 && ml <= 3000)) errors.ml = 'Enter the size in ml, between 5 and 3000.';
  if (!(pct >= 0.5 && pct <= 96)) errors.abv = 'Enter the strength in %, between 0.5 and 96.';
  return Object.keys(errors).length ? { errors } : { ml, abv: pct / 100 };
}

const counted = (n) => n.drinks.filter((d) => !d.undone);
export const liveDrinks = counted;
export const lastDrink = (n) => counted(n).at(-1) ?? null;

/** If the phone clock was turned back, never let time run before something already recorded. */
export function clock(state, now) {
  const n = state.night;
  return n ? Math.max(now, n.startedAt, n.lastAt) : now;
}

/** Points [minutes, BAC] from the first drink to now, or to the peak if that is still ahead. Never further. */
export function curve(n, now, extra) {
  const drinks = extra ? [...counted(n), extra] : counted(n);
  if (!drinks.length) return null;
  const all = [[0, 0]], r = estimate(drinks, n.water, now, all);
  const start = Math.min(...drinks.map((d) => d.start)), tNow = Math.max(0, (now - start) / MIN);
  const end = r.peak > r.now ? (r.peakAt - start) / MIN : tNow;
  return { start, now: tNow, end, level: r.now, peak: r.peak, points: all.filter(([t]) => t <= end + 1e-6) };
}

export const nightEstimate = (n, now, extra) => estimate(extra ? [...counted(n), extra] : counted(n), n.water, now);

/** When the estimate is back to exactly 0 with nothing more to drink, rounded up to a quarter of an hour. Null if it is 0 now. */
export function clearAt(n, now) {
  const { zeroAt } = estimate(counted(n), n.water, now, undefined, true);
  return zeroAt == null ? null : Math.ceil(zeroAt / (15 * MIN)) * 15 * MIN;
}

export const levels = (n) => (n.strict || notEaten(n.levelFood) ? STRICT : EATEN);
export const band = (c, lv) => lv.filter((x) => c >= x).length;
const bandNow = (n, now) => band(nightEstimate(n, now).peakC, levels(n));

/* ---------- history flags ---------- */

export const isBadNight = (h) => h.past || h.gap;
export const flagged = (state) => state.history.filter(isBadNight).length >= 2;
/** The "day" runs 6:00 to 6:00, so 1 am still counts as the evening before. */
export function dayKey(now) {
  const d = new Date(now - 6 * HOUR);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function markDry(state, now) {
  const k = dayKey(now);
  if (!state.dry.includes(k)) state.dry.push(k);
}

/* ---------- the night ---------- */

export function startNight(state, now) {
  if (state.night || state.awaiting) return;
  state.night = {
    startedAt: now, lastAt: 0, day: dayKey(now),
    water: bodyWater(state.profile), // locked copy
    strict: flagged(state),
    food: 'none', levelFood: 'none', levelsLocked: false,
    drinks: [], nudged: false, stopOn: false, maxBand: 0,
    screen: { kind: 'begin' }, checkin: null,
  };
}

/** Only before any drink button has been tapped. */
export const canCancel = (n) => !n.levelsLocked;
export function cancelNight(state) {
  if (state.night && canCancel(state.night)) state.night = null;
}

/** Throws away the current night only. Details, history, dry days and usual sizes stay. */
export function discardNight(state) {
  if (!state.night) return;
  state.dry = [...new Set([...state.dry, ...(state.night.dryRemoved ?? [])])].sort();
  state.night = null;
}

/** Food always changes later drinks. It sets the levels only before the first drink tap. */
export function setFood(state, food) {
  const n = state.night;
  if (!FOOD[food]) return;
  n.food = food;
  if (!n.levelsLocked || notEaten(food)) n.levelFood = food;
}

function makeDrink(n, now, draft) {
  const spec = DRINKS[draft.type];
  return {
    type: draft.type, start: now, loggedAt: now,
    ml: draft.ml ?? spec.ml, abv: draft.abv ?? spec.abv,
    dur: spec.dur, half: spec.half, factor: spec.factor,
    mult: FOOD[n.food].mult, fast: false, finished: null, undone: false, past: false,
  };
}

function stop(n, now, b) {
  n.stopOn = true;
  n.lastAt = Math.max(n.lastAt, now);
  n.maxBand = Math.max(n.maxBand, b);
}

function add(state, drink, now) {
  const n = state.night;
  drink.loggedAt = now;
  n.drinks.push(drink);
  n.lastAt = Math.max(n.lastAt, drink.start);
  n.checkin = null;
  const lost = state.dry.filter((k) => k === n.day || k === dayKey(now));
  n.dryRemoved = [...(n.dryRemoved ?? []), ...lost]; // given back if the night turns out to be a test
  state.dry = state.dry.filter((k) => !lost.includes(k));
}

/** Tap on a drink button: check first, then either ask (gate) or save. */
export function tapDrink(state, now, draft) {
  const n = state.night;
  now = clock(state, now);
  n.levelsLocked = true;
  const drink = makeDrink(n, now, draft);
  const { peakC } = nightEstimate(n, now, drink);
  const b = band(peakC, levels(n));
  if (b >= DANGER || (b === HARD && !n.stopOn)) {
    n.screen = { kind: 'gate', band: b, peakC, drink };
    return;
  }
  const prev = lastDrink(n);
  drink.past = n.stopOn;
  add(state, drink, now);
  if (n.stopOn) return;
  const window = notEaten(n.food) ? 45 : 30;
  const speed = prev && now - prev.start <= window * MIN ? window : 0;
  const nudge = b >= NUDGE && !n.nudged;
  if (nudge) n.nudged = true;
  if (nudge || speed) n.screen = { kind: 'warn', nudge, speed };
}

/** Answer on a hard stop / danger / big stop. answer: 'skip' | 'drank' | 'wrong' */
export function answerGate(state, now, answer) {
  const n = state.night, g = n.screen;
  if (g?.kind !== 'gate') return;
  now = clock(state, now);
  n.screen = null;
  if (answer === 'wrong' && g.band !== BIG) return;
  if (answer === 'drank') {
    g.drink.past = true;
    add(state, g.drink, now);
  }
  stop(n, now, g.band);
  if (g.band === BIG) n.screen = { kind: 'care' };
}

/** After an already saved drink changed or was added without a gate. */
function recheck(state, now, before, drink) {
  const n = state.night;
  const { peakC } = nightEstimate(n, now);
  const b = band(peakC, levels(n));
  if (b >= HARD) drink.past = true;
  if (b >= HARD && (!n.stopOn || (b > before && b >= DANGER))) {
    stop(n, now, b);
    n.screen = { kind: 'alert', band: b, peakC };
  } else if (b === NUDGE && !n.nudged && !n.stopOn) {
    n.nudged = true;
    n.screen = { kind: 'warn', nudge: true, speed: 0 };
  }
}

export const canFinish = (n, now) => {
  const d = lastDrink(n);
  return !!d && !d.fast && d.finished == null && d.dur > 1 && (now - d.start) / MIN < d.dur;
};
export const canFast = (n, now) => {
  const d = lastDrink(n);
  return !!d && drinkingTime(d) > 1 && now - d.start < HOUR;
};
export function finishDrink(state, now) {
  const n = state.night;
  now = clock(state, now);
  if (!canFinish(n, now)) return;
  const before = bandNow(n, now), d = lastDrink(n);
  d.finished = Math.max(1, (now - d.start) / MIN);
  recheck(state, now, before, d);
}
export function fastDrink(state, now) {
  const n = state.night;
  now = clock(state, now);
  if (!canFast(n, now)) return;
  const before = bandNow(n, now), d = lastDrink(n);
  d.fast = true;
  recheck(state, now, before, d);
}

export const canUndo = (n, now) => {
  const d = lastDrink(n);
  return !!d && now - d.loggedAt < 2 * MIN;
};
/** Never touches stopOn. */
export function undo(state, now) {
  const n = state.night;
  if (canUndo(n, clock(state, now))) lastDrink(n).undone = true;
}

export const shouldAsk = (n, now) => {
  const d = lastDrink(n);
  return !!d && now - d.start >= 45 * MIN;
};
/** "Not sure" if there were drinks since: assume one more of the last type, starting now. */
export function addUnsure(state, now) {
  const n = state.night, d = lastDrink(n);
  now = clock(state, now);
  const before = bandNow(n, now);
  const drink = makeDrink(n, now, { type: d.type, ml: d.ml, abv: d.abv });
  drink.past = n.stopOn;
  add(state, drink, now);
  recheck(state, now, before, drink);
}

export function dismiss(state) {
  const n = state.night;
  if (!n?.screen || n.screen.kind === 'gate') return;
  n.screen = n.screen.kind === 'alert' && n.screen.band === BIG ? { kind: 'care' } : null;
}

export const canCheckinEarly = (n, now) => counted(n).length > 0 && !n.checkin && now - n.lastAt >= 6 * HOUR;

/** Ends the night only when Now is 0 and 12 hours have passed. An unanswered stop screen keeps it open. */
export function rollover(state, now) {
  const n = state.night;
  if (!n || n.screen?.kind === 'gate') return false;
  now = clock(state, now);
  if (now - Math.max(n.lastAt, n.startedAt) < 12 * HOUR || nightEstimate(n, now).now > 0) return false;
  state.night = null;
  if (!n.drinks.length && !n.stopOn) return true;
  state.awaiting = n;
  if (n.checkin) closeNight(state, n.checkin);
  return true;
}

/** answers: { total, stopped: true|false|null, gap: bool } */
export function saveCheckin(state, answers) {
  if (state.awaiting) closeNight(state, answers);
  else if (state.night) state.night.checkin = answers;
}
function closeNight(state, a) {
  const n = state.awaiting, live = counted(n);
  const total = Math.max(a.total, live.length);
  const past = live.some((d) => d.past) || (n.stopOn && (a.stopped === false || total > live.length));
  state.history.push({ day: n.day, total, stopOn: n.stopOn, past, gap: !!a.gap });
  state.awaiting = null;
}

export function summary(state) {
  const p = state.profile, h = state.history;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const lines = [
    'My drinking summary',
    `${p.sex === 'man' ? 'Man' : 'Woman'}, ${p.age} years, ${p.kg} kg, ${p.m} m`,
    `Drinks most days, or shaky, sweaty or sick without alcohol: ${p.dependence}`,
    `Dry days: ${state.dry.length}`,
    `Nights with drinks: ${h.filter((x) => x.total > 0).length}`,
    `Nights past my hard stop: ${h.filter((x) => x.past).length}`,
    `Nights with a memory gap: ${h.filter((x) => x.gap).length}`,
    '',
    ...h.map((x) => `${x.day}: ${plural(x.total, 'drink')}, ${!x.stopOn ? 'hard stop not reached' : x.past ? 'went past the hard stop' : 'stopped at the hard stop'}, memory gap ${x.gap ? 'yes' : 'no'}`),
  ];
  const open = state.night ?? state.awaiting;
  if (open && counted(open).length) lines.push(`${open.day}: ${plural(counted(open).length, 'drink')} so far, not checked in yet`);
  if (state.dry.length) lines.push('', 'Dry days: ' + state.dry.join(', '));
  return lines.join('\n');
}
