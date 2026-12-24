// The league: every bot meets every other bot on the same seeds, each seed played from both seats.
import { identityOf, runDuel } from './thirty-orders-played-twice.js';

/** Returns the table, best first: 3 points a win, 1 a draw, then average score, then name. */
export function runRoundRobin(bots, seeds) {
  const rows = bots.map((bot) => ({ bot: identityOf(bot), wins: 0, draws: 0, losses: 0, points: 0, scored: 0, duels: 0, against: {} }));
  for (let a = 0; a < bots.length; a += 1) {
    for (let b = a + 1; b < bots.length; b += 1) {
      for (const seed of seeds) {
        const { total, winner } = runDuel(seed, [bots[a], bots[b]]);
        record(rows[a], bots[b], total[0], winner === null ? 'draws' : winner === 0 ? 'wins' : 'losses');
        record(rows[b], bots[a], total[1], winner === null ? 'draws' : winner === 1 ? 'wins' : 'losses');
      }
    }
  }
  for (const row of rows) {
    row.points = row.wins * 3 + row.draws;
    row.average = row.scored / row.duels;
  }
  return rows.sort((x, y) => y.points - x.points || y.average - x.average || x.bot.id.localeCompare(y.bot.id));
}

function record(row, rival, score, outcome) {
  row[outcome] += 1;
  row.duels += 1;
  row.scored += score;
  const meeting = (row.against[rival.id] ??= { wins: 0, draws: 0, losses: 0 });
  meeting[outcome] += 1;
}

/** `count` seeds in a row, starting at `first`. */
export const seedsFrom = (first, count) => Array.from({ length: count }, (_, index) => first + index);
