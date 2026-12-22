// Small pieces every screen shares: safe HTML templates, the crates, the trucks, the order strip.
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

/** One unit of an order: a carton that costs 3 points, drawn `width` by `height` at x, y. */
export function crate(x, y, width, height, label = '') {
  const tape = width * 0.2;
  return html`<g class="crate" transform="translate(${x} ${y})">
    <rect width="${width}" height="${height}" rx="3" fill="#dfa557"/>
    <rect width="${width}" height="${height * 0.2}" rx="3" fill="#eab96f"/>
    <rect x="${(width - tape) / 2}" width="${tape}" height="${height}" fill="#f6dfb4"/>
    <rect width="${width}" height="${height}" rx="3" fill="none" stroke="#7a4d14" stroke-width="2.5"/>
    ${label && html`<text x="${width / 2}" y="${height * 0.72}" text-anchor="middle" font-size="${height * 0.52}" font-weight="700" fill="#5c380b">${label}</text>`}
  </g>`;
}

const COLUMNS = 8;
const SLOT = 26;

/**
 * The hold of a bot's truck: 24 slots, the crates it already carries, stacked from the floor up, and the ones this order
 * just added. `before` and `after` are capacity left, so the free slots always count up to the number beside them.
 */
export function hold(before, after) {
  const rows = RULES.capacity / COLUMNS;
  const slots = Array.from({ length: RULES.capacity }, (_, index) => {
    const x = 1.5 + (index % COLUMNS) * SLOT;
    const y = 1.5 + (rows - 1 - Math.floor(index / COLUMNS)) * SLOT;
    if (index < RULES.capacity - before) return crate(x, y, SLOT - 3, SLOT - 3);
    if (index < RULES.capacity - after) return html`${crate(x, y, SLOT - 3, SLOT - 3)}<rect class="fresh" x="${x}" y="${y}" width="${SLOT - 3}" height="${SLOT - 3}" rx="3"/>`;
    return html`<rect class="slot" x="${x}" y="${y}" width="${SLOT - 3}" height="${SLOT - 3}" rx="3"/>`;
  });
  return html`<svg class="hold" viewBox="0 0 ${COLUMNS * SLOT} ${rows * SLOT}" role="img" aria-label="${after} of ${RULES.capacity} capacity units left">${slots}</svg>`;
}

const wheel = (x, y) => html`<circle cx="${x}" cy="${y}" r="15" fill="#16211e"/><circle cx="${x}" cy="${y}" r="7" fill="#c9d3cf"/><circle cx="${x}" cy="${y}" r="2.2" fill="#16211e"/>`;

/** So many wheels in a row, to stand a trailer on. */
export const wheels = (count) => html`<svg class="wheels" viewBox="0 0 ${count * 34} 30" style="--count:${count}" aria-hidden="true">${Array.from({ length: count }, (_, i) => wheel(17 + i * 34, 15))}</svg>`;

/** The cab at the front of a bot's truck, painted in the colour of its side. */
export const cab = () => html`<svg class="cab" viewBox="0 0 104 116" aria-hidden="true">
  <path d="M0 74h16v12H0z" fill="#16211e"/>
  <path class="body" d="M10 88V9q0-7 7-7h22q18 1 27 14l16 28q14 3 16 15v29z"/>
  <path d="M43 20h16q5 0 8 5l11 21H43z" fill="#eaf2f4"/><path d="M50 46l9-26h6L56 46z" fill="#fff"/>
  <path d="M36 12v68M43 54h14" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
  <path d="M91 60h7v9H88z" fill="#ffe08a"/><path d="M70 78h31v12H70z" fill="#16211e"/>
  <path d="M37 90a20 20 0 0 1 40 0z" fill="#16211e"/>${wheel(57, 100)}
</svg>`;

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
};
export const icon = (name) => html`<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

/** Save text as a file, with no server involved. */
export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
