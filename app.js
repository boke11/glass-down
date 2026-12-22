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
const bac = (c) => (c / 100).toFixed(2);
const btn = (act, text, cls = '') => `<button class="btn ${cls}" data-act="${act}">${text}</button>`;
const link = (act, text, cls = '') => `<button class="link ${cls}" data-act="${act}">${text}</button>`;
const err = (k) => (errors[k] ? `<p class="bad" role="alert">${errors[k]}</p>` : '');
const PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.600 2.500c.6-.2 1.300.1 1.600.7l1.800 3.900c.2.500.1 1.100-.3 1.500L8 10.300c1.200 2.400 3.200 4.400 5.700 5.700l1.700-1.700c.4-.4 1-.5 1.500-.3l3.900 1.800c.6.300.9 1 .7 1.600l-.9 3.100c-.2.700-.8 1.100-1.500 1.100C10.400 21.600 2.400 13.600 2.400 4.900c0-.7.4-1.300 1.100-1.500z"/></svg>';
const sosBtn = `<button class="sos" data-act="sos">${PHONE}Someone won't wake up</button>`;
const page = (body, { cls = '', top = true, sky = '', title = '' } = {}) =>
  `<div class="${cls}" data-sky="${sky}"><div class="screen">${top ? `<div class="top">${title && `<h1>${title}</h1>`}${sosBtn}</div>` : ''}${body}</div></div>`;
/** A card sliding up over a dimmed, inactive screen. */
const sheet = (body, behind) => `<div data-sky=""><div class="sheet" role="dialog" aria-modal="true">${body}</div><div class="behind" inert aria-hidden="true">${behind[1]}</div></div>`;
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const rideButton = (cls = 'go') => `<a class="btn huge ${cls}" href="${esc(state.profile.ride)}"${/^https?:/i.test(state.profile.ride) ? ' target="_blank" rel="noopener noreferrer"' : ''}>Get a ride home</a>`;

const GLASS = {
  beer: '<path class="fill" d="M7 18h15v19H7z"/><path d="M6 8h17v30H6zM23 14h5a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-5"/>',
  wine: '<path class="fill" d="M8.500 15h19c0 7-4 11-9.500 11s-9.500-4-9.500-11z"/><path d="M9 5h18c2 13-2 21-9 21S7 18 9 5zM18 26v13M11 40h14"/>',
  liquor: '<path class="fill" d="M9.500 22h17l-2 16h-13z"/><path d="M7 12h22l-3 27H10z"/>',
  mixed: '<path class="fill" d="M9.500 27h17l-1 12h-15z"/><path d="M8 9h20l-2.500 31h-15zM20 20l5-17"/>',
  strong: '<path class="fill" d="M8.800 16h18.400l-1.700 23h-15z"/><path d="M8 9h20l-2.500 31h-15zM20 16l5-13"/>',
  custom: '<path d="M18 10v24M6 22h24"/>',
};
const dot = (k) => `<svg class="icon" viewBox="0 0 36 44" aria-hidden="true">${GLASS[k]}</svg>`;
const HINT = { beer: '500 ml, 5%', wine: '150 ml, 12%', liquor: '50 ml, 40%', mixed: '50 ml liquor', strong: 'If not sure', custom: 'Enter size' };
const drinkButtons = () => `<div class="drinks">${Object.entries(E.DRINKS).map(([k, d]) =>
  `<button class="drink" data-act="drink" data-type="${k}">${dot(k)}<span><b>${d.name}</b><span class="sub">${HINT[k]}</span></span></button>`).join('')}</div>`;
const octagon = (ink) => `<svg class="symbol" viewBox="0 0 96 96" aria-hidden="true"><path d="M31 6h34l25 25v34L65 90H31L6 65V31z" fill="${ink}" stroke="${ink}" stroke-width="6" stroke-linejoin="round"/><path d="M48 26v27M48 68v.1" stroke="${ink === '#fff' ? '#c20016' : '#ffa51f'}" stroke-width="9" stroke-linecap="round"/></svg>`;
const water = `<svg class="symbol" viewBox="0 0 96 96" aria-hidden="true"><path d="M48 6c14 18 27 32 27 49a27 27 0 0 1-54 0C21 38 34 24 48 6z" fill="#64d2ff"/><path d="M35 57a14 14 0 0 0 11 14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>`;
const CHEVRON = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4l8 8-8 8"/></svg>';
const go = (act, text) => `<button class="row" data-act="${act}"><span>${text}</span>${CHEVRON}</button>`;
const fromSober = () => `<div class="card"><p class="small soft">From sober you</p><p class="message">${esc(state.profile.message)}</p></div>`;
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
    ${editing ? `<div class="links">${link('close', 'Back without saving')}</div>` : ''}`)];
}

function start() {
  const doctor = E.flagged(state), n = state.dry.length;
  return ['start', page(`
    ${doctor ? `<div class="note"><div><h2>Talk to a doctor</h2><p class="soft">You have had two or more nights past your hard stop or with a memory gap. Your summary below can help.</p></div></div>` : ''}
    <div class="card stat"><div><h2>Dry days in total</h2>${state.dry.includes(E.dayKey(Date.now())) ? '<p class="small soft">Today is counted</p>' : ''}</div><p class="num" id="dry">${n}</p></div>
    ${fromSober()}
    <div class="group">${go('summary', 'Copy my summary')}${go('settings', 'Your details')}</div>
    <div class="stack push">
      ${btn('dry', 'Not drinking tonight', 'huge go')}
      ${btn('start', 'Start', 'huge')}
    </div>`, { title: 'Tonight' })];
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
const STATE = ['', 'Time for water', 'Over your limit', 'Blackout level', 'Blackout level'];
function numbers(n, now, hide) {
  const r = E.nightEstimate(n, now), b = E.band(r.peakC, E.levels(n));
  const rising = r.peakAt - now > MIN_SHOWN && r.peak > r.now;
  const when = E.liveDrinks(n).length && r.peakC ? (rising ? 'Around ' + time(r.peakAt) : 'At its highest now') : 'No drinks counting now';
  if (hide) return '<div class="card reading"><h2>Peak</h2><p class="num">–</p></div>';
  return `<div class="card reading l${b}">
    <div class="split"><div><h2>Peak</h2><p class="num peak">${bac(r.peakC)}</p></div>
      <div class="side"><h2>Now</h2><p class="num now-val">${bac(r.nowC)}</p></div></div>
    <p>${b ? `<span class="state">${STATE[b]}.</span> ` : ''}${when}</p>
    <p class="small soft">Estimates. Your real level can be higher.</p></div>`;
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
const undoLink = (n, now) => (E.canUndo(n, now) ? link('undo', `Undo ${E.DRINKS[E.lastDrink(n).type].name.toLowerCase()}`) : '');
const early = (n, now) => (E.canCheckinEarly(n, now) ? btn('checkin', 'Morning check-in', 'mid') : '');

function nightHome(n, now, hide) {
  const any = E.liveDrinks(n).length > 0;
  return ['night', page(`
    ${numbers(n, now, hide)}
    ${any && !hide ? current(n, now) : ''}
    ${early(n, now)}
    <div class="push"><h2 class="head">Tap first, then pick up the glass</h2>${drinkButtons()}</div>
    <div class="links">${undoLink(n, now)}${link('ate', any ? 'I just ate' : `Food: ${E.FOOD[n.food].name}`)}${E.canCancel(n) ? link('cancel-night', 'Not drinking') : ''}</div>`, { title: 'Tonight' })];
}

function done(n, now) {
  const care = n.maxBand >= E.DANGER;
  return ['done', page(`
    <h1>Done for tonight. Go home.</h1>
    ${care ? '<div class="note"><p>No more alcohol. Stay with someone. Sleep on your side with someone checking on you.</p></div>' : ''}
    ${fromSober()}
    ${numbers(n, now)}
    ${E.canFinish(n, now) || E.canFast(n, now) ? current(n, now) : ''}
    <div class="stack push">${early(n, now)}${rideButton()}${care ? btn('friend', 'Show this to a friend', 'mid') : ''}</div>
    <div class="links">${undoLink(n, now)}${link('more', 'I drank more')}</div>`)];
}

function gate(g) {
  const x = bac(g.peakC);
  const hold = `<button class="link quiet hold" data-hold="drank">I already drank it (hold for 3 seconds)</button>`;
  if (g.band === E.BIG) return ['gate-big', page(`
    <div class="mid-page"><h1 class="stop">STOP.</h1><p class="t2">This drink takes you into blackout level. Do not drink it.</p></div>
    <div class="stack">${btn('skip', 'Put it down', 'huge')}${btn('friend', 'Show this to a friend', 'second')}</div>
    <div class="links">${hold}</div>`, { cls: 'full red', sky: 'red' })];
  const links = `<div class="links">${link('drank', 'I already drank it', 'quiet')}${link('wrong', 'Wrong button', 'quiet')}</div>`;
  if (g.band === E.DANGER) return ['gate-danger', page(`
    <div class="mid-page">${octagon('#fff')}<h1>Blackout likely. No more alcohol. Stay with someone.</h1><p class="t2">This drink takes you to about ${x}.</p></div>
    <div class="stack">${btn('skip', 'Skip it', 'huge')}${btn('friend', 'Show this to a friend', 'second')}</div>${links}`, { cls: 'full red', sky: 'red' })];
  return ['gate-hard', page(`
    <div class="mid-page">${octagon('#000')}<h1>This drink takes you to about ${x}. That's over your limit.</h1></div>
    ${btn('skip', 'Skip it', 'huge')}${links}`, { cls: 'full amber', sky: 'amber' })];
}

function alert(a) { // the drink is already logged, so there is nothing left to skip
  const x = bac(a.peakC);
  if (a.band === E.BIG) return ['alert-big', page(`
    <div class="mid-page"><h1 class="stop">STOP.</h1><p class="t2">You are heading for about ${x}. That is blackout level. Do not drink any more.</p></div>
    <div class="stack">${btn('dismiss', 'Put it down', 'huge')}${btn('friend', 'Show this to a friend', 'second')}</div>`, { cls: 'full red', sky: 'red' })];
  if (a.band === E.DANGER) return ['alert-danger', page(`
    <div class="mid-page">${octagon('#fff')}<h1>Blackout likely. No more alcohol. Stay with someone.</h1><p class="t2">You are heading for about ${x}.</p></div>
    <div class="stack">${btn('dismiss', "I'm stopping", 'huge')}${btn('friend', 'Show this to a friend', 'second')}</div>`, { cls: 'full red', sky: 'red' })];
  return ['alert-hard', page(`
    <div class="mid-page">${octagon('#000')}<h1>You are heading for about ${x}. That's over your limit.</h1></div>
    ${btn('dismiss', "I'm stopping", 'huge')}`, { cls: 'full amber', sky: 'amber' })];
}

const care = () => ['care', page(`
    <div class="mid-page"><h1>Don't be alone tonight.</h1><p class="t2">Get a ride. Sleep on your side with someone checking on you.</p></div>
    <div class="stack">${rideButton('')}${btn('friend', 'Show this to a friend', 'second')}</div>
    <div class="links">${link('dismiss', 'Continue')}</div>`, { cls: 'full red', sky: 'red' })];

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
    <div class="links">${undoLink(n, now)}</div>`, {})];

const custom = () => ['custom', page(`
    <h1>Custom drink</h1>
    <form novalidate><div><div class="group">${input('ml', 'Size in ml', 'inputmode="decimal" placeholder="330"')}${input('abv', 'Strength in %', 'inputmode="decimal" placeholder="5"')}</div>
      <p class="foot">Look on the bottle. If you are not sure, go higher.</p></div></form>
    <div class="push">${btn('custom-add', "I'm starting it", 'go huge')}</div><div class="links">${link('custom-back', 'Back')}</div>`)];

const ate = (n) => ['ate', page(`
    <h1>${E.canCancel(n) ? 'Have you eaten?' : 'How full are you now?'}</h1>
    <div>${foodPick('food-close', E.canCancel(n) ? n.food : null)}
    ${E.canCancel(n) ? '' : '<p class="foot">This changes later drinks only. Your stop levels do not go up tonight.</p>'}</div>
    <div class="links push">${link('close', 'Back')}</div>`)];

const sosPage = () => ['sos', page(`
    <div class="mid-page"><h1>Call 103 now if someone:</h1>
    <div class="signs"><p class="row">can't be woken</p><p class="row">is breathing slowly</p><p class="row">vomits while passed out</p></div>
    <p class="t2">Roll them onto their side. Stay with them.</p></div>
    <a class="btn huge" href="tel:103">Call 103</a>
    <div class="links">${link('close', 'Back')}</div>`, { cls: 'full red', top: false, sky: 'red' })];

const friend = () => ['friend', page(`
    <div class="mid-page"><h1>I've had too much. Please don't give me more alcohol, stay with me and help me get home.</h1></div>
    ${rideButton()}<div class="links">${link('close', 'Back')}</div>`, { cls: 'full' })];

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
  if (!state.profile || (over?.v === 'settings' && !n)) return setup();
  if (state.awaiting) return checkin(state.awaiting);
  if (over?.v === 'summary') return summaryPage();
  if (!n) return start();
  const s = n.screen;
  if (s) return s.kind === 'begin' ? begin(n) : s.kind === 'gate' ? gate(s) : s.kind === 'alert' ? alert(s) : s.kind === 'care' ? care() : warn(s, n, now);
  if (ask && E.shouldAsk(n, now)) return since(n, now);
  if (over?.v === 'custom') return custom();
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
  document.body.dataset.sky = root.lastElementChild.dataset.sky;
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
    const wasForm = ['settings', 'checkin'].includes(over?.v);
    over = over?.back ?? null;
    if (wasForm) { form = {}; errors = {}; }
  },
  pick(el) { form[el.dataset.name] = el.dataset.value; delete errors[el.dataset.name]; },
  settings() {
    const p = state.profile;
    form = { ...p, kg: String(p.kg), m: String(p.m), age: String(p.age), ride: p.ride.replace(/^tel:/, '') };
    errors = {}; backTo('settings');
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
  drink(el, now) {
    if (el.dataset.type === 'custom') {
      const c = state.lastCustom;
      form = c ? { ml: String(c.ml), abv: String(+(c.abv * 100).toFixed(2)) } : {};
      errors = {}; over = { v: 'custom', back: over };
      return;
    }
    E.tapDrink(state, now, { type: el.dataset.type });
    lockedUntil = performance.now() + 700;
    return true;
  },
  'custom-add'(el, now) {
    const c = E.readCustom(form);
    errors = c.errors ?? {};
    if (c.errors) return;
    state.lastCustom = c; form = {}; over = over.back ?? null;
    E.tapDrink(state, now, { type: 'custom', ...c });
    return true;
  },
  'custom-back'() { form = {}; errors = {}; over = over.back ?? null; },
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
  if (!state || pointerDown || holdTimer) return;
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
  ask = true;
  pointerDown = false;
  refresh();
}
setInterval(refresh, 10000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') opened(); else holdEnd(); });
opened();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
