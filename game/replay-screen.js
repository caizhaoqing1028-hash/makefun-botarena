// A finished duel, opened again from its seed: step to any order and see why it went that way and what else could have.
import { RULES, costOf, validRange } from './sealed-bid-rules.js';
import { playOutChange, winningBid } from './why-lost.js';
import { priceRuler, reasonFor } from './price-ruler.js';
import { botById } from './built-in-bots.js';
import { capacitySum, html, icon, orderStrip, paint, plural, portrait, scoreSum, SIDE, sideName, signed } from './page-parts.js';

export function openReplay(root, app) {
  let trial = null; // { side, bid } while someone tries another bid
  root.innerHTML = String(html`<section class="replay">
    <div class="headline" data-part="headline"></div>
    <div data-part="ruler"></div>
    <div class="reasons" data-part="reasons"></div>
    <div class="waybill" data-part="strip"></div>
    <div class="controls" data-part="controls"></div>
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
    paint(part('reasons'), [0, 1].map((side) => reason(duel, at, side, trial?.side === side ? trial : null)));
    paint(part('strip'), orderStrip(log, at, { marked: duel.turningPoint?.step, other: change }));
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
  return `${place}: ${name} lost ${gap === 0 ? 'on equal bids' : `by ${plural(gap, 'point')}`}`;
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

/** One side's sums at this order, and the buttons that try another bid. */
function reason(duel, at, side, trial) {
  const { log } = duel;
  const step = log.steps[at];
  const { won, needed, instead } = whyOf(duel, at)[side];
  const bid = step.bids[side];
  const range = validRange(step);
  const live = log.bots.every((bot) => botById(bot.id));
  const now = trial?.bid ?? bid ?? needed.bid ?? range?.lowest;
  const canTry = live && range !== null && step.size <= step.capacityBefore[side];
  return html`<article class="reason ${SIDE[side]}${won ? ' won' : ''}">
    <p class="seat">${portrait(log.bots[side])}<span>${bid === null ? 'Pass' : html`Bid<b>${bid}</b>`}</span></p><h2>${sideName(log, side)}${won ? ' won it' : ''}</h2>
    <div class="figures"><p class="figure"><span>Capacity left</span><b>${capacitySum(step, side, won)}</b></p><p class="figure"><span>Score</span><b>${scoreSum(step, side, won)}</b></p></div>
    <p class="because">${won ? gained(step, side, needed) : missed(step, side, needed, instead)}</p>
    ${canTry && html`<p class="try"><span>Try another bid</span><button data-action="try" data-side="${side}" data-bid="${now - 1}"${now <= range.lowest ? html` disabled` : ''} aria-label="One point less">−</button><button data-action="try" data-side="${side}" data-bid="${now + 1}"${now >= range.highest ? html` disabled` : ''} aria-label="One point more">+</button></p>`}
  </article>`;
}

function gained(step, side, needed) {
  const spare = needed.bid - step.bids[side];
  const how = { tie: `Equal bids go to seat ${RULES.tieGoesToSeat}, its seat.`, 'only-valid': 'The only valid bid.', lowest: 'The lowest valid bid.' }[step.decidedBy];
  return `${how} ${spare > 0 ? `${needed.bid} would have won too.` : 'One point more would have lost it.'}`;
}

function missed(step, side, needed, instead) {
  const cost = costOf(step.size);
  if (needed.blocked) return { 'no-capacity': `The order needs ${plural(step.size, 'unit')}.`, 'no-room': `No bid fits: the cost is ${cost}, the ceiling ${step.ceiling}.`, 'too-low': `Winning took ${cost} or less, and a bid must be above the cost of ${cost}.` }[needed.blocked];
  if (instead === null) return `${needed.bid} would have won it.`;
  const seat = step.seats.indexOf(side) + 1;
  const rivalValid = step.checks[1 - side] === 'valid';
  const because = !rivalValid ? '' : seat === RULES.tieGoesToSeat ? `From seat ${seat} an equal bid is enough.` : `From seat ${seat} it has to bid lower, not equal.`;
  return `${because} ${needed.bid} would earn ${signed(instead.profit)} and leave ${plural(instead.capacityAfter, 'unit')}.`;
}

function controls(at, { log, turningPoint }) {
  const end = at === log.steps.length - 1;
  const button = (action, name, off) => html`<button data-action="${action}" aria-label="${name}" title="${name}"${off ? html` disabled` : ''}>${icon(action)}</button>`;
  return html`${button('first', 'First order', at === 0)}${button('back', 'Step back', at === 0)}${button('next', 'Step forward', end)}${button('last', 'Last order', end)}
    ${turningPoint && html`<button${at === turningPoint.step ? html` class="main"` : ''} data-action="turn" title="${turnTitle(log, turningPoint)}">Turning point: order ${log.steps[turningPoint.step].order}, playing ${log.steps[turningPoint.step].playing}</button>`}
    <button data-action="arena">Watch it live</button>
    <span class="legend">Final score <b class="a">${log.total[0]}</b> : <b class="b">${log.total[1]}</b></span><button data-action="export">Export log JSON</button><button data-action="import">Import log JSON</button>`;
}

function turnTitle(log, { side, bid, gain }) {
  return `Of all single bids ${sideName(log, side)} could change, ${bid === null ? 'passing' : `bidding ${bid}`} here moves the final margin most: by ${plural(gain, 'point')}.`;
}

function importReport({ checks }) {
  return html`<section class="checks" aria-label="Checks on the imported log"><h2>${checks.some((check) => check.ok === false) ? 'This log does not check out' : 'This log checks out'}</h2>
    <ul>${checks.map((check) => html`<li class="${check.ok === null ? 'unknown' : check.ok ? 'good' : 'bad'}"><b>${check.name}</b> ${check.detail}</li>`)}</ul></section>`;
}
