// A second pair of eyes on a finished duel: every order is worked out again from the rulebook and the log alone. None of
// the code that played the duel is called here, so a mistake in the one would show up in the other.
import { RULES } from './lowest-valid-bid-wins.js';

const within = (n, [least, most]) => Number.isInteger(n) && n >= least && n <= most;
const same = (left, right) => left.length === right.length && left.every((value, i) => value === right[i]);
const add = (pair, side, amount) => pair.map((value, i) => (i === side ? value + amount : value));

/** The orders of a duel that break a rule, each with the first rule it breaks. None means that all of them keep every rule. */
export function brokenOrders({ steps, total }) {
  const broken = [];
  steps.forEach((step, i) => {
    const again = i >= RULES.orders;
    const sum = steps[i - 1]?.totalAfter ?? [0, 0];
    const [left, points] = i % RULES.orders === 0 ? [[RULES.capacity, RULES.capacity], [0, 0]] : [steps[i - 1].capacityAfter, steps[i - 1].scoreAfter];
    const cost = step.size * RULES.costPerUnit;
    const counts = step.bids.map((bid, side) => Number.isInteger(bid) && bid > cost && bid <= step.ceiling && step.size <= left[side]);
    const lowest = Math.min(...step.bids.filter((_, side) => counts[side]));
    const winner = step.seats.find((side) => counts[side] && step.bids[side] === lowest) ?? null; // seat 1 comes first, so equal bids go to it
    const profit = winner === null ? 0 : lowest - cost;
    const rules = {
      'thirty orders, played twice': step.playing === (again ? 2 : 1) && step.order === (i % RULES.orders) + 1 && steps.length === 2 * RULES.orders,
      'the size and ceiling an order can have': within(step.size, RULES.size) && within(step.ceiling, RULES.ceiling),
      'the same orders in both playings': !again || (step.size === steps[i - RULES.orders].size && step.ceiling === steps[i - RULES.orders].ceiling),
      'seats swapped': same(step.seats, again ? [1, 0] : [0, 1]),
      'the lowest valid bid wins': step.winner === winner,
      'capacity spent by the winner alone': same(step.capacityBefore, left) && same(step.capacityAfter, add(left, winner, -step.size)),
      'profit is the bid minus the cost': step.profit === profit && same(step.scoreAfter, add(points, winner, profit)) && same(step.totalAfter, add(sum, winner, profit)) && (i < steps.length - 1 || same(total, step.totalAfter)),
    };
    const rule = Object.keys(rules).find((name) => !rules[name]);
    if (rule) broken.push({ step: i, rule });
  });
  return broken;
}
