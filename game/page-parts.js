// Small pieces every screen shares: safe HTML templates, the crates in a truck, the order strip, icons.
import { RULES } from './lowest-valid-bid-wins.js';
import { leadAfter } from './thirty-orders-played-twice.js';
import { botLabel } from './ten-built-in-bots.js';

const SAFE = Symbol('markup');
const escapeText = (text) => String(text).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const show = (value) => (Array.isArray(value) ? value.map(show).join('') : value?.[SAFE] ?? (value === null || value === undefined || value === false ? '' : escapeText(value)));

/** html`…` escapes every value put into it, except what another html`…` made. */
export const html = (strings, ...values) => {
  const text = strings.reduce((out, part, i) => out + part + (i < values.length ? show(values[i]) : ''), '');
  return { [SAFE]: text, toString: () => text };
};

/** Put markup into an element, only when it changed, so focus and scrolling survive. */
export function paint(element, markup) {
  const text = show(markup);
  if (element.__painted === text) return;
  element.__painted = text;
  element.innerHTML = text;
}

export const grouped = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
export const plural = (count, one, many = `${one}s`) => `${grouped(count)} ${count === 1 ? one : many}`;
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
export const sideName = (log, side) => botLabel(log.bots[side]);
export const SIDE = ['a', 'b'];

/** A side's capacity and its score at an order: the number, or the sum that changed it when it `won`. */
export const capacitySum = (step, side, won) => (won ? html`${step.capacityBefore[side]} <i>−</i> ${step.size} <i>=</i> ${step.capacityAfter[side]}` : step.capacityBefore[side]);
export const scoreSum = (step, side, won) => {
  const before = step.totalAfter[side] - (step.winner === side ? step.profit : 0);
  return won ? html`${before} <i>+</i> ${step.profit} <i>=</i> ${step.totalAfter[side]}` : before;
};

const FACES = ['sprint', 'marge', 'falke', 'pegel', 'krume', 'mitte', 'nachzug', 'taktik-1', 'taktik-2', 'zufall'];
/** A bot's face. One without a picture, such as every bot somebody typed in, is a carton with a face drawn on it. */
export const portrait = ({ id }) => html`<img class="portrait" src="art/bot-${FACES.includes(id) ? id : 'mine'}.webp" alt="">`;

const COLUMNS = RULES.capacity / 2;
const CARTON = 24;

/**
 * What a bot's truck carries: 24 places, two high. `before` and `after` are capacity left, so the empty places always
 * count up to the number beside them; the crates this order just added are ringed. Loading starts behind the cab.
 */
export function cargo(before, after, cabOnRight) {
  const places = Array.from({ length: RULES.capacity }, (_, index) => {
    const column = Math.floor(index / 2);
    const x = (cabOnRight ? COLUMNS - 1 - column : column) * CARTON;
    const y = index % 2 === 0 ? CARTON : 0;
    if (index >= RULES.capacity - after) return html`<rect class="place" x="${x + 2}" y="${y + 6}" width="${CARTON - 4}" height="${CARTON - 4}" rx="2"/>`;
    const crate = html`<image href="art/carton.webp" x="${x - 2}" y="${y - 2}" width="28" height="30"/>`;
    const loaded = RULES.capacity - before;
    return index < loaded ? crate : html`<g class="fresh" style="--n:${index - loaded}">${crate}<rect x="${x + 1.5}" y="${y + 4.5}" width="${CARTON - 3}" height="${CARTON - 3}" rx="2"/></g>`;
  });
  return html`<svg class="cargo" viewBox="0 0 ${COLUMNS * CARTON} ${2 * CARTON + 4}" role="img" aria-label="${after} of ${RULES.capacity} capacity units left">${places}</svg>`;
}

const STRIP_LEGEND = ['Line: the lead. Number: units', 'Colour: who won, grey: nobody'];

/**
 * All 60 orders in a row, coloured by winner, under the lead they led to: above the line side A is ahead, below it side B.
 * Orders from `shown` on are blank. `marked` underlines an order. `other` is what playOutChange found: with one bid
 * changed the lead leaves the line at `other.step` and runs on dashed.
 */
export function orderStrip(log, current, { shown = log.steps.length, marked = null, other = null } = {}) {
  const leads = [...log.steps.map(leadAfter), ...(other?.leads ?? [])];
  const scale = { top: Math.max(4, ...leads), bottom: Math.min(-4, ...leads) };
  const playings = [1, 2].map((playing) => {
    const first = (playing - 1) * RULES.orders;
    const steps = log.steps.slice(first, first + RULES.orders);
    const cells = steps.map((step, i) => {
      const index = first + i;
      const open = index < shown;
      const who = !open ? 'later' : step.winner === null ? 'nobody' : SIDE[step.winner];
      const label = `Playing ${playing}, order ${step.order}: ${plural(step.size, 'unit')}, ceiling ${step.ceiling}${open ? `, ${step.winner === null ? 'nobody won it' : `${sideName(log, step.winner)} won it for +${step.profit}`}, total ${step.totalAfter.join(' to ')}` : ''}`;
      return html`<button class="cell ${who}${index === current ? ' now' : ''}${index === marked ? ' marked' : ''}" data-step="${index}" title="${label}" aria-label="${label}"${index === current ? html` aria-current="step"` : ''}>${step.size}</button>`;
    });
    const points = log.steps[Math.min(shown, first + RULES.orders) - 1];
    const changed = other?.step >= first && other.step < first + RULES.orders;
    return html`<div class="strip-playing"><p class="strip-name"><b>Playing ${playing}</b> ${sideName(log, playing === 1 ? 0 : 1)} in seat 1<span class="${changed ? SIDE[other.side] : ''}">${changed ? `Dashed: the lead with ${other.bid}` : STRIP_LEGEND[playing - 1]}</span></p>
      <p class="strip-points">${points?.playing === playing && [0, 1].map((side) => html`<b class="${SIDE[side]}" title="Points for ${sideName(log, side)} in playing ${playing}">${points.scoreAfter[side]}</b>${side === 0 && ' : '}`)}</p>
      ${leadLine(log, other, first, shown, scale)}<div class="cells">${cells}</div></div>`;
  });
  return html`<div class="strip" role="group" aria-label="All 60 orders">${playings}</div>`;
}

/** The lead after each order of one playing, one step wide an order, so it stands over that order's cell. */
function leadLine(log, other, first, shown, { top, bottom }) {
  const height = (lead) => (((top - lead) / (top - bottom)) * 100).toFixed(2);
  const steps = (leads, from, before) => leads.reduce((path, lead, i) => `${path}V${height(lead)}H${from + i + 1}`, `M${from} ${height(before)}`);
  const before = (index) => (index === 0 ? 0 : leadAfter(log.steps[index - 1]));
  const end = first + RULES.orders;
  const leads = log.steps.slice(first, Math.min(shown, end)).map(leadAfter);
  const from = other ? Math.max(first, other.step) : end;
  const apart = other?.leads.slice(from - other.step, Math.max(0, end - other.step)) ?? [];
  const start = from === other?.step ? before(from) : other?.leads[from - other.step - 1];
  return html`<svg class="lead" viewBox="0 0 ${RULES.orders} 100" preserveAspectRatio="none" aria-hidden="true">
    ${leads.map((lead, i) => html`<rect class="${lead > 0 ? 'a' : 'b'}" x="${i}" y="${height(Math.max(lead, 0))}" width="1.02" height="${(Math.abs(lead) / (top - bottom)) * 100}"/>`)}
    <path class="level" d="M0 ${height(0)}H${RULES.orders}"/>
    ${apart.length > 0 && html`<path class="apart ${SIDE[other.side]}" d="${steps(apart, from - first, start)}"/>`}
    ${leads.length > 0 && html`<path class="line" d="${steps(leads, 0, before(first))}"/>`}
  </svg>`;
}

const ICONS = {
  first: 'M5 4v16M20 4 9 12l11 8z',
  back: 'M17 4 6 12l11 8z',
  play: 'M7 4l12 8-12 8z',
  pause: 'M7 4v16M17 4v16',
  next: 'M7 4l11 8-11 8z',
  last: 'M19 4v16M4 4l11 8-11 8z',
  to: 'M2 12h18M13 5l7 7-7 7',
  tick: 'M3 13l6 6L21 5',
  cross: 'M5 5l14 14M19 5L5 19',
};
export const icon = (name) => html`<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

/** Save text as a file, with no server involved. */
export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
