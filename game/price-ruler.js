// The picture that settles an order: a ruler in points. The order's crates lie on it, 3 points each, so they end
// exactly at the cost. The ceiling is a post. A bid is a flag, and the winner's profit is the row of tiles up to its flag.
import { RULES, costOf } from './sealed-bid-rules.js';
import { crate, html, sideName, SIDE } from './page-parts.js';

const POINT = 40;
const LEFT = 40;
const END = RULES.ceiling[1];
const WIDTH = LEFT + END * POINT + LEFT;
const at = (points) => LEFT + points * POINT;

// Two sizes of the same drawing: the arena's, and a larger-lettered one for the replay.
const NORMAL = { flag: 42, type: 29, caption: 27, tick: 25, key: 34, sum: 44, top: 86, tall: 72 };
const LARGE = { flag: 54, type: 42, caption: 36, tick: 30, key: 42, sum: 50, top: 108, tall: 78 };

const REASONS = { 'not-above-cost': 'not above cost', 'over-ceiling': 'over the ceiling', 'no-capacity': 'not enough capacity', 'not-whole': 'not a whole number' };
export const reasonFor = (check) => REASONS[check];

let pen;
function widthOf(text, size) {
  pen ??= document.createElement('canvas').getContext('2d');
  pen.font = `700 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return pen.measureText(text).width;
}

/** Draw one order. `sealed` hides the bids; `ghost` is { side, bid, text } for a bid that was not made. */
export function priceRuler(log, step, { sealed = false, ghost = null, large = false } = {}) {
  const look = large ? LARGE : NORMAL;
  const cost = costOf(step.size);
  const axis = look.top + look.tall;
  const below = axis + look.key + 12;
  const height = below + look.flag + 2;
  const won = !sealed && step.winner !== null;
  const flags = sealed ? [] : [0, 1].filter((side) => step.bids[side] !== null).map((side) => bidFlag(log, step, side));
  if (ghost) flags.push({ ...ghost, short: `${ghost.bid}`, state: 'ghost' });
  const crossed = flags.filter((flag) => flag.side === 1).map((flag) => flag.bid);
  const keys = [cost, step.ceiling];
  const ticks = Array.from({ length: END + 1 }, (_, n) => n).filter((n) => !crossed.includes(n) && (keys.includes(n) || (n % 3 === 0 && keys.every((key) => Math.abs(n - key) > 1))));
  const postOnRight = step.ceiling > 23;
  return html`<svg class="ruler" viewBox="0 0 ${WIDTH} ${height}" role="img" aria-label="${describe(log, step, sealed)}">
    <defs><pattern id="over" width="16" height="16" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#cfd7d3"/><rect width="7" height="16" fill="#b4bfba"/></pattern>
    <pattern id="post" width="10" height="20" patternUnits="userSpaceOnUse"><rect width="10" height="20" fill="#16211e"/><rect width="10" height="10" fill="#ffc400"/></pattern></defs>
    <rect x="${at(0)}" y="${look.top}" width="${END * POINT}" height="${look.tall}" fill="#fff"/>
    <rect x="${at(step.ceiling)}" y="${look.top}" width="${(END - step.ceiling) * POINT}" height="${look.tall}" fill="url(#over)"/>
    ${Array.from({ length: step.size }, (_, unit) => crate(at(unit * 3) + 2, look.top + 3, POINT * 3 - 4, look.tall - 4, '3'))}
    ${won && profitTiles(step, cost, look, axis)}
    <rect x="${at(step.ceiling) - 5}" y="${look.top - 12}" width="10" height="${look.tall + 12}" fill="url(#post)" stroke="#16211e" stroke-width="2"/>
    <rect x="${at(0) - 1.5}" y="${axis}" width="${END * POINT + 3}" height="5" fill="#16211e"/>
    ${Array.from({ length: END + 1 }, (_, n) => html`<rect x="${at(n) - 1.5}" y="${axis}" width="3" height="${n % 3 === 0 ? 15 : 10}" fill="#16211e"/>`)}
    ${ticks.map((n) => html`<text class="tick${keys.includes(n) ? ' key' : ''}" x="${at(n)}" y="${axis + look.key + 6}" font-size="${keys.includes(n) ? look.key : look.tick}" text-anchor="middle">${n}</text>`)}
    ${[0, 1].map((side) => hang(flags.filter((flag) => flag.side === side), look).map((flag) => drawFlag(flag, look, axis, below)))}
    <text class="caption" x="${at(0)}" y="${look.top - 12}" font-size="${look.caption}">Cost ${step.size} × ${RULES.costPerUnit} = ${cost}</text>
    <text class="caption" x="${at(step.ceiling) + (postOnRight ? -14 : 14)}" y="${look.top - 12}" font-size="${look.caption}" text-anchor="${postOnRight ? 'end' : 'start'}">Ceiling ${step.ceiling}</text>
  </svg>`;
}

/** One green tile for every point earned, with the sum written over them where it fits. */
function profitTiles(step, cost, look, axis) {
  const bid = step.bids[step.winner];
  const room = step.profit * POINT;
  const long = `${bid} − ${cost} = ${step.profit}`;
  const sum = widthOf(long, look.sum) + 50 < room ? long : `+${step.profit}`;
  const plate = Math.min(room - 3, widthOf(sum, look.sum) + 26);
  const middle = at(cost + step.profit / 2);
  return html`${Array.from({ length: step.profit }, (_, n) => html`<rect class="profit" x="${at(cost + n) + 1.5}" y="${look.top + 3}" width="${POINT - 3}" height="${look.tall - 4}" rx="3"/>`)}
    <rect class="profit" x="${middle - plate / 2}" y="${look.top + 3}" width="${plate}" height="${look.tall - 4}" rx="3"/>
    <text class="sum" x="${middle}" y="${axis - look.tall / 2 + look.sum * 0.34}" font-size="${look.sum}" text-anchor="middle">${sum}</text>`;
}

function bidFlag(log, step, side) {
  const bid = step.bids[side];
  const wins = step.winner === side;
  const reason = reasonFor(step.checks[side]);
  return { side, bid, state: wins ? 'wins' : 'loses', short: `${bid}`, text: `${sideName(log, side)} ${bid}${wins ? ' wins' : reason ? `: ${reason}` : ''}` };
}

/**
 * Two flags on one edge of the ruler must not cover each other: the lower bid's cloth goes left of its pole and the
 * higher one's goes right. A cloth with no space for its words keeps just its number.
 */
function hang(flags, look) {
  const reach = (flag, text) => widthOf(text, look.type) + 26;
  const sorted = flags.map((flag) => ({ ...flag, x: at(Math.min(Math.max(flag.bid, 0), END)) })).sort((p, q) => p.bid - q.bid);
  return sorted.map((flag, i) => {
    const fits = { left: flag.x - reach(flag, flag.text) > -LEFT, right: flag.x + reach(flag, flag.text) < WIDTH + LEFT };
    const left = sorted.length > 1 ? i === 0 : !fits.right;
    const text = sorted.length > 1 && !fits[left ? 'left' : 'right'] ? flag.short : flag.text;
    return { ...flag, left, text, width: reach(flag, text) };
  });
}

/** Bot A's flags stand above the ruler, next to its lane; bot B's hang below it, next to theirs. */
function drawFlag({ side, x, text, state, left, width }, look, axis, below) {
  const above = side === 0;
  const y = above ? 2 : below;
  return html`<g class="flag ${SIDE[side]} ${state}">
    <rect class="pole" x="${x - 3}" y="${above ? y : look.top}" width="6" height="${above ? axis - y : below - look.top + look.flag}"/>
    <rect class="cloth" x="${left ? x + 3 - width : x - 3}" y="${y}" width="${width}" height="${look.flag}" rx="4"/>
    <text x="${left ? x + 3 - width / 2 : x - 3 + width / 2}" y="${y + look.flag / 2 + look.type * 0.35}" font-size="${look.type}" text-anchor="middle">${text}</text>
  </g>`;
}

function describe(log, step, sealed) {
  const order = `Order of ${step.size} units: cost ${costOf(step.size)}, ceiling ${step.ceiling}.`;
  if (sealed) return `${order} Both bids are still sealed.`;
  const bids = [0, 1].map((side) => `${sideName(log, side)} ${step.bids[side] === null ? 'passes' : `bids ${step.bids[side]}`}`).join(', ');
  return `${order} ${bids}. ${step.winner === null ? 'Nobody wins it.' : `${sideName(log, step.winner)} wins it for ${step.profit} points.`}`;
}
