// The contract every bot is written to. A bot is { id, name, version, about, bid(view, random) }.
import { RULES } from './lowest-valid-bid-wins.js';

/**
 * What a bot is shown on every order. Nothing here, and nothing else it can reach, tells it the rival's bid.
 *
 *   size        units this order needs, 1 to 5
 *   ceiling     the most this order pays, 8 to 28
 *   capacity    units this bot has left in this playing
 *   ordersLeft  orders still to come after this one
 */
export const viewOf = ({ size, ceiling, number }, capacity) => Object.freeze({ size, ceiling, capacity, ordersLeft: RULES.orders - number });

/** The lowest and the highest each of them can be. */
export const RANGES = { size: RULES.size, ceiling: RULES.ceiling, capacity: [0, RULES.capacity], ordersLeft: [0, RULES.orders - 1] };

/**
 * Ask one bot for one bid: a whole number, or null to pass. `random` is a random() that repeats with the seed, for bots
 * that want luck. A bot keeps nothing between calls: the same view has to give the same answer, or no duel could be replayed.
 */
export const askBot = (bot, view, random) => readAnswer(bot.bid(view, random));

/** The view a bot was given at one step of a finished duel, rebuilt from the log. */
export const viewFromLog = ({ size, ceiling, order, capacityBefore }, side) => viewOf({ size, ceiling, number: order }, capacityBefore[side]);

/** Turn whatever a bot returned into something a log can hold: a number, null for a pass, or a refusal. */
export function readAnswer(answer) {
  if (answer === null || answer === undefined) return null;
  if (typeof answer === 'number' && Number.isFinite(answer)) return answer;
  throw new TypeError(`A bot returns a whole number or null, not ${describe(answer)}.`);
}

function describe(value) {
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return `the text "${value.slice(0, 24)}"`;
  if (Array.isArray(value)) return 'a list';
  if (typeof value?.then === 'function') return 'a promise (bots answer at once, without await)';
  return `a value of type ${typeof value}`;
}
