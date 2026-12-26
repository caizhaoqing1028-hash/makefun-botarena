// The three jobs the screens ask for, written so the page and the sandbox worker can both do them.
import { runDuel } from './thirty-orders-played-twice.js';
import { duelLogHash } from './same-duel-same-log-hash.js';
import { explainOrder, findTurningPoint } from './why-an-order-was-won-or-lost.js';
import { runRoundRobin } from './round-robin-leaderboard.js';
import { compareVersions } from './two-versions-on-the-same-seeds.js';

/** Do one task. `botFor(id)` turns the ids in it into bots. The result is plain data. */
export function performTask(task, botFor) {
  if (task.kind === 'duel') return playDuel(task.seed, task.bots.map(botFor));
  if (task.kind === 'league') return runRoundRobin(task.bots.map(botFor), task.seeds);
  if (task.kind === 'compare') return compareVersions(botFor(task.versions[0]), botFor(task.versions[1]), task.rivals.map(botFor), task.seeds);
  throw new Error(`There is no task called ${task.kind}.`);
}

/** A duel with everything its replay shows. Played twice: a bot whose answers wander is refused, not logged. */
function playDuel(seed, bots) {
  const log = runDuel(seed, bots);
  const again = runDuel(seed, bots);
  const odd = log.steps.findIndex((step, index) => `${step.bids}` !== `${again.steps[index].bids}`);
  if (odd >= 0) {
    const side = log.steps[odd].bids[0] === again.steps[odd].bids[0] ? 1 : 0;
    const [first, second] = [log, again].map((duel) => duel.steps[odd].bids[side] ?? 'pass');
    throw new Error(`${bots[side].name} is not repeatable: at order ${log.steps[odd].order} it answered ${first}, then ${second} to the same view. Use the random it is given instead of Math.random, and keep nothing between calls.`);
  }
  const why = log.steps.map((_, index) => [0, 1].map((side) => {
    const { won, cost, needed, instead } = explainOrder(log, bots, index, side);
    return { won, cost, needed, instead: instead && { step: index, side, leads: instead.leads, bid: instead.bid, profit: instead.profit, gain: instead.gain, total: instead.after.total, capacityAfter: instead.after.steps[index].capacityAfter[side] } };
  }));
  const turn = findTurningPoint(log, bots);
  const turningPoint = turn && { step: turn.step, side: turn.side, bid: turn.bid, gain: turn.gain, margin: turn.margin, total: turn.after.total };
  return { log, hash: duelLogHash(log), again: duelLogHash(again), why, turningPoint };
}
