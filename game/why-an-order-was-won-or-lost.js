// Why an order went the way it did, and what another bid would have done. Every "would have" is played out by the engine.
import { RULES, costOf, validRange } from './lowest-valid-bid-wins.js';
import { leadAfter, runDuel } from './thirty-orders-played-twice.js';

/**
 * The highest bid that would have won this order for `side`, or the reason there was none:
 * { bid } or { blocked: 'no-capacity' | 'no-room' | 'too-low' }.
 */
export function winningBid(step, side) {
  const rival = 1 - side;
  const range = validRange(step);
  if (step.size > step.capacityBefore[side]) return { blocked: 'no-capacity' };
  if (range === null) return { blocked: 'no-room' };
  const winsTies = step.seats[RULES.tieGoesToSeat - 1] === side;
  const toBeat = step.checks[rival] === 'valid' ? step.bids[rival] - (winsTies ? 0 : 1) : range.highest;
  return toBeat < range.lowest ? { blocked: 'too-low' } : { bid: toBeat };
}

/** Play the duel again with one bid changed. `gain` is how much the final margin moves for `side`, `leads` who is ahead from there on. */
export function playOutChange(log, bots, step, side, bid) {
  const after = runDuel(log.seed, bots, { step, side, bid });
  const margin = (duel) => duel.total[side] - duel.total[1 - side];
  return { step, side, bid, after, leads: after.steps.slice(step).map(leadAfter), gain: margin(after) - margin(log), margin: margin(after), profit: after.steps[step].winner === side ? after.steps[step].profit : 0 };
}

/** Everything the replay says about one side at one order. */
export function explainOrder(log, bots, stepIndex, side) {
  const step = log.steps[stepIndex];
  const needed = winningBid(step, side);
  const won = step.winner === side;
  const instead = bots && !won && needed.bid !== undefined ? playOutChange(log, bots, stepIndex, side, needed.bid) : null;
  return { won, cost: costOf(step.size), needed, instead };
}

/**
 * The turning point: of every single bid the losing bot could have changed, the one that would have moved
 * the final margin most. Null for a draw. Two answers per order cover them all: the highest bid that wins (a lower
 * winning bid only earns less) and a pass (any losing bid leaves the same duel behind it).
 */
export function findTurningPoint(log, bots) {
  if (log.winner === null) return null;
  const side = 1 - log.winner;
  let best = null;
  log.steps.forEach((step, index) => {
    const range = validRange(step);
    if (range === null || step.size > step.capacityBefore[side]) return;
    const highestWin = winningBid(step, side).bid;
    const options = [step.winner === side ? null : undefined, highestWin].filter((bid) => bid !== undefined && bid !== step.bids[side]);
    for (const bid of options) {
      const change = playOutChange(log, bots, index, side, bid);
      if (best === null || change.gain > best.gain) best = change;
    }
  });
  return best;
}
