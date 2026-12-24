// The whole rulebook of the duel, and nothing else: what an order looks like, which bids are valid, who wins.
export const RULES = Object.freeze({ orders: 30, capacity: 24, costPerUnit: 3, size: [1, 5], ceiling: [8, 28], tieGoesToSeat: 1 });

/** What one unit costs times the units: the points a winner gives up to deliver an order of `size`. */
export const costOf = (size) => size * RULES.costPerUnit;

/**
 * Judge one answer to an order. An answer is a whole number of points, or null to pass.
 * Returns 'valid', 'pass', or the first rule the bid breaks.
 */
export function checkBid(bid, order, capacityLeft) {
  if (bid === null) return 'pass';
  if (!Number.isInteger(bid)) return 'not-whole';
  if (bid <= costOf(order.size)) return 'not-above-cost';
  if (bid > order.ceiling) return 'over-ceiling';
  if (order.size > capacityLeft) return 'no-capacity';
  return 'valid';
}

/**
 * Settle one order. `bids` and `capacity` are in seat order: index 0 is seat 1, which wins equal bids.
 * The lowest valid bid wins, the winner spends `size` units and earns its own bid minus the cost.
 */
export function settleOrder(order, bids, capacity) {
  const checks = bids.map((bid, seat) => checkBid(bid, order, capacity[seat]));
  let winner = null;
  for (let seat = 0; seat < bids.length; seat += 1) {
    if (checks[seat] === 'valid' && (winner === null || bids[seat] < bids[winner])) winner = seat;
  }
  const profit = winner === null ? 0 : bids[winner] - costOf(order.size);
  const decidedBy = winner === null ? 'nobody' : checks.filter((check) => check === 'valid').length === 1 ? 'only-valid' : bids[0] === bids[1] ? 'tie' : 'lowest';
  return { checks, winner, profit, decidedBy, capacityAfter: capacity.map((left, seat) => (seat === winner ? left - order.size : left)) };
}

/** The bids an order leaves open, or null when its cost already reaches the ceiling and nobody can bid. */
export function validRange(order) {
  const lowest = costOf(order.size) + 1;
  return lowest > order.ceiling ? null : { lowest, highest: order.ceiling };
}
