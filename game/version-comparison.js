// Two versions of a bot on identical work: the same rivals, the same seeds, the same orders.
import { identityOf, runDuel } from './duel-engine.js';

/**
 * Run X and Y against each rival on each seed and list every order whose result changed: who won it, or for how much.
 * A change is 'direct' when the two versions stood at the same capacity and simply answered differently, and
 * 'knock-on' when an earlier change had already left them, or the rival, with other capacity.
 */
export function compareVersions(botX, botY, rivals, seeds) {
  const duels = [];
  const changed = [];
  for (const rival of rivals) {
    for (const seed of seeds) {
      const x = runDuel(seed, [botX, rival]);
      const y = runDuel(seed, [botY, rival]);
      const duel = { rival: identityOf(rival), seed, x, y, difference: y.total[0] - x.total[0], changes: [] };
      x.steps.forEach((before, step) => {
        const after = y.steps[step];
        const earned = (result) => (result.winner === 0 ? result.profit : 0);
        if (before.winner === after.winner && before.profit === after.profit) return;
        const sameStart = `${before.capacityBefore}` === `${after.capacityBefore}`;
        duel.changes.push({ rival: duel.rival, seed, step, before, after, difference: earned(after) - earned(before), cause: sameStart ? 'direct' : 'knock-on' });
      });
      duels.push(duel);
      changed.push(...duel.changes);
    }
  }
  return { versions: [botX, botY].map(identityOf), duels, changed, x: tally(duels, 'x'), y: tally(duels, 'y') };
}

function tally(duels, version) {
  const sum = { wins: 0, draws: 0, losses: 0, scored: 0 };
  for (const duel of duels) {
    const { winner, total } = duel[version];
    sum[winner === null ? 'draws' : winner === 0 ? 'wins' : 'losses'] += 1;
    sum.scored += total[0];
  }
  return { ...sum, points: sum.wins * 3 + sum.draws, average: sum.scored / duels.length };
}
