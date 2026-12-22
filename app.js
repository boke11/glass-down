import * as E from './engine.js';
import * as db from './db.js';

const root = document.getElementById('app');
let state = null;
let ask = false;        // "Any drinks since…?" is due (set each time the app is opened)
let over = null;        // temporary screen on top: { v: 'sos' | 'friend' | 'settings' | ... }
let form = {};          // what is typed, so a re-render never loses it
let errors = {};
let saveFailed = false;
let flashedFor = null;  // the big stop that already had its single flash
let shown = '', shownKey = '', lockedUntil = 0, pointerDown = false;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
/** With the weekday when it is not today. */
const later = (ms) => (new Date(ms).toDateString() === new Date().toDateString() ? '' : new Date(ms).toLocaleDateString([], { weekday: 'short' }) + ' ') + time(ms);
const bac = (c) => (c / 100).toFixed(2);
const btn = (act, text, cls = '') => `<button class="btn ${cls}" data-act="${act}">${text}</button>`;
const link = (act, text, cls = '') => `<button class="link ${cls}" data-act="${act}">${text}</button>`;
const err = (k) => (errors[k] ? `<p class="bad" role="alert">${errors[k]}</p>` : '');
/** tone: the light behind the screen. '' night, 'warm' from the nudge level, 'hot' at blackout level */
const page = (body, tone = '') => `<div class="lit ${tone}"><div class="screen">${body}</div></div>`;
const toneOf = (b) => (b >= E.DANGER ? 'hot' : b >= E.NUDGE ? 'warm' : '');
/** A card sliding up over a dimmed, inactive screen. */
const sheet = (body, behind) => `<div><div class="sheet" role="dialog" aria-modal="true">${body}</div><div class="behind" inert aria-hidden="true">${behind[1]}</div></div>`;
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const rideButton = (cls = 'go') => `<a class="btn huge ${cls}" href="${esc(state.profile.ride)}"${/^https?:/i.test(state.profile.ride) ? ' target="_blank" rel="noopener noreferrer"' : ''}>Get a ride home</a>`;

const GLASS = {
  beer: '<path d="M33 20h3a5 5 0 0 1 5 5v7a5 5 0 0 1-5 5h-3" fill="none" stroke="#c9d1e0" stroke-width="3"/><rect x="10" y="12" width="23" height="32" rx="5" fill="#f2a626"/><path d="M17.500 24v13M25.500 24v13" stroke="#c67c10" stroke-width="3" stroke-linecap="round"/><path d="M12 20a5 5 0 0 1-1.500-9.700A6.500 6.500 0 0 1 22 6.500a6 6 0 0 1 10.500 4A4.800 4.800 0 0 1 31.500 20z" fill="#fff3d9"/>',
  wine: '<path d="M14 4h20c2.500 14-1 24-10 24S11.500 18 14 4z" fill="#fff" fill-opacity=".16"/><path d="M13 14h22c0 8.500-3.500 14-11 14s-11-5.500-11-14z" fill="#d6416c"/><path d="M17.500 17.500c.2 2.500 1 4.500 2.300 6" fill="none" stroke="#f39ab3" stroke-width="2.500" stroke-linecap="round"/><path d="M24 28v14M16 43.500h16" stroke="#c9d1e0" stroke-width="3" stroke-linecap="round"/>',
  liquor: '<path d="M10 11h28l-3.600 30a3 3 0 0 1-3 2.600H16.600a3 3 0 0 1-3-2.600z" fill="#fff" fill-opacity=".18"/><path d="M11.700 23h24.600l-2 15.700a2 2 0 0 1-2 1.800H15.700a2 2 0 0 1-2-1.800z" fill="#6fc0fb"/><path d="M17 27l1 8" stroke="#d3eeff" stroke-width="2.500" stroke-linecap="round"/>',
  mixed: '<path d="M27 21l5-18" stroke="#c9d1e0" stroke-width="3" stroke-linecap="round"/><path d="M12 10h24l-2.700 31a3 3 0 0 1-3 2.700H17.700a3 3 0 0 1-3-2.700z" fill="#fff" fill-opacity=".18"/><path d="M13.300 25h21.400l-1.200 14.200a2 2 0 0 1-2 1.800h-15a2 2 0 0 1-2-1.800z" fill="#38c39a"/><rect x="17" y="21" width="8" height="8" rx="2" transform="rotate(-12 21 25)" fill="#d9fff3" fill-opacity=".85"/>',
  strong: '<path d="M27 18l5-15" stroke="#c9d1e0" stroke-width="3" stroke-linecap="round"/><path d="M12 10h24l-2.700 31a3 3 0 0 1-3 2.700H17.700a3 3 0 0 1-3-2.700z" fill="#fff" fill-opacity=".18"/><path d="M12.600 16h22.800l-2 23.200a2 2 0 0 1-2 1.800h-14.800a2 2 0 0 1-2-1.800z" fill="#9a7bf5"/><rect x="16" y="13" width="8" height="8" rx="2" transform="rotate(-12 20 17)" fill="#eee6ff" fill-opacity=".9"/><rect x="24" y="19" width="8" height="8" rx="2" transform="rotate(14 28 23)" fill="#eee6ff" fill-opacity=".7"/>',
  custom: '<circle cx="24" cy="24" r="17" fill="#fff" fill-opacity=".12"/><path d="M24 16v16M16 24h16" stroke="#fff" stroke-width="3.500" stroke-linecap="round"/>',
};
const dot = (k) => `<svg class="icon" viewBox="0 0 48 48" aria-hidden="true">${GLASS[k]}</svg>`;
/** Common sizes in ml and strengths in %. For mixed drinks the size is the liquor inside. Anything else can be typed in. */
const SIZES = {
  beer: { ml: [330, 450, 500, 1000], abv: [4, 5, 6, 8] },
  wine: { ml: [125, 150, 200, 250], abv: [11, 12, 13, 15] },
  liquor: { ml: [30, 40, 50, 100], abv: [35, 40, 45, 60] },
  mixed: { ml: [30, 40, 50, 60], abv: [35, 40, 45, 60] },
  strong: { ml: [80, 100, 120, 150], abv: [35, 40, 45, 60] },
};
const percent = (abv) => +(abv * 100).toFixed(2);
/** What was chosen last time for this drink, else the standard size. */
const usual = (type) => state.sizes[type] ?? (type === 'custom' ? null : E.DRINKS[type]);
const hint = (type) => (type === 'custom' ? 'Enter size' : type === 'strong' ? 'If not sure' : `${usual(type).ml} ml, ${percent(usual(type).abv)}%`);
const drinkButtons = () => `<div class="drinks">${Object.entries(E.DRINKS).map(([k, d]) =>
  `<button class="drink" data-act="drink" data-type="${k}">${dot(k)}<span><b>${d.name}</b><span class="sub">${hint(k)}</span></span></button>`).join('')}</div>`;
const octagon = (level) => `<svg class="symbol ${level}" viewBox="0 0 96 96" aria-hidden="true"><path d="M31 6h34l25 25v34L65 90H31L6 65V31z" fill="currentColor" stroke="currentColor" stroke-width="6" stroke-linejoin="round"/><path d="M48 26v27M48 68v.1" stroke="#0b0e15" stroke-width="9" stroke-linecap="round"/></svg>`;
const MOON = '<svg class="moon" viewBox="0 0 160 160" aria-hidden="true"><circle cx="92" cy="70" r="62" fill="#a9c4ff" fill-opacity=".07"/><circle cx="92" cy="70" r="46" fill="#a9c4ff" fill-opacity=".09"/><path d="M101 40a31 31 0 1 0 21 46 26 26 0 0 1-21-46z" fill="#eef3ff"/><g fill="#dfe8ff"><circle cx="30" cy="34" r="1.800"/><circle cx="142" cy="28" r="1.400"/><circle cx="20" cy="88" r="1.200"/><circle cx="138" cy="122" r="1.800"/><circle cx="62" cy="132" r="1.300"/></g></svg>';
const water = `<svg class="symbol drop" viewBox="0 0 96 96" aria-hidden="true"><path d="M48 6c14 18 27 32 27 49a27 27 0 0 1-54 0C21 38 34 24 48 6z" fill="#64d2ff"/><path d="M35 57a14 14 0 0 0 11 14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>`;
const CHEVRON = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l8 8-8 8"/></svg>';
const ROW_ICON = {
  summary: '<path d="M8 8V5h11v13h-3M5 8h11v12H5z"/>', settings: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20c1-4.500 4-6 7.500-6s6.500 1.500 7.500 6"/>',
  sos: '<path d="M7 4l3 4.500-2 2.500c1 2.500 2.500 4 5 5l2.500-2 4.500 3c0 2-1.500 3.500-3.500 3.500C10 20.500 3.500 14 3.500 7.500 3.500 5.500 5 4 7 4z"/>',
};
const go = (act, text) => `<button class="row" data-act="${act}"><i class="tag ${act}"><svg viewBox="0 0 24 24" aria-hidden="true">${ROW_ICON[act]}</svg></i><span>${text}</span>${CHEVRON}</button>`;
const fromSober = () => `<div class="card quote"><p class="small soft">From sober you</p><p class="message">${esc(state.profile.message)}</p></div>`;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>';
const foodPick = (act, current) => `<div class="group">${Object.entries(E.FOOD).map(([k, f]) =>
  `<button type="button" class="row" data-act="${act}" data-food="${k}" aria-pressed="${k === current}"><span>${f.name}</span>${CHECK}</button>`).join('')}</div>`;
const pick = (name, opts) => `<div class="seg">${opts.map(([v, t]) =>
  `<button type="button" data-act="pick" data-name="${name}" data-value="${v}" aria-pressed="${form[name] === v}">${t}</button>`).join('')}</div>`;
const input = (k, label, attrs = '') => `<label class="row" for="${k}"><span class="${/long/.test(attrs) ? 'short' : ''}">${label}</span><input id="${k}" data-f="${k}" value="${esc(form[k] ?? '')}" autocomplete="off" ${attrs}></label>${err(k)}`;

/* ---------- screens: each returns [key, html] ---------- */

function setup() {
  const editing = !!state.profile;
  return ['setup', page(`
    <h1>${editing ? 'Your details' : 'Set this up while you are sober'}</h1>
    ${!editing && !installed() ? `<div class="note"><p>First, tap Share in Safari, then "Add to Home Screen". Open the app from there and set it up there. The home screen app keeps its own separate data.</p></div>` : ''}
    <div class="note"><p>Every number here is an estimate. Your real level can be higher.</p></div>
    <form novalidate>
      <div class="group">
        ${input('kg', 'Weight in kg', 'inputmode="decimal" placeholder="70"')}
        ${input('m', 'Height in metres', 'inputmode="decimal" placeholder="1.75"')}
        ${input('age', 'Age', 'inputmode="numeric" placeholder="25"')}
      </div>
      <fieldset><legend class="head">Sex</legend>${pick('sex', [['man', 'Man'], ['woman', 'Woman']])}${err('sex')}</fieldset>
      <div><label class="head" for="message">A message from sober you</label><div class="group"><textarea id="message" data-f="message" rows="3" maxlength="300">${esc(form.message ?? '')}</textarea>${err('message')}</div>
        <p class="foot">You will see this when it is time to go home.</p></div>
      <div><div class="group">${input('ride', 'Ride home', 'class="long" placeholder="Link or phone" autocapitalize="off" autocorrect="off" spellcheck="false"')}</div>
        <p class="foot">A taxi app link or a phone number.</p></div>
      <fieldset><legend class="head">Do you drink most days, or get shaky, sweaty or sick without alcohol?</legend>${pick('dependence', [['yes', 'Yes'], ['no', 'No']])}${err('dependence')}</fieldset>
      ${form.dependence === 'yes' ? '<div class="note"><p class="t2">See a doctor before cutting down. Sudden withdrawal can be dangerous.</p></div>' : ''}
      <div class="note"><p>Never mix alcohol with sleeping pills or anxiety medicine.</p></div>
      ${Object.keys(errors).length ? '<p class="bad" role="alert">Some answers above need fixing.</p>' : ''}
    </form>
    ${btn('save-profile', 'Save', 'huge go')}
    ${editing ? `<div class="links">${link('close', 'Back without saving')}${link('erase-ask', 'Reset app', 'danger')}</div>` : ''}`)];
}

/** Between nights this deletes everything. Once a stop is on it clears only tonight, and takes a 3-second hold.
    Never while a stop screen waits for an answer. */
const canErase = () => !!state.profile && !state.awaiting && (!state.night || (state.night.stopOn && !state.night.screen));
const erase = (n, now) => (n ? ['erase', sheet(`<h1>Clear tonight?</h1>
    <p>This removes tonight's drinks and turns the stop off. Your details, dry days and past nights stay.</p>
    <div class="note"><p>The app will show 0.00 even if you have been drinking. If this was not a test, keep your stop on.</p></div>
    <div class="stack">${btn('close', 'Keep my stop on', 'huge go')}<button class="btn huge danger hold" data-hold="erase">Hold 3 seconds to clear</button></div>`, done(n, now))]
  : ['erase', sheet(`<h1>Reset the app?</h1>
    <p>This deletes your details, dry days and history from this phone. It cannot be undone.</p>
    <p class="soft">To keep a record, go back and use "Copy my summary" first.</p>
    <div class="stack">${btn('close', 'Keep my data', 'huge go')}${btn('erase', 'Delete everything', 'huge danger')}</div>`, setup())]);

function start() {
  const doctor = E.flagged(state), n = state.dry.length;
  return ['start', page(`
    <h1>Tonight</h1>
    ${doctor ? `<div class="note"><div><h2>Talk to a doctor</h2><p class="soft">You have had two or more nights past your hard stop or with a memory gap. Your summary below can help.</p></div></div>` : ''}
    <div class="card hero">${MOON}<p class="num" id="dry">${n}</p><h2>Dry days in total</h2>${state.dry.includes(E.dayKey(Date.now())) ? '<p class="small soft">Today is counted</p>' : ''}</div>
    ${doctor ? '' : fromSober()}
    <div class="group">${go('summary', 'Copy my summary')}${go('settings', 'Your details')}${go('sos', "Someone won't wake up")}</div>
    <div class="stack push">
      ${btn('dry', 'Not drinking tonight', 'huge go')}
      ${btn('start', 'Start', 'huge')}
    </div>`)];
}

function begin(n) {
  return ['begin', page(`
    <h1>Tap first, then pick up the glass.</h1>
    <div class="card"><h2>Set your iPhone alarms now</h2><p class="soft">One every hour, and one to go home. This app cannot alert you while it is closed.</p></div>
    <div><h2 class="head">Have you eaten?</h2>${foodPick('food', n.food)}</div>
    ${n.strict ? '<div class="note"><p>Your levels stay at the stricter "haven\'t eaten" settings every night.</p></div>' : ''}
    <div class="push">${btn('dismiss', 'Ready', 'go huge')}</div>
    <div class="links">${link('cancel-night', "I'm not drinking after all")}</div>`)];
}

const MIN_SHOWN = 30000;
const STATE = ['Estimate', 'Time for water', 'Over your limit', 'Blackout level', 'Blackout level'];
const pill = (b) => `<span class="pill">${STATE[b]}</span>`;

/** The night so far as a line, dotted up to the peak still ahead. The scale is fixed so one drink looks like one drink. */
function chart(n, now, extra) {
  const c = E.curve(n, now, extra);
  if (!c) return '';
  const W = 320, H = 46, span = Math.max(c.end, 10), top = Math.max(0.08, c.peak * 1.1);
  const x = (t) => 7 + (t / span) * (W - 14), y = (v) => H - 5 - (v / top) * (H - 16);
  const every = Math.max(1, Math.floor(c.points.length / 80));
  const pts = c.points.filter(([t], i) => i % every === 0 || t === c.now || i === c.points.length - 1);
  const line = (list) => list.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const past = pts.filter(([t]) => t <= c.now), ahead = [[c.now, c.level], ...pts.filter(([t]) => t > c.now)];
  const rising = c.end > c.now + 0.5, last = pts.at(-1);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <path class="area" d="${line(pts)}L${x(last[0]).toFixed(1)} ${H}L${x(0).toFixed(1)} ${H}z"/><path class="base" d="M0 ${H - 0.5}H${W}"/>
      ${past.length > 1 ? `<path class="past" d="${line(past)}"/>` : ''}${rising ? `<path class="ahead" d="${line(ahead)}"/><circle class="top" cx="${x(last[0]).toFixed(1)}" cy="${y(last[1]).toFixed(1)}" r="4.500"/>` : ''}
      <circle class="halo" cx="${x(c.now).toFixed(1)}" cy="${y(c.level).toFixed(1)}" r="7"/><circle class="dot" cx="${x(c.now).toFixed(1)}" cy="${y(c.level).toFixed(1)}" r="4.500"/></svg>
    <div class="axis small soft"><span>${time(c.start)}</span><span>${rising ? 'Peak ' + time(c.start + c.end * E.MIN) : 'Now'}</span></div>`;
}

function numbers(n, now, { hide = false, plain = false } = {}) {
  const r = E.nightEstimate(n, now), b = E.band(r.peakC, E.levels(n));
  const rising = r.peakAt - now > MIN_SHOWN && r.peak > r.now, draw = !plain && r.peakC > 0;
  const when = E.liveDrinks(n).length && r.peakC ? (rising ? 'Around ' + time(r.peakAt) : 'At its highest now') : 'No drinks counting now';
  if (hide) return '<div class="card reading"><h2>Peak</h2><p class="num">–</p></div>';
  return `<div class="card reading l${b}">
    <div class="split"><h2>Peak</h2>${pill(b)}</div>
    <div class="split"><p class="num peak">${bac(r.peakC)}</p><div class="side"><p class="soft">Now</p><p class="num now-val">${bac(r.nowC)}</p></div></div>
    ${draw ? chart(n, now) : ''}<p class="when${draw ? ' spare' : ''}">${when}</p>
    ${r.peakC ? `<p class="zero small"><span>Back to 0</span><b>${later(E.clearAt(n, now))} or later</b></p>` : ''}
    <p class="small soft">Your real level can be higher.${r.peakC ? ' Not for driving.' : ''}</p></div>`;
}

function current(n, now) {
  const d = E.lastDrink(n);
  if (!d) return '';
  const left = Math.ceil(60 - (now - d.start) / E.MIN), c = 2 * Math.PI * 23;
  const b = [E.canFinish(n, now) && btn('finished', 'Finished', 'mid'), E.canFast(n, now) && btn('fast', 'Fast', 'mid')].filter(Boolean);
  return `<div class="card"><div class="last">${dot(d.type)}<div><b>${E.DRINKS[d.type].name}</b><p class="small soft">${time(d.start)}, drink ${E.liveDrinks(n).length} tonight</p></div>
    ${left > 0 && !n.stopOn ? `<div class="ring" role="img" aria-label="One-hour timer, ${left} minutes left"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><circle class="arc" cx="26" cy="26" r="23" stroke-dasharray="${(c * left / 60).toFixed(1)} ${c.toFixed(1)}"/></svg>${left}m</div>` : ''}</div>
    ${b.length ? `<div class="two">${b.join('')}</div>` : ''}</div>`;
}
const undoLink = (n, now) => (E.canUndo(n, now) ? link('undo', 'Undo') : '');
const early = (n, now) => (E.canCheckinEarly(n, now) ? btn('checkin', 'Morning check-in', 'mid') : '');

function nightHome(n, now, hide) {
  const any = E.liveDrinks(n).length > 0;
  return ['night', page(`
    <h1>Tonight</h1>
    ${numbers(n, now, { hide })}
    ${any && !hide ? current(n, now) : ''}
    ${early(n, now)}
    <div class="push"><h2 class="head">Tap first, then pick up the glass</h2>${drinkButtons()}</div>
    <div class="links">${undoLink(n, now)}${link('ate', any ? 'I just ate' : `Food: ${E.FOOD[n.food].name}`)}${E.canCancel(n) ? link('cancel-night', 'Not drinking') : link('sos', 'Emergency')}</div>`, hide ? '' : toneOf(E.band(E.nightEstimate(n, now).peakC, E.levels(n))))];
}

function done(n, now) {
  const care = n.maxBand >= E.DANGER;
  return ['done', page(`
    <h1>Done for tonight. Go home.</h1>
    ${care ? '<div class="note"><p>No more alcohol. Stay with someone. Sleep on your side with someone checking on you.</p></div>' : ''}
    ${fromSober()}
    ${numbers(n, now, { plain: care })}
    ${E.canFinish(n, now) || E.canFast(n, now) ? current(n, now) : ''}
    <div class="stack push">${early(n, now)}${rideButton()}${care ? btn('friend', 'Show this to a friend', 'mid') : ''}</div>
    <div class="links">${undoLink(n, now)}${link('more', 'I drank more')}${link('sos', 'Emergency')}${link('erase-ask', 'Clear')}</div>`, care ? 'hot' : 'warm')];
}

/** The number that triggered the stop, with the curve that leads there. */
const level = (b, c, label, extra) => `<div class="card reading l${b}"><div class="split"><h2>${label}</h2>${pill(b)}</div><p class="num peak">${bac(c)}</p>
    ${chart(state.night, extra ? extra.start : E.clock(state, Date.now()), extra)}<p class="small soft">Your real level can be higher.</p></div>`;

function gate(g) {
  const x = bac(g.peakC), card = level(g.band, g.peakC, 'Peak with this drink', g.drink);
  if (g.band === E.BIG) return ['gate-big', page(`
    <h1 class="stop">STOP.</h1><p class="t2">This drink takes you into blackout level. Do not drink it.</p>${card}
    <div class="stack push">${btn('skip', 'Put it down', 'huge go')}${btn('friend', 'Show this to a friend')}</div>
    <div class="links"><button class="link hold" data-hold="drank">I already drank it (hold for 3 seconds)</button></div>`, 'hot')];
  const links = `<div class="links">${link('drank', 'I already drank it')}${link('wrong', 'Wrong button')}</div>`;
  if (g.band === E.DANGER) return ['gate-danger', page(`
    ${octagon('hot')}<h1>Blackout likely. No more alcohol. Stay with someone.</h1>${card}
    <div class="stack push">${btn('skip', 'Skip it', 'huge go')}${btn('friend', 'Show this to a friend')}</div>${links}`, 'hot')];
  return ['gate-hard', page(`
    ${octagon('warm')}<h1>This drink takes you to about ${x}. That's over your limit.</h1>${card}${fromSober()}
    <div class="push">${btn('skip', 'Skip it', 'huge go')}</div>${links}`, 'warm')];
}

function alert(a) { // the drink is already logged, so there is nothing left to skip
  const x = bac(a.peakC), card = level(a.band, a.peakC, 'Peak');
  if (a.band === E.BIG) return ['alert-big', page(`
    <h1 class="stop">STOP.</h1><p class="t2">You are heading for blackout level. Do not drink any more.</p>${card}
    <div class="stack push">${btn('dismiss', 'Put it down', 'huge go')}${btn('friend', 'Show this to a friend')}</div>`, 'hot')];
  if (a.band === E.DANGER) return ['alert-danger', page(`
    ${octagon('hot')}<h1>Blackout likely. No more alcohol. Stay with someone.</h1>${card}
    <div class="stack push">${btn('dismiss', "I'm stopping", 'huge go')}${btn('friend', 'Show this to a friend')}</div>`, 'hot')];
  return ['alert-hard', page(`
    ${octagon('warm')}<h1>You are heading for about ${x}. That's over your limit.</h1>${card}${fromSober()}
    <div class="push">${btn('dismiss', "I'm stopping", 'huge go')}</div>`, 'warm')];
}

const care = () => ['care', page(`
    ${octagon('hot')}<h1>Don't be alone tonight.</h1>
    <div class="group"><p class="row">Get a ride.</p><p class="row">Sleep on your side with someone checking on you.</p></div>
    <div class="stack push">${rideButton()}${btn('friend', 'Show this to a friend')}</div>
    <div class="links">${link('dismiss', 'Continue')}${link('sos', 'Emergency')}</div>`, 'hot')];

const warn = (w, n, now) => ['warn', sheet(`${water}
    <h1>${w.nudge ? 'Switch to water or a soft drink now.' : 'You are drinking fast.'}</h1>
    ${w.speed ? `<p class="soft">That is two drinks within ${w.speed} minutes. ${w.nudge ? 'Slow down.' : 'Slow down. The last one has not fully hit you yet.'}</p>` : ''}
    <div class="stack">${btn('dismiss', 'OK', 'huge go')}</div>`, nightHome(n, now))];

const since = (n, now) => ['since', sheet(`<h1>Any drinks since ${time(E.lastDrink(n).start)}?</h1>
    <div class="stack">${btn('since-no', 'No', 'huge')}${btn('since-yes', 'Yes', 'huge')}${btn('since-unsure', 'Not sure', 'huge')}</div>`, nightHome(n, now, true))];

const picker = (n, now) => ['picker', page(`
    <h1>What did you drink?</h1><p class="soft">Add them one at a time. ${E.liveDrinks(n).length} logged tonight.</p>
    <div class="push">${drinkButtons()}</div>
    ${btn('close', "That's all", 'huge go')}
    <div class="links">${undoLink(n, now)}</div>`)];

const chips = (name, unit) => (list) => `<div class="chips">${list.map((v) =>
  `<button type="button" data-act="chip" data-name="${name}" data-value="${v}" aria-pressed="${Number(form[name]) === v}">${v}${unit}</button>`).join('')}</div>`;

function measure(n, now) {
  const { type, back } = over, s = SIZES[type], liquorIn = type === 'mixed' || type === 'strong';
  const size = liquorIn ? 'Liquor in it' : 'Size';
  const c = E.readCustom(form), behind = back?.v === 'picker' ? picker(n, now) : nightHome(n, now);
  return ['measure', sheet(`<div class="title">${dot(type)}<h1>${E.DRINKS[type].name}</h1></div>
    ${form.exact ? `<div class="group">${input('ml', `${size} in ml`, 'inputmode="decimal"')}${input('abv', 'Strength in %', 'inputmode="decimal"')}</div>
      <p class="small soft">Not sure? Go higher.</p>`
    : `<h2>${size}, ml</h2>${chips('ml', '')(s.ml)}<h2>${liquorIn ? 'Liquor strength' : 'Strength'}</h2>${chips('abv', '%')(s.abv)}
      <p class="small soft">${c.errors ? '' : `About ${Math.round(c.ml * c.abv * 0.789)} g of alcohol. `}Not sure? Go higher.</p>`}
    <div class="stack">${btn('add-drink', back?.v === 'picker' ? 'Add it' : "I'm starting it", 'huge go')}</div>
    <div class="links">${link('close', 'Back')}${s ? link('exact', form.exact ? 'Common sizes' : 'Other size') : ''}</div>`, behind)];
}

const ate = (n) => ['ate', page(`
    <h1>${E.canCancel(n) ? 'Have you eaten?' : 'How full are you now?'}</h1>
    <div>${foodPick('food-close', E.canCancel(n) ? n.food : null)}
    ${E.canCancel(n) ? '' : '<p class="foot">This changes later drinks only. Your stop levels do not go up tonight.</p>'}</div>
    <div class="links push">${link('close', 'Back')}</div>`)];

const sosPage = () => ['sos', page(`
    <h1>Call 103 now if someone:</h1>
    <div class="group"><p class="row">can't be woken</p><p class="row">is breathing slowly</p><p class="row">vomits while passed out</p></div>
    <p class="t2">Roll them onto their side. Stay with them.</p>
    <div class="push"><a class="btn huge go" href="tel:103">Call 103</a></div>
    <div class="links">${link('close', 'Back')}</div>`, 'hot')];

const friend = () => ['friend', page(`
    <h1>I've had too much. Please don't give me more alcohol, stay with me and help me get home.</h1>
    <div class="push">${rideButton()}</div><div class="links">${link('close', 'Back')}</div>`)];

function checkin(n) {
  const logged = E.liveDrinks(n).length;
  form.total ??= logged;
  return ['checkin', page(`
    <h1>Morning check-in</h1>
    <form novalidate>
      <fieldset><legend class="head">Total drinks last night</legend><div class="group count"><button type="button" class="step" data-act="less" aria-label="One less">&minus;</button><output>${form.total}</output><button type="button" class="step" data-act="plus" aria-label="One more">+</button></div>
        <p class="foot">${logged} logged. Add any you forgot.</p></fieldset>
      <fieldset><legend class="head">${n.stopOn ? 'Did you stop at the hard stop?' : 'You did not reach the hard stop.'}</legend>${n.stopOn ? pick('stopped', [['yes', 'Yes'], ['no', 'No']]) + err('stopped') : ''}</fieldset>
      <fieldset><legend class="head">Is there any part of the night you can't remember?</legend>${pick('gap', [['yes', 'Yes'], ['no', 'No']])}${err('gap')}</fieldset>
    </form>
    <div class="push">${btn('save-checkin', 'Save', 'go huge')}</div>
    ${state.awaiting ? '' : `<div class="links">${link('close', 'Not now')}</div>`}`)];
}

const summaryPage = () => ['summary', page(`
    <h1>${over.copied ? 'Copied' : 'My summary'}</h1>
    <p class="soft">${over.copied ? 'Paste it into Notes to keep a backup.' : 'Copying did not work. Press and hold the text to select it.'}</p>
    <pre class="card">${esc(E.summary(state))}</pre><div class="links push">${link('close', 'Back')}</div>`)];

function view() {
  const now = E.clock(state, Date.now()), n = state.night;
  if (over?.v === 'sos') return sosPage();
  if (over?.v === 'friend' && n) return friend();
  if (over?.v === 'erase' && canErase()) return erase(n, now);
  if (!state.profile || (over?.v === 'settings' && !n)) return setup();
  if (state.awaiting) return checkin(state.awaiting);
  if (over?.v === 'summary') return summaryPage();
  if (!n) return start();
  const s = n.screen;
  if (s) return s.kind === 'begin' ? begin(n) : s.kind === 'gate' ? gate(s) : s.kind === 'alert' ? alert(s) : s.kind === 'care' ? care() : warn(s, n, now);
  if (ask && E.shouldAsk(n, now)) return since(n, now);
  if (over?.v === 'measure') return measure(n, now);
  if (over?.v === 'picker') return picker(n, now);
  if (over?.v === 'ate') return ate(n);
  if (over?.v === 'checkin') return checkin(n);
  return n.stopOn ? done(n, now) : nightHome(n, now);
}

function render() {
  const [key, body] = view();
  const html = (saveFailed ? '<p class="error" role="alert">Could not save to this phone. Free up storage and keep the app open.</p>' : '') + body;
  if (html === shown) return;
  const sameScreen = key === shownKey;
  const focusId = sameScreen && document.activeElement?.id;
  root.innerHTML = html;
  shown = html; shownKey = key;
  if (focusId) document.getElementById(focusId)?.focus();
  if (!sameScreen) {
    window.scrollTo(0, 0);
    root.focus({ preventScroll: true });
    root.lastElementChild.classList.add('enter');
    lockedUntil = performance.now() + 400; // a double tap must not hit a button on the next screen
  }
  if (key === 'gate-big' || key === 'alert-big') {
    const id = JSON.stringify(state.night.screen);
    if (id !== flashedFor) { flashedFor = id; root.lastElementChild.classList.add('flash'); }
  }
  root.lastElementChild.dataset.key = key;
}

/** Saves, then shows. Saves run in order. */
let saving = Promise.resolve();
function commit() {
  render();
  saving = saving.then(() => db.save(state)).then(() => { saveFailed = false; }, () => { saveFailed = true; }).then(render);
  return saving;
}

const backTo = (v) => { over = v ? { v } : null; };

const actions = {
  sos() { over = { v: 'sos', back: over }; },
  friend() { over = { v: 'friend', back: over }; },
  close() {
    const wasForm = ['settings', 'checkin', 'measure'].includes(over?.v);
    over = over?.back ?? null;
    if (wasForm) { form = {}; errors = {}; }
  },
  pick(el) { form[el.dataset.name] = el.dataset.value; delete errors[el.dataset.name]; },
  settings() {
    const p = state.profile;
    form = { ...p, kg: String(p.kg), m: String(p.m), age: String(p.age), ride: p.ride.replace(/^tel:/, '') };
    errors = {}; backTo('settings');
  },
  'erase-ask'() { if (canErase()) over = { v: 'erase', back: over }; },
  erase() {
    if (over?.v !== 'erase' || !canErase()) return;
    if (state.night) E.discardNight(state); else state = E.newState();
    form = {}; errors = {}; over = null;
    return true;
  },
  'save-profile'() {
    const r = E.readProfile(form);
    errors = r.errors ?? {};
    if (r.errors) { requestAnimationFrame(() => document.querySelector('.bad')?.scrollIntoView({ block: 'center' })); return; }
    state.profile = r.profile; form = {}; over = null;
    navigator.storage?.persist?.().catch(() => {});
    return true;
  },
  dry(el, now) { E.markDry(state, now); return true; },
  start(el, now) { E.startNight(state, now); return true; },
  'cancel-night'() { E.cancelNight(state); over = null; return true; },
  food(el) { E.setFood(state, el.dataset.food); return true; },
  'food-close'(el) { E.setFood(state, el.dataset.food); over = null; return true; },
  dismiss() { E.dismiss(state); return true; },
  drink(el) {
    const type = el.dataset.type, u = usual(type), s = SIZES[type];
    form = u ? { ml: String(u.ml), abv: String(percent(u.abv)) } : {};
    form.exact = !s || !s.ml.includes(u.ml) || !s.abv.includes(percent(u.abv));
    errors = {}; over = { v: 'measure', type, back: over };
  },
  chip(el) { form[el.dataset.name] = el.dataset.value; },
  exact() {
    const s = SIZES[over.type];
    form.exact = !form.exact; errors = {};
    if (!form.exact) { // back to the buttons: something must be selected, so round up to the next one
      for (const k of ['ml', 'abv']) form[k] = String(s[k].find((v) => v >= Number(String(form[k]).replace(',', '.'))) ?? s[k].at(-1));
    }
  },
  'add-drink'(el, now) {
    const c = E.readCustom(form), { type, back } = over;
    errors = c.errors ?? {};
    if (c.errors) return;
    state.sizes[type] = c; form = {}; over = back ?? null;
    E.tapDrink(state, now, { type, ...c });
    lockedUntil = performance.now() + 700;
    return true;
  },
  skip(el, now) { E.answerGate(state, now, 'skip'); over = null; return true; },
  wrong(el, now) { E.answerGate(state, now, 'wrong'); return true; },
  drank(el, now) { E.answerGate(state, now, 'drank'); return true; },
  finished(el, now) { E.finishDrink(state, now); return true; },
  fast(el, now) { E.fastDrink(state, now); return true; },
  undo(el, now) { E.undo(state, now); return true; },
  ate() { backTo('ate'); },
  more() { backTo('picker'); },
  'since-no'() { ask = false; },
  'since-yes'() { ask = false; backTo('picker'); },
  'since-unsure'(el, now) { ask = false; E.addUnsure(state, now); return true; },
  checkin() { form = {}; errors = {}; backTo('checkin'); },
  less() { form.total = Math.max(E.liveDrinks(state.awaiting ?? state.night).length, form.total - 1); },
  plus() { form.total = Math.min(99, form.total + 1); },
  'save-checkin'() {
    const n = state.awaiting ?? state.night;
    errors = {};
    if (n.stopOn && !form.stopped) errors.stopped = 'Choose yes or no.';
    if (!form.gap) errors.gap = 'Choose yes or no.';
    if (Object.keys(errors).length) return;
    E.saveCheckin(state, { total: form.total, stopped: form.stopped ? form.stopped === 'yes' : null, gap: form.gap === 'yes' });
    form = {}; over = null;
    return true;
  },
  summary() {
    over = { v: 'summary', copied: true };
    const fail = () => { if (over?.v === 'summary') { over.copied = false; render(); } };
    if (navigator.clipboard) navigator.clipboard.writeText(E.summary(state)).catch(fail); else over.copied = false;
  },
};

function run(name, el) {
  if (!state || performance.now() < lockedUntil) return;
  const now = Date.now();
  actions[name](el, now) ? commit() : render();
}

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) { e.preventDefault(); run(el.dataset.act, el); }
});
root.addEventListener('input', (e) => { if (e.target.dataset.f) form[e.target.dataset.f] = e.target.value; });
root.addEventListener('submit', (e) => { e.preventDefault(); document.activeElement?.blur(); });
root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });

/* Hold for 3 seconds */
let holdTimer = 0;
const holdEnd = () => { clearTimeout(holdTimer); holdTimer = 0; document.querySelector('.hold.on')?.classList.remove('on'); };
const holdStart = (el) => {
  if (holdTimer || performance.now() < lockedUntil) return;
  el.classList.add('on');
  holdTimer = setTimeout(() => { holdEnd(); run(el.dataset.hold, el); }, 3000);
};
root.addEventListener('pointerdown', (e) => { pointerDown = true; const h = e.target.closest('[data-hold]'); if (h) holdStart(h); });
for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, () => { pointerDown = false; holdEnd(); });
root.addEventListener('pointerout', (e) => { if (e.target.closest('[data-hold]')) holdEnd(); });
root.addEventListener('keydown', (e) => { const h = e.target.closest('[data-hold]'); if (h && !e.repeat && (e.key === 'Enter' || e.key === ' ')) holdStart(h); });
root.addEventListener('keyup', holdEnd);

/* Time */
function refresh() {
  if (!state || pointerDown || holdTimer || document.activeElement?.matches('input, textarea')) return; // never disturb a tap or typing
  if (E.rollover(state, Date.now())) { over = over?.v === 'sos' ? { v: 'sos' } : null; form = {}; errors = {}; commit(); } else render();
}
async function opened() {
  await saving;
  try { state = (await db.load()) ?? state ?? E.newState(); }
  catch {
    saveFailed = true;
    if (!state) { // never start empty on top of data we could not read
      root.innerHTML = page('<h1>Could not read your data.</h1><p class="t2">Close the app completely and open it again. Until it works, do not trust any number and do not drink more.</p><div class="push"><a class="btn go" href="./">Try again</a></div>', { top: false });
      return;
    }
  }
  state.sizes ??= {}; // data saved by an older version
  delete state.lastCustom;
  ask = true;
  pointerDown = false;
  refresh();
}
setInterval(refresh, 10000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') opened(); else holdEnd(); });
opened();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
