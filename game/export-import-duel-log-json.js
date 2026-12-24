// A duel log as a file: written with its hash, and checked four ways when it comes back.
import { RULES } from './lowest-valid-bid-wins.js';
import { ordersFromSeed, SEED_MAX } from './same-seed-same-orders.js';
import { canonicalLogText, duelLogHash } from './same-duel-same-log-hash.js';
import { settleDuel } from './thirty-orders-played-twice.js';

const FORMAT = 'botarena-duel-log/1';

/** The log as JSON text, with the rules it was played under and its hash. */
export function exportDuelLogJson(log) {
  return `${JSON.stringify({ format: FORMAT, rules: RULES, ...log, hash: duelLogHash(log) }, null, 1)}\n`;
}

/**
 * Read a log back. Rejects with a plain message when the text is not a log at all. Otherwise gives { log, hash, checks }:
 * each check is { name, ok, detail }, so a changed log still opens and shows what changed.
 * `playAgain(seed, bots)` returns the same duel's log played afresh, or null when a bot is not at hand.
 */
export async function importDuelLogJson(text, playAgain) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`This is not JSON: ${error.message}`);
  }
  if (data?.format !== FORMAT) throw new Error(`This is not a BotArena log. Its "format" should be "${FORMAT}".`);
  const { format, rules, hash, ...log } = data;
  requireShape(log);
  const actual = duelLogHash(log);
  const checks = [
    { name: 'Hash', ...(hash === actual ? pass(`${actual} matches the log`) : fail(`The file says ${hash}, its content gives ${actual}. The log was edited.`)) },
    { name: 'Rules', ...checkRules(log) },
    { name: 'Orders', ...checkOrders(log) },
    { name: 'Replay', ...(await checkReplay(log, playAgain)) },
  ];
  return { log, hash: actual, checks };
}

const pass = (detail) => ({ ok: true, detail });
const fail = (detail) => ({ ok: false, detail });
const placeOf = (step) => `playing ${step.playing}, order ${step.order}`;

const isCount = (value) => Number.isInteger(value) && value >= 0;
const isSide = (value) => value === 0 || value === 1;
const isText = (value) => typeof value === 'string';
const isBid = (value) => value === null || Number.isFinite(value);
const pairOf = (kind) => (value) => Array.isArray(value) && value.length === 2 && value.every(kind);
const STEP_SHAPE = {
  playing: isCount, order: isCount, size: isCount, ceiling: isCount, seats: pairOf(isSide), bids: pairOf(isBid), checks: pairOf(isText), winner: (value) => value === null || isSide(value), decidedBy: isText, profit: isCount,
  capacityBefore: pairOf(isCount), capacityAfter: pairOf(isCount), scoreBefore: pairOf(isCount), scoreAfter: pairOf(isCount), totalAfter: pairOf(isCount),
};

/** Refuse a file the screens could not even draw. */
function requireShape(log) {
  const steps = RULES.orders * 2;
  const bad = (what) => { throw new Error(`The log cannot be opened: ${what}.`); };
  if (!isCount(log.seed) || log.seed > SEED_MAX) bad(`its seed is not a whole number from 0 to ${SEED_MAX}`);
  if (!pairOf((bot) => isText(bot?.id) && isText(bot?.name) && isCount(bot?.version))(log.bots)) bad('it does not name two bots');
  if (!Array.isArray(log.steps) || log.steps.length !== steps) bad(`it has ${log.steps?.length ?? 'no'} orders instead of ${steps}`);
  if (!pairOf(isCount)(log.total) || !(log.winner === null || isSide(log.winner))) bad('it has no final result');
  log.steps.forEach((step, index) => {
    const wrong = Object.keys(STEP_SHAPE).find((key) => !STEP_SHAPE[key](step?.[key]));
    if (wrong) bad(`"${wrong}" is missing or wrong in step ${index + 1}`);
  });
}

const WORDS = { seats: 'seat order', checks: 'bid check', winner: 'winner', decidedBy: 'reason', profit: 'profit', capacityBefore: 'capacity', capacityAfter: 'capacity', scoreBefore: 'score', scoreAfter: 'score', totalAfter: 'total' };

/** Settle the recorded bids again, by the engine's own hand: everything else in the log must follow from them. */
function checkRules(log) {
  const playings = [0, 1].map((playing) => log.steps.slice(playing * RULES.orders, (playing + 1) * RULES.orders).map(({ order, size, ceiling }) => ({ number: order, size, ceiling })));
  const again = settleDuel(playings, (order, side, capacityLeft, playing, step) => log.steps[step].bids[side]);
  for (const [index, step] of log.steps.entries()) {
    const wrong = Object.keys(WORDS).find((key) => `${step[key]}` !== `${again.steps[index][key]}`);
    if (wrong) return fail(`At ${placeOf(step)} the ${WORDS[wrong]} does not follow from the bids.`);
  }
  if (`${again.total}` !== `${log.total}` || again.winner !== log.winner) return fail(`The orders add up to ${again.total.join(' to ')}, the log says ${log.total.join(' to ')}.`);
  return pass(`All ${log.steps.length} results follow from the bids`);
}

/** The orders must be the ones the seed gives, in both playings. */
function checkOrders(log) {
  const orders = ordersFromSeed(log.seed);
  const odd = log.steps.find((step, index) => {
    const order = orders[index % RULES.orders];
    return step.order !== order.number || step.size !== order.size || step.ceiling !== order.ceiling;
  });
  return odd ? fail(`At ${placeOf(odd)} the order is not the one seed ${log.seed} gives.`) : pass(`Seed ${log.seed} gives the same ${RULES.orders} orders`);
}

/** Play the duel again with the same bots: every bid must come out the same. */
async function checkReplay(log, playAgain) {
  let again;
  try {
    again = await playAgain(log.seed, log.bots);
  } catch (error) {
    return fail(error.message);
  }
  if (again === null) return { ok: null, detail: 'One of the bots is not in this browser, so its bids cannot be asked for again' };
  if (canonicalLogText(again) === canonicalLogText(log)) return pass('Playing the seed again gives the same log');
  const at = log.steps.findIndex((step, index) => `${step.bids}` !== `${again.steps[index].bids}`);
  const said = (step) => step.bids.map((bid) => bid ?? 'pass').join(' and ');
  return fail(at < 0 ? 'Playing the seed again gives another log.' : `At ${placeOf(log.steps[at])} the bots bid ${said(again.steps[at])}, the log says ${said(log.steps[at])}.`);
}
