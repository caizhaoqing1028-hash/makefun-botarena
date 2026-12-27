// All 60 orders of a duel at a glance: as the points they brought on the arena, as the lead they led to on the replay.
import { RULES } from './lowest-valid-bid-wins.js';
import { leadAfter } from './thirty-orders-played-twice.js';
import { html, plural, SIDE, sideName } from './page-parts.js';

const PLAYINGS = [1, 2];
const pair = (points) => html`<b class="a">${points[0]}</b> : <b class="b">${points[1]}</b>`;

/**
 * A button for each order of one playing, coloured by who won it; those from `shown` on are still to come.
 * `inside` says what stands in it.
 */
function orderButtons(log, playing, current, { shown = log.steps.length, marked = null, inside }) {
  const first = (playing - 1) * RULES.orders;
  return log.steps.slice(first, first + RULES.orders).map((step, i) => {
    const index = first + i;
    const open = index < shown;
    const won = step.winner === null ? 'nobody won it' : `${sideName(log, step.winner)} won it for +${step.profit}`;
    const label = `Round ${playing}, order ${step.order}: ${plural(step.size, 'unit')}, ceiling ${step.ceiling}${open ? `, ${won}, total ${step.totalAfter.join(' to ')}` : ''}`;
    return html`<button class="cell ${open ? SIDE[step.winner] ?? 'nobody' : 'later'}${index === current ? ' now' : ''}${index === marked ? ' marked' : ''}" data-step="${index}" title="${label}" aria-label="${label}"${index === current ? html` aria-current="step"` : ''}>${inside(step, index, open)}</button>`;
  });
}

/** What every order brought and to whom: a row adds up to its playing's score, and the two rows to the total. */
export function pointsByOrder(log, current, shown) {
  const inside = (step, index, open) => open && (step.winner === null ? '–' : step.profit);
  return html`<div class="strip" role="group" aria-label="The points won on all 60 orders">${PLAYINGS.map((playing) => {
    const last = log.steps[Math.min(shown, playing * RULES.orders) - 1];
    return html`<p class="strip-name"><b>Round ${playing}</b> Seat 1: ${sideName(log, playing - 1)}</p>
      <div class="cells">${orderButtons(log, playing, current, { shown, inside })}</div>
      <p class="strip-points" title="Points in round ${playing}">${last?.playing === playing && pair(last.scoreAfter)}</p>`;
  })}
    <p class="strip-name">Points won per order</p>
    <p class="cells numbers" aria-hidden="true">${Array.from({ length: RULES.orders }, (_, i) => html`<span${i + 1 === log.steps[current]?.order ? html` class="now"` : ''}>${i + 1}</span>`)}</p>
    <p class="strip-points total" title="Points in the whole duel">${pair(log.steps[shown - 1]?.totalAfter ?? [0, 0])}</p></div>`;
}

/**
 * The lead after each of the 60 orders: above the level side A is ahead, below it side B, each in its colour. `other` is what playOutChange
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
  const numbered = (step, index) => index === current && step.order;
  const fill = `${line(leads, 0)}V${height(0)}H0Z`;
  const ends = [{ name: 'As played', total: log.total }];
  if (other) ends.splice(other.leads.at(-1) < leads.at(-1) ? 1 : 0, 0, { name: `With ${other.bid}`, total: (other.after ?? other).total, side: SIDE[other.side] });
  return html`<div class="lead-chart" role="group" aria-label="The lead over all 60 orders">
    <svg class="lead" viewBox="0 0 ${log.steps.length} 100" preserveAspectRatio="none" aria-hidden="true">
      <rect class="here" x="${current}" width="1" height="100"/>
      <clipPath id="above"><rect width="${log.steps.length}" height="${height(0)}"/></clipPath><clipPath id="below"><rect y="${height(0)}" width="${log.steps.length}" height="100"/></clipPath>
      <path class="fill a" clip-path="url(#above)" d="${fill}"/><path class="fill b" clip-path="url(#below)" d="${fill}"/>
      ${other && html`<path class="gap ${SIDE[other.side]}" d="${gap()}"/>`}
      <path class="level" d="M0 ${height(0)}H${log.steps.length}M${RULES.orders} 0V100"/>
      ${other && html`<path class="apart ${SIDE[other.side]}" d="${line(other.leads, other.step)}"/>`}
      <path class="line" d="${line(leads, 0)}"/>
    </svg>
    <p class="axis">${[0, 1].map((side) => html`<b class="${SIDE[side]}"><span>${sideName(log, side)}</span> ahead</b>`)}</p>
    <div class="band">${PLAYINGS.map((playing) => orderButtons(log, playing, current, { marked, inside: numbered }))}</div>
    <p class="halves">${PLAYINGS.map((playing) => html`<span class="${clearOf([current, marked], playing)}" title="${sideName(log, playing - 1)} in seat 1">Round ${playing}</span>`)}</p>
    <div class="ends"><h2>Final score</h2>${ends.map(({ name, total, side }) => html`<p class="${side ?? 'played'}">${name} <span>${pair(total)}</span></p>`)}</div>
  </div>`;
}

/** Where "Round 1" stands under its half of the lead: clear of the current order's number and of the turning point's mark. */
function clearOf(steps, playing) {
  const first = (playing - 1) * RULES.orders;
  const taken = (from, to) => steps.some((step) => step !== null && step >= first + from && step < first + to);
  if (!taken(0, 12)) return '';
  return taken(18, RULES.orders) ? 'nowhere' : 'aside';
}
