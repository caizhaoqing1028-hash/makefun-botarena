// The picture that settles an order: a rule marked in points. The order's crates stand on it, 3 points each, so they end
// exactly at the cost. The ceiling is a post. A bid is a flag, and the winner's profit is the row of blocks up to its flag.
import { RULES, costOf } from './lowest-valid-bid-wins.js';
import { html, sideName, SIDE } from './page-parts.js';

const POINT = 40;
const LEFT = 40;
const END = RULES.ceiling[1];
const WIDTH = LEFT + END * POINT + LEFT;
const at = (points) => LEFT + points * POINT;
const CRATE = 69; // how high a crate's front is drawn, and a block's

// Two sizes of lettering on the same picture: the arena draws it half as wide as the replay, whose flags hang on both sides.
const SMALL = { flag: 70, gap: 4, type: 60, tick: 42, key: 62, word: 46, sum: 62, both: false, calm: true };
const LARGE = { flag: 50, gap: 11, type: 40, tick: 28, key: 40, word: 29, sum: 50, both: true };

const REASONS = { 'not-above-cost': 'not above cost', 'over-ceiling': 'over the ceiling', 'no-capacity': 'not enough capacity', 'not-whole': 'not a whole number' };
export const reasonFor = (check) => REASONS[check];

let pen;
export function widthOf(text, size) {
  pen ??= document.createElement('canvas').getContext('2d');
  pen.font = `700 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return pen.measureText(text).width;
}

const picture = (name, x, y, width, height, n = 0) => html`<image class="${name}" style="--n:${n}" href="art/${name}.webp" x="${x}" y="${y}" width="${width}" height="${height}"/>`;

/** Draw one order. `sealed` hides the bids; `ghost` is { side, bid, text } for a bid that was not made. */
export function priceRuler(log, step, { sealed = false, ghost = null, small = false } = {}) {
  const look = small ? SMALL : LARGE;
  const cost = costOf(step.size);
  const top = look.flag + look.gap + CRATE; // the upper front edge of the rule: everything stands on it
  const below = top + 55;
  const height = look.both ? below + look.flag + 2 : top + 53;
  const flags = sealed ? [] : [0, 1].filter((side) => step.bids[side] !== null).map((side) => bidFlag(log, step, side, small));
  if (ghost) flags.push({ ...ghost, short: `${ghost.bid}`, state: 'ghost' });
  const rows = look.both ? [0, 1].map((side) => flags.filter((flag) => flag.side === side)) : [flags];
  return html`<svg class="ruler" viewBox="0 0 ${WIDTH} ${height}" role="img" aria-label="${describe(log, step, sealed)}">
    ${picture('rule', -10, top - 22.8, 1220, 84)}
    <rect class="over" x="${at(step.ceiling)}" y="${top}" width="${WIDTH - at(step.ceiling)}" height="49"/>
    ${numbers(cost, step.ceiling, look, top, look.both ? flags.filter((flag) => flag.side === 1).map((flag) => flag.bid) : [])}
    ${Array.from({ length: step.size }, (_, unit) => html`${picture('crate', at(unit * 3) - 3, top - 87, 126, 90)}${!look.calm && html`<text class="price" x="${at(unit * 3 + 1.5)}" y="${top - 20}" font-size="40" text-anchor="middle">${RULES.costPerUnit}</text>`}`)}
    ${!sealed && step.winner !== null && profitBlocks(step, cost, look, top)}
    ${picture('post', at(step.ceiling) - 15, top - 87, 30, 90)}
    ${rows.map((row, side) => hang(row, look).map((flag) => drawFlag(flag, look, side === 1 ? { cloth: below, from: top - CRATE - 14, to: below + look.flag } : { cloth: 2, from: 2, to: top })))}
  </svg>`;
}

/**
 * The numbers printed on the rule. Cost and ceiling are written out, the lower of the two with its words on the left and,
 * where they are close, the higher one with its words on the right. Any other number that would touch them is left off.
 */
function numbers(cost, ceiling, look, top, crossed) {
  const y = top + 41;
  const taken = crossed.map((n) => [at(n) - 14, at(n) + 14]);
  const print = (n, x, before, after) => {
    const half = widthOf(`${n}`, look.key) / 2;
    taken.push([x - half - (before ? widthOf(before, look.word) + 9 : 0), x + half + (after ? widthOf(after, look.word) + 9 : 0)]);
    return html`${before && html`<text class="word" x="${x - half - 9}" y="${y - 1}" font-size="${look.word}" text-anchor="end">${before}</text>`}
      <text class="key" x="${x}" y="${y}" font-size="${look.key}" text-anchor="middle">${n}</text>
      ${after && html`<text class="word" x="${x + half + 9}" y="${y - 1}" font-size="${look.word}">${after}</text>`}`;
  };
  const sum = `${cost / RULES.costPerUnit} × ${RULES.costPerUnit}`;
  const named = widthOf(`Cost ${sum} =`, look.word) < at(cost) - 28 ? `Cost ${sum} =` : `${sum} =`;
  const lean = Math.abs(ceiling - cost) === 1 ? 8 : 0; // neighbours lean apart
  const written = ceiling === cost ? [print(cost, at(cost), named, 'Ceiling')]
    : ceiling < cost ? [print(ceiling, at(ceiling) - lean, 'Ceiling', ''), print(cost, at(cost) + lean, '', `= ${sum} cost`)]
    : [print(cost, at(cost) - lean, named, ''), at(ceiling) - at(cost) < 190 && ceiling < END - 2 ? print(ceiling, at(ceiling) + lean, '', 'Ceiling') : print(ceiling, at(ceiling), 'Ceiling', '')];
  const ticks = Array.from({ length: END + 1 }, (_, n) => n).filter((n) => n % 3 === 0 && taken.every(([from, to]) => at(n) + look.tick * 0.65 < from || at(n) - look.tick * 0.65 > to));
  return html`${ticks.map((n) => html`<text class="tick" x="${at(n)}" y="${y}" font-size="${look.tick}" text-anchor="middle">${n}</text>`)}${written}`;
}

/** One green block for every point earned, with the sum written across them where it fits. */
function profitBlocks(step, cost, look, top) {
  const long = `${step.bids[step.winner]} − ${cost} = ${step.profit}`;
  const sum = widthOf(long, look.sum) + 24 < step.profit * POINT ? long : `+${step.profit}`;
  return html`${Array.from({ length: step.profit }, (_, n) => picture('block', at(cost + n) - 2, top - 87, 44, 90, n))}${look.calm && html`<rect class="block calm" x="${at(cost)}" y="${top - CRATE}" width="${step.profit * POINT}" height="${CRATE}"/>`}
    <text class="sum" x="${at(cost + step.profit / 2)}" y="${top - CRATE / 2 + look.sum * 0.35}" font-size="${look.sum}" text-anchor="middle">${sum}</text>`;
}

function bidFlag(log, step, side, small) {
  const bid = step.bids[side];
  const wins = step.winner === side;
  const reason = reasonFor(step.checks[side]);
  return { side, bid, state: wins ? 'wins' : 'loses', short: `${bid}`, text: small ? `${bid}` : `${sideName(log, side)} ${bid}${wins ? ' wins' : reason ? `: ${reason}` : ''}` };
}

/**
 * Flags in one row must not cover each other: the lower bid's cloth goes left of its pole and the higher one's goes
 * right. A cloth with no space for its words keeps just its number.
 */
function hang(flags, look) {
  const reach = (text) => widthOf(text, look.type) + 28;
  const sorted = flags.map((flag) => ({ ...flag, x: at(Math.min(Math.max(flag.bid, 0), END)) })).sort((p, q) => p.bid - q.bid);
  return sorted.map((flag, i) => {
    const fits = { left: flag.x - reach(flag.text) > -LEFT, right: flag.x + reach(flag.text) < WIDTH + LEFT };
    const left = sorted.length > 1 ? i === 0 : !fits.right;
    const text = sorted.length > 1 && !fits[left ? 'left' : 'right'] ? flag.short : flag.text;
    return { ...flag, left, text, width: reach(text) };
  });
}

function drawFlag({ side, x, text, state, left, width }, look, { cloth, from, to }) {
  return html`<g class="flag ${SIDE[side]} ${state}">
    <rect class="pole" x="${x - 3}" y="${from}" width="6" height="${to - from}"/>
    <rect class="cloth" x="${left ? x + 3 - width : x - 3}" y="${cloth}" width="${width}" height="${look.flag}" rx="4"/>
    <text x="${left ? x + 3 - width / 2 : x - 3 + width / 2}" y="${cloth + look.flag / 2 + look.type * 0.35}" font-size="${look.type}" text-anchor="middle">${text}</text>
  </g>`;
}

function describe(log, step, sealed) {
  const order = `Order of ${step.size} units: cost ${costOf(step.size)}, ceiling ${step.ceiling}.`;
  if (sealed) return `${order} Both bids are still sealed.`;
  const bids = [0, 1].map((side) => `${sideName(log, side)} ${step.bids[side] === null ? 'passes' : `bids ${step.bids[side]}`}`).join(', ');
  return `${order} ${bids}. ${step.winner === null ? 'Nobody wins it.' : `${sideName(log, step.winner)} wins it for ${step.profit} points.`}`;
}
