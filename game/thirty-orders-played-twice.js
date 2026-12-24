// Plays a duel from its seed. No clock and no page: the arena, replay, league, comparison and log checks all call it.
import { RULES, settleOrder } from './lowest-valid-bid-wins.js';
import { luckFor, ordersFromSeed } from './same-seed-same-orders.js';
import { askBot, viewFromLog, viewOf } from './bot-interface.js';

/** The part of a bot a log or a table keeps: who it is, without its code. */
export const identityOf = ({ id, name, version }) => ({ id, name, version });

/**
 * Play both playings of `seed` and return the full log. `bots` is [A, B]: side 0 and side 1 for the whole duel.
 * `change` answers "what if": { step, side, bid } replaces one bid and lets everything after it play out again.
 */
export function runDuel(seed, bots, change = null) {
  const orders = ordersFromSeed(seed);
  const answer = (order, side, capacityLeft, playing, step) => {
    if (change !== null && change.step === step && change.side === side) return change.bid;
    return askBot(bots[side], viewOf(order, capacityLeft), luckFor(seed, side, playing, order.number));
  };
  return { seed, bots: bots.map(identityOf), ...settleDuel([orders, orders], answer) };
}

/** What `bot` would have answered at one step of a finished duel, had it sat in `side`'s place there. */
export function answerInPlace(bot, log, index, side) {
  const step = log.steps[index];
  return askBot(bot, viewFromLog(step, side), luckFor(log.seed, side, step.playing, step.order));
}

/**
 * Settle two playings order by order. Playing 1 seats A first, playing 2 seats B first, and both bots start each
 * playing at 24 units. Both bids are asked for before either is looked at.
 */
export function settleDuel(playings, answer) {
  const steps = [];
  const total = [0, 0];
  playings.forEach((orders, index) => {
    const seats = index === 0 ? [0, 1] : [1, 0]; // the side in seat 1, then the side in seat 2
    const capacity = [RULES.capacity, RULES.capacity];
    const score = [0, 0];
    for (const order of orders) {
      const bids = [0, 1].map((side) => answer(order, side, capacity[side], index + 1, steps.length));
      const result = settleOrder(order, seats.map((side) => bids[side]), seats.map((side) => capacity[side]));
      const winner = result.winner === null ? null : seats[result.winner];
      const step = { playing: index + 1, order: order.number, size: order.size, ceiling: order.ceiling, seats, bids, checks: [0, 1].map((side) => result.checks[seats.indexOf(side)]), winner, decidedBy: result.decidedBy, profit: result.profit, capacityBefore: [...capacity], scoreBefore: [...score] };
      if (winner !== null) {
        capacity[winner] -= order.size;
        score[winner] += result.profit;
        total[winner] += result.profit;
      }
      steps.push({ ...step, capacityAfter: [...capacity], scoreAfter: [...score], totalAfter: [...total] });
    }
  });
  return { steps, total, winner: total[0] === total[1] ? null : total[0] > total[1] ? 0 : 1 };
}

/** How many points side A is ahead after an order; below zero side B is. */
export const leadAfter = (step) => step.totalAfter[0] - step.totalAfter[1];
