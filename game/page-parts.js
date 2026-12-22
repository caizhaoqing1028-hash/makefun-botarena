// Small pieces every screen shares: safe HTML templates, the crates in a truck, the order strip, icons.
import { RULES } from './sealed-bid-rules.js';
import { botLabel } from './built-in-bots.js';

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

export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
export const sideName = (log, side) => botLabel(log.bots[side]);
export const SIDE = ['a', 'b'];

/** A side's capacity and its score at an order: the number, or the sum that changed it when it `won`. */
export const capacitySum = (step, side, won) => (won ? html`${step.capacityBefore[side]} <i>−</i> ${step.size} <i>=</i> ${step.capacityAfter[side]}` : step.capacityBefore[side]);
export const scoreSum = (step, side, won) => {
  const before = step.totalAfter[side] - (step.winner === side ? step.profit : 0);
  return won ? html`${before} <i>+</i> ${step.profit} <i>=</i> ${step.totalAfter[side]}` : before;
};

const FACES = ['sprint', 'marge', 'falke', 'taktik-1', 'taktik-2', 'zufall'];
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

/** Both playings as two rows of 30 orders, coloured by winner, with the points each playing gave. Orders past `shown` are blank. */
export function orderStrip(log, current, shown = log.steps.length, marks = {}) {
  const rows = [1, 2].map((playing) => {
    const cells = log.steps.slice((playing - 1) * RULES.orders, playing * RULES.orders).map((step, i) => {
      const index = (playing - 1) * RULES.orders + i;
      const open = index < shown;
      const who = !open ? 'later' : step.winner === null ? 'nobody' : SIDE[step.winner];
      const label = `Playing ${playing}, order ${step.order}: ${plural(step.size, 'unit')}, ceiling ${step.ceiling}${open ? `, ${step.winner === null ? 'nobody won it' : `${sideName(log, step.winner)} won it for +${step.profit}`}` : ''}`;
      return html`<button class="cell ${who}${index === current ? ' now' : ''}${marks[index] ? ' marked' : ''}" data-step="${index}" title="${label}" aria-label="${label}"${index === current ? html` aria-current="step"` : ''}>${step.size}</button>`;
    });
    const seatOne = sideName(log, playing === 1 ? 0 : 1);
    const last = log.steps[Math.min(shown, playing * RULES.orders) - 1];
    const points = last?.playing === playing ? last.scoreAfter : null;
    return html`<div class="strip-row"><span class="strip-name">Playing ${playing}<small>${seatOne} in seat 1</small></span><div class="cells">${cells}</div>
      <span class="strip-points">${points && [0, 1].map((side) => html`<b class="${SIDE[side]}" title="Points for ${sideName(log, side)} in playing ${playing}">${points[side]}</b>${side === 0 && ':'}`)}</span></div>`;
  });
  return html`<div class="strip" role="group" aria-label="All 60 orders">${rows}</div>`;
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
