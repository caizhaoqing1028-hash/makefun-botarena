// All 60 orders of a duel at a glance: as stacks of boxes on the arena, as the lead they led to on the replay.
import { RULES } from './lowest-valid-bid-wins.js';
import { leadAfter } from './thirty-orders-played-twice.js';
import { html, plural, SIDE, sideName } from './page-parts.js';

const PLAYINGS = [1, 2];
const NOTES = ['1 box = 1 unit, grey: nobody won', 'The same orders, seats swapped'];
const pair = (points) => html`<b class="a">${points[0]}</b> : <b class="b">${points[1]}</b>`;

/**
 * A button for each order of one playing, coloured by who won it; those from `shown` on are still to come.
 * The orders in `numbers` carry their number, and so does the `current` one.
 */
function orderButtons(log, playing, current, { shown = log.steps.length, marked = null, numbers }) {
  const first = (playing - 1) * RULES.orders;
  return log.steps.slice(first, first + RULES.orders).map((step, i) => {
    const index = first + i;
    const open = index < shown;
    const won = step.winner === null ? 'nobody won it' : `${sideName(log, step.winner)} won it for +${step.profit}`;
    const label = `Playing ${playing}, order ${step.order}: ${plural(step.size, 'unit')}, ceiling ${step.ceiling}${open ? `, ${won}, total ${step.totalAfter.join(' to ')}` : ''}`;
    const crowded = [current, marked].some((one) => one !== null && Math.abs(index - one) <= 1);
    const numbered = index === current || (numbers.includes(step.order) && !crowded);
    return html`<button class="cell ${open ? SIDE[step.winner] ?? 'nobody' : 'later'}${index === current ? ' now' : ''}${index === marked ? ' marked' : ''}" style="--n:${step.size}" data-step="${index}" title="${label}" aria-label="${label}"${index === current ? html` aria-current="step"` : ''}>${numbered && step.order}</button>`;
  });
}

/** An order is a stack, a box a unit. The same orders come twice, so the two halves stand alike. */
export function orderStacks(log, current, shown) {
  return html`<div class="strip" role="group" aria-label="All 60 orders">${PLAYINGS.map((playing) => {
    const last = log.steps[Math.min(shown, playing * RULES.orders) - 1];
    return html`<div class="strip-playing"><p class="strip-name"><b>Playing ${playing}</b> ${sideName(log, playing - 1)} in seat 1<span>${NOTES[playing - 1]}</span></p>
      <p class="strip-points" title="Points in playing ${playing}">${last?.playing === playing && pair(last.scoreAfter)}</p>
      <div class="stacks">${orderButtons(log, playing, current, { shown, numbers: [5, 10, 15, 20, 25, 30] })}</div></div>`;
  })}</div>`;
}

/**
 * The lead after each of the 60 orders: above the level side A is ahead, below it side B. `other` is what playOutChange
 * found: with one bid changed the lead leaves the line at `other.step` and runs on dashed, and the gap between them fills.
 * `marked` points at the turning point.
 */
export function leadChart(log, current, { marked = null, other = null } = {}) {
  const leads = log.steps.map(leadAfter);
  const every = [...leads, ...(other?.leads ?? [])];
  const [top, bottom] = [Math.max(4, ...every), Math.min(-4, ...every)];
  const height = (lead) => (((top - lead) / (top - bottom)) * 100).toFixed(2);
  const line = (list, from) => list.reduce((path, lead, i) => `${path}V${height(lead)}H${from + i + 1}`, `M${from} ${height(leads[from - 1] ?? 0)}`);
  const gap = () => `${line(other.leads, other.step)}${leads.slice(other.step).reduceRight((path, lead, i) => `${path}V${height(lead)}H${other.step + i}`, '')}Z`;
  const ends = [{ name: 'As played', total: log.total }];
  if (other) ends.splice(other.leads.at(-1) < leads.at(-1) ? 1 : 0, 0, { name: `With ${other.bid}`, total: (other.after ?? other).total, side: SIDE[other.side] });
  return html`<div class="lead-chart" role="group" aria-label="The lead over all 60 orders">
    <svg class="lead" viewBox="0 0 ${log.steps.length} 100" preserveAspectRatio="none" aria-hidden="true">
      <rect class="here" x="${current}" width="1" height="100"/>
      <path class="fill" d="${line(leads, 0)}V${height(0)}H0Z"/>
      ${other && html`<path class="gap ${SIDE[other.side]}" d="${gap()}"/>`}
      <path class="level" d="M0 ${height(0)}H${log.steps.length}M${RULES.orders} 0V100"/>
      ${other && html`<path class="apart ${SIDE[other.side]}" d="${line(other.leads, other.step)}"/>`}
      <path class="line" d="${line(leads, 0)}"/>
    </svg>
    <p class="axis a">${sideName(log, 0)}'s lead</p>
    <div class="band">${PLAYINGS.map((playing) => orderButtons(log, playing, current, { marked, numbers: [10, 20] }))}</div>
    <p class="halves">${PLAYINGS.map((playing) => html`<span title="${sideName(log, playing - 1)} in seat 1">Playing ${playing}</span>`)}</p>
    <div class="ends">${ends.map(({ name, total, side }) => html`<p class="${side ?? 'played'}">${name} <span>${pair(total)}</span></p>`)}</div>
  </div>`;
}
