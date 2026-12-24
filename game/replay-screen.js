// A finished duel, opened again from its seed: step to any order and see why it went that way and what else could have.
import { RULES, costOf, validRange } from './lowest-valid-bid-wins.js';
import { playOutChange, winningBid } from './why-an-order-was-won-or-lost.js';
import { priceRuler, reasonFor } from './price-ruler.js';
import { leadChart } from './all-sixty-orders.js';
import { botById } from './ten-built-in-bots.js';
import { html, icon, paint, plural, portrait, SIDE, sideName, signed } from './page-parts.js';

export function openReplay(root, app) {
  let trial = null; // { side, bid } while someone tries another bid
  root.innerHTML = String(html`<section class="replay">
    <div class="headline" data-part="headline"></div>
    <div data-part="ruler"></div>
    <div class="waybill"><div class="wide" data-part="ledger"></div><div class="wide" data-part="chart"></div></div>
    <div class="controls" data-part="controls"></div>
    <div class="waybill reasons" data-part="reasons"></div>
    <div data-part="import"></div>
  </section>`);
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  function draw() {
    const { duel, step: at } = app.state;
    const { log } = duel;
    const step = log.steps[at];
    // The side to explain first: whoever lost the order, or, when nobody got it, whoever lost the duel.
    const focus = trial?.side ?? (step.winner === null ? 1 - (log.winner ?? 1) : 1 - step.winner);
    const needed = whyOf(duel, at)[focus].needed.bid;
    const ghost = trial ? { ...trial, text: `${trial.bid} instead` } : needed !== undefined && needed !== step.bids[focus] ? { side: focus, bid: needed, text: `${needed} would win` } : null;
    const change = trial ? tryBid(log, at, trial) : whyOf(duel, at)[focus].instead;
    const headline = whatHappened(log, step);
    const answer = trial ? tried(change) : wouldHave(duel, at, focus);
    paint(part('headline'), html`<h1 style="--long:${headline.length}">${headline}</h1><p class="${validRange(step) ? SIDE[focus] : ''}" style="--long:${answer.length}">${answer}</p>`);
    paint(part('ruler'), priceRuler(log, step, { ghost, large: true }));
    paint(part('ledger'), ledger(duel, at, trial));
    paint(part('reasons'), [0, 1].map((side) => reason(duel, at, side)));
    paint(part('chart'), leadChart(log, at, { marked: duel.turningPoint?.step, other: change }));
    paint(part('controls'), controls(at, duel));
    paint(part('import'), duel.checks ? importReport(duel) : null);
  }

  const jump = (to) => { trial = null; app.goTo(to); draw(); };
  const actions = {
    first: () => jump(0),
    back: () => jump(app.state.step - 1),
    next: () => jump(app.state.step + 1),
    last: () => jump(app.state.duel.log.steps.length - 1),
    turn: () => jump(app.state.duel.turningPoint.step),
    arena: () => app.open('arena'),
    export: () => app.exportLog(),
    import: () => app.importLog(),
    try: ({ dataset }) => { trial = { side: Number(dataset.side), bid: Number(dataset.bid) }; draw(); },
  };
  root.onclick = (event) => {
    const target = event.target.closest('[data-action], [data-step]');
    if (target?.dataset.step) jump(Number(target.dataset.step));
    else if (target) actions[target.dataset.action]?.(target);
  };
  draw();
  return { draw: () => { trial = null; draw(); }, stop() {}, keys: { ArrowLeft: actions.back, ArrowRight: actions.next, Home: actions.first, End: actions.last } };
}

/** What the engine worked out for a step; for a log whose bots are not here, only what the rules alone can say. */
function whyOf(duel, at) {
  return duel.why?.[at] ?? [0, 1].map((side) => ({ won: duel.log.steps[at].winner === side, cost: costOf(duel.log.steps[at].size), needed: winningBid(duel.log.steps[at], side), instead: null }));
}

function whatHappened(log, step) {
  const place = `Order ${step.order}, playing ${step.playing}`;
  if (step.winner === null) return `${place}: nobody won it`;
  const loser = 1 - step.winner;
  const name = sideName(log, loser);
  if (step.checks[loser] === 'pass') return `${place}: ${name} ${step.size > step.capacityBefore[loser] ? 'had no room' : 'passed'}`;
  if (step.checks[loser] !== 'valid') return `${place}: ${name}'s bid was ${reasonFor(step.checks[loser])}`;
  const gap = step.bids[loser] - step.bids[step.winner];
  return `${place}: ${name} lost ${gap === 0 ? `on equal bids to seat ${RULES.tieGoesToSeat}` : `by ${plural(gap, 'point')}`}`;
}

/** From one side: the bid that would have won, played on to the end of the duel by the engine. */
function wouldHave(duel, at, side) {
  const { log } = duel;
  const step = log.steps[at];
  const { needed, instead } = whyOf(duel, at)[side];
  const name = sideName(log, side);
  if (needed.blocked === 'no-capacity') return `The order needs ${plural(step.size, 'unit')} and ${name} had ${step.capacityBefore[side]}`;
  if (needed.blocked === 'no-room') return `No valid bid exists: the cost of ${costOf(step.size)} reaches the ceiling`;
  if (needed.blocked === 'too-low') return `${name} had no winning bid: it took ${costOf(step.size)} or less`;
  if (instead === null) return `${needed.bid} would have won it for ${signed(needed.bid - costOf(step.size))}`;
  const now = verdictOf(log.total, side);
  const then = verdictOf(instead.total, side);
  const final = `${instead.total[side]} to ${instead.total[1 - side]}`;
  const wins = `${needed.bid} would have won it`;
  if (then !== now) return { won: `${wins}, and the duel ${final}`, drawn: `${wins}, and drawn the duel ${final}`, lost: `${wins}, but lost the duel ${final}` }[then];
  if (instead.gain === 0) return `${wins}, final still ${final}`;
  return `${wins}${instead.gain > 0 ? ': final' : ' but ended worse:'} ${final}, not ${log.total[side]} to ${log.total[1 - side]}`;
}

const verdictOf = (total, side) => (total[side] > total[1 - side] ? 'won' : total[side] === total[1 - side] ? 'drawn' : 'lost');

const tryBid = (log, at, { side, bid }) => playOutChange(log, log.bots.map((bot) => botById(bot.id)), at, side, bid);

function tried({ step, side, bid, after }) {
  const result = after.steps[step];
  const order = result.winner === null ? 'nobody wins it' : result.winner === side ? `it wins ${signed(result.profit)}` : 'it still loses';
  return `With ${bid} ${order}, and the duel ends ${after.total[side]} to ${after.total[1 - side]}`;
}

/** The log itself, a line an order: the one before, this one and the next, so its sums can be checked from line to line. */
function ledger(duel, at, trial) {
  const { log } = duel;
  const from = Math.min(Math.max(at - 1, 0), log.steps.length - 3);
  const pair = (values) => html`<b class="a">${values[0]}</b> : <b class="b">${values[1]}</b>`;
  const line = (step, index) => html`<tr class="${index === at ? 'now' : ''}" data-step="${index}">
    <td>${step.playing}</td><td><button data-step="${index}" aria-label="Playing ${step.playing}, order ${step.order}"${index === at ? html` aria-current="step"` : ''}>${step.order}</button></td><td>${step.size}</td><td>${step.ceiling}</td>
    ${[0, 1].map((side) => html`<td class="bid ${SIDE[side]}${step.winner === side ? ' won' : ''}">${index === at ? tryBids(duel, at, side, trial?.side === side ? trial : null) : step.bids[side] ?? 'pass'}</td>`)}
    <td class="${SIDE[step.winner] ?? 'nobody'}"><b>${step.winner === null ? 'nobody' : `${sideName(log, step.winner)} ${signed(step.profit)}`}</b></td><td>${pair(step.capacityAfter)}</td><td>${pair(step.totalAfter)}</td></tr>`;
  return html`<table class="ledger"><thead><tr><th>Playing</th><th>Order</th><th>Units</th><th>Ceiling</th>${[0, 1].map((side) => html`<th class="${SIDE[side]}">${portrait(log.bots[side])}${sideName(log, side)}</th>`)}<th>Winner</th><th>Capacity left</th><th>Score</th></tr></thead>
    <tbody>${log.steps.slice(from, from + 3).map((step, i) => line(step, from + i))}</tbody></table>`;
}

/** A side's bid on the open order, between the buttons that try one point less or more. */
function tryBids(duel, at, side, trial) {
  const { log } = duel;
  const step = log.steps[at];
  const range = validRange(step);
  const bid = trial?.bid ?? step.bids[side];
  if (range === null || step.size > step.capacityBefore[side] || !log.bots.every((bot) => botById(bot.id))) return bid ?? 'pass';
  const from = bid ?? whyOf(duel, at)[side].needed.bid ?? range.lowest;
  const button = (to, sign, name, off) => html`<button data-action="try" data-side="${side}" data-bid="${to}"${off ? html` disabled` : ''} title="Try ${to} instead" aria-label="${name}">${sign}</button>`;
  return html`${button(from - 1, '−', 'One point less', from <= range.lowest)}<b${trial ? html` class="tried"` : ''}>${bid ?? 'pass'}</b>${button(from + 1, '+', 'One point more', from >= range.highest)}`;
}

/** One side's reason, in a line. */
function reason(duel, at, side) {
  const { log } = duel;
  const { won, needed, instead } = whyOf(duel, at)[side];
  const why = won ? gained(log.steps[at], side, needed) : missed(log.steps[at], side, needed, instead);
  return html`<p class="reason ${SIDE[side]}" style="--long:${sideName(log, side).length + why.length}"><b>${sideName(log, side)}</b> ${why}</p>`;
}

function gained(step, side, needed) {
  const spare = needed.bid - step.bids[side];
  const how = { tie: `Its seat ${RULES.tieGoesToSeat} wins equal bids.`, 'only-valid': 'The only valid bid.', lowest: 'The lowest valid bid.' }[step.decidedBy];
  return `${how} ${spare > 0 ? `${needed.bid} would have won too.` : 'One more would have lost it.'}`;
}

function missed(step, side, needed, instead) {
  const cost = costOf(step.size);
  if (needed.blocked) return { 'no-capacity': `The order needs ${plural(step.size, 'unit')}.`, 'no-room': `No bid fits: the cost is ${cost}, the ceiling ${step.ceiling}.`, 'too-low': `Winning took ${cost} or less, and a bid must be above the cost of ${cost}.` }[needed.blocked];
  if (instead === null) return `${needed.bid} would have won it.`;
  const seat = step.seats.indexOf(side) + 1;
  const rivalValid = step.checks[1 - side] === 'valid';
  const because = !rivalValid ? '' : seat === RULES.tieGoesToSeat ? `Seat ${seat} wins equal bids: ` : `Seat ${seat} has to bid lower: `;
  return `${because}${needed.bid} would earn ${signed(instead.profit)} and leave ${plural(instead.capacityAfter, 'unit')}.`;
}

function controls(at, { log, turningPoint }) {
  const end = at === log.steps.length - 1;
  const button = (action, name, off) => html`<button data-action="${action}" aria-label="${name}" title="${name}"${off ? html` disabled` : ''}>${icon(action)}</button>`;
  return html`${button('first', 'First order', at === 0)}${button('back', 'Step back', at === 0)}${button('next', 'Step forward', end)}${button('last', 'Last order', end)}<b class="step">Step ${at + 1} of ${log.steps.length}</b>
    ${turningPoint && html`<button${at === turningPoint.step ? html` class="main"` : ''} data-action="turn" title="${turnTitle(log, turningPoint)}">Turning point: order ${log.steps[turningPoint.step].order}, playing ${log.steps[turningPoint.step].playing}</button>`}
    <button data-action="arena">Watch it live</button>
    <button class="apart" data-action="export">Export log JSON</button><button data-action="import">Import log JSON</button>`;
}

function turnTitle(log, { side, bid, gain }) {
  return `Of all single bids ${sideName(log, side)} could change, ${bid === null ? 'passing' : `bidding ${bid}`} here moves the final margin most: by ${plural(gain, 'point')}.`;
}

function importReport({ checks }) {
  return html`<section class="checks" aria-label="Checks on the imported log"><h2>${checks.some((check) => check.ok === false) ? 'This log does not check out' : 'This log checks out'}</h2>
    <ul>${checks.map((check) => html`<li class="${check.ok === null ? 'unknown' : check.ok ? 'good' : 'bad'}"><b>${check.name}</b> ${check.detail}</li>`)}</ul></section>`;
}
