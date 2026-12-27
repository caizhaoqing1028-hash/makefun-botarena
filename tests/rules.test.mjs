// Run with: node --test tests/rules.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RULES, checkBid, costOf, settleOrder, validRange } from '../game/lowest-valid-bid-wins.js';
import { ordersFromSeed, parseSeed, luckFor } from '../game/same-seed-same-orders.js';
import { RANGES, askBot, viewFromLog, viewOf } from '../game/bot-interface.js';
import { runDuel } from '../game/thirty-orders-played-twice.js';
import { duelLogHash, canonicalLogText, sha256 } from '../game/same-duel-same-log-hash.js';
import { exportDuelLogJson, importDuelLogJson } from '../game/export-import-duel-log-json.js';
import { BUILT_IN_BOTS, botById } from '../game/ten-built-in-bots.js';
import { explainOrder, findTurningPoint, playOutChange, winningBid } from '../game/why-an-order-was-won-or-lost.js';
import { runRoundRobin, seedsFrom } from '../game/round-robin-leaderboard.js';
import { compareVersions } from '../game/two-versions-on-the-same-seeds.js';
import { brokenOrders } from '../game/check-every-order-by-the-rules.js';

const order = { number: 1, size: 4, ceiling: 23 };
const seeds = seedsFrom(0, 300);
const pairs = BUILT_IN_BOTS.flatMap((a, i) => BUILT_IN_BOTS.slice(i + 1).map((b) => [a, b]));

test('a bid must be above cost, not above the ceiling, whole, and carried by the capacity left', () => {
  assert.equal(costOf(4), 12);
  assert.equal(checkBid(12, order, 24), 'not-above-cost');
  assert.equal(checkBid(13, order, 24), 'valid');
  assert.equal(checkBid(23, order, 24), 'valid');
  assert.equal(checkBid(24, order, 24), 'over-ceiling');
  assert.equal(checkBid(15.5, order, 24), 'not-whole');
  assert.equal(checkBid(15, order, 3), 'no-capacity');
  assert.equal(checkBid(15, order, 4), 'valid');
  assert.equal(checkBid(null, order, 24), 'pass');
});

test('the lowest valid bid wins, pays its own bid minus cost, and only the winner spends capacity', () => {
  assert.deepEqual(settleOrder(order, [16, 15], [11, 17]), { checks: ['valid', 'valid'], winner: 1, profit: 3, decidedBy: 'lowest', capacityAfter: [11, 13] });
  assert.equal(settleOrder(order, [12, 20], [24, 24]).winner, 1, 'an invalid lower bid does not win');
  assert.equal(settleOrder(order, [14, 20], [3, 24]).winner, 1, 'a lower bid without the capacity does not win');
});

test('equal bids go to seat 1; no valid bid means nobody gets the order', () => {
  const tie = settleOrder(order, [15, 15], [24, 24]);
  assert.equal(tie.winner, 0);
  assert.equal(tie.decidedBy, 'tie');
  const none = settleOrder(order, [null, 12], [10, 9]);
  assert.deepEqual([none.winner, none.profit, none.decidedBy, none.capacityAfter], [null, 0, 'nobody', [10, 9]]);
  assert.equal(validRange({ size: 5, ceiling: 15 }), null);
  assert.deepEqual(validRange({ size: 5, ceiling: 16 }), { lowest: 16, highest: 16 });
});

test('every seed gives 30 orders of 1 to 5 units and ceilings of 8 to 28, reaching both ends', () => {
  const all = seeds.flatMap((seed) => { const orders = ordersFromSeed(seed); assert.equal(orders.length, 30); return orders; });
  assert.deepEqual([Math.min(...all.map((o) => o.size)), Math.max(...all.map((o) => o.size))], RULES.size);
  assert.deepEqual([Math.min(...all.map((o) => o.ceiling)), Math.max(...all.map((o) => o.ceiling))], RULES.ceiling);
  assert.ok(all.every((o) => Number.isInteger(o.size) && Number.isInteger(o.ceiling)));
  assert.notDeepEqual(ordersFromSeed(1), ordersFromSeed(2));
});

test('a seed is a whole number, and anything else says so', () => {
  assert.equal(parseSeed(' 42 '), 42);
  for (const bad of ['', '-1', '4.5', 'abc', '12345678']) assert.throws(() => parseSeed(bad), /whole number/);
});

test('both playings use the same orders with the seats swapped, and both bots start again at 24', () => {
  const log = runDuel(42, [botById('sprint'), botById('marge')]);
  assert.equal(log.steps.length, 60);
  for (let i = 0; i < 30; i += 1) {
    const [first, second] = [log.steps[i], log.steps[i + 30]];
    assert.deepEqual([first.size, first.ceiling], [second.size, second.ceiling]);
    assert.deepEqual([first.playing, first.seats, second.playing, second.seats], [1, [0, 1], 2, [1, 0]]);
  }
  assert.deepEqual(log.steps[30].capacityBefore, [24, 24]);
  assert.deepEqual(log.steps[30].scoreBefore, [0, 0]);
});

test('seat priority follows the seat, not the bot', () => {
  const twin = (id) => ({ id, name: id, version: 1, bid: ({ size, ceiling, capacity }) => (costOf(size) < ceiling && size <= capacity ? costOf(size) + 1 : null) });
  const log = runDuel(7, [twin('a'), twin('b')]);
  for (const step of log.steps) if (step.decidedBy === 'tie') assert.equal(step.winner, step.playing === 1 ? 0 : 1);
  assert.equal(log.total[0], log.total[1]);
  assert.equal(log.winner, null, 'equal totals are a draw');
});

test('in every built-in duel the books balance: capacity, playing score and total', () => {
  for (const seed of seeds.slice(0, 40)) {
    for (const bots of pairs) {
      const log = runDuel(seed, bots);
      const sum = [0, 0];
      for (const step of log.steps) {
        for (const side of [0, 1]) {
          const won = step.winner === side;
          assert.equal(step.capacityAfter[side], step.capacityBefore[side] - (won ? step.size : 0));
          assert.equal(step.scoreAfter[side], step.scoreBefore[side] + (won ? step.bids[side] - step.size * 3 : 0));
          assert.ok(step.capacityAfter[side] >= 0);
          if (won) sum[side] += step.profit;
        }
        assert.deepEqual(step.totalAfter, sum);
        if (step.winner !== null) assert.ok(step.bids[step.winner] > step.size * 3 && step.bids[step.winner] <= step.ceiling);
      }
      assert.deepEqual(log.total, sum);
    }
  }
});

test('a bot sees the order and its own capacity, never the rival or its bid', () => {
  const seen = [];
  const draws = [];
  const spy = { id: 'spy', name: 'Spy', version: 1, bid: (view, random) => { seen.push(view); draws.push(random()); return view.size <= view.capacity && view.size === 1 ? costOf(1) + 1 : null; } };
  const log = runDuel(3, [spy, botById('taktik-1')]);
  assert.equal(seen.length, 60);
  for (const view of seen) assert.deepEqual(Object.keys(view), ['size', 'ceiling', 'capacity', 'ordersLeft']);
  assert.ok(seen.every((view) => Object.isFrozen(view)));
  assert.deepEqual([seen[0].ordersLeft, seen[29].ordersLeft, seen[30].ordersLeft], [29, 0, 29]);
  assert.deepEqual(log.steps.map((step) => viewFromLog(step, 0)), seen, 'the call the arena prints is the call the engine made');
  assert.ok(new Set(draws).size > 55 && draws.every((draw) => draw >= 0 && draw < 1));
  assert.equal(luckFor(3, 0, 1, 5)(), luckFor(3, 0, 1, 5)());
  assert.notEqual(luckFor(3, 0, 1, 5)(), luckFor(3, 1, 1, 5)());
});

test('the ranges the interface states are the ones the engine deals: nothing leaves them, and both ends are reached', () => {
  const met = Object.fromEntries(Object.keys(RANGES).map((name) => [name, [Infinity, -Infinity]]));
  for (const seed of seedsFrom(1, 200)) {
    for (const step of runDuel(seed, [botById('taktik-1'), botById('sprint')]).steps) {
      for (const side of [0, 1]) {
        for (const [name, value] of Object.entries(viewFromLog(step, side))) met[name] = [Math.min(met[name][0], value), Math.max(met[name][1], value)];
      }
    }
  }
  assert.deepEqual(met, { ...RANGES });
  assert.deepEqual(RANGES, { size: [1, 5], ceiling: [8, 28], capacity: [0, 24], ordersLeft: [0, 29] });
});

test('a bot that returns something else is told what', () => {
  const view = viewOf({ size: 1, ceiling: 20, number: 27 }, 24);
  const returning = (value) => ({ bid: () => value });
  assert.equal(askBot(returning(undefined), view), null);
  assert.throws(() => askBot(returning('12'), view), /text "12"/);
  assert.throws(() => askBot(returning(NaN), view), /NaN/);
  assert.throws(() => askBot(returning(Promise.resolve(4)), view), /promise/);
});

test('the same seed and bots give the same log and hash; another seed, bot or seat order does not', () => {
  assert.equal(sha256('BotArena ✓'), createHash('sha256').update('BotArena ✓').digest('hex'));
  assert.equal(sha256('x'.repeat(5000)), createHash('sha256').update('x'.repeat(5000)).digest('hex'));
  const play = (seed, a, b) => runDuel(seed, [botById(a), botById(b)]);
  assert.equal(canonicalLogText(play(42, 'sprint', 'marge')), canonicalLogText(play(42, 'sprint', 'marge')));
  const hashes = [play(42, 'sprint', 'marge'), play(43, 'sprint', 'marge'), play(42, 'marge', 'sprint'), play(42, 'sprint', 'falke'), play(42, 'zufall', 'marge')].map(duelLogHash);
  assert.equal(new Set(hashes).size, hashes.length);
  assert.match(hashes[0], /^[0-9A-F]{8}$/);
});

const playAgain = (seed, bots) => (bots.every((bot) => botById(bot.id)) ? runDuel(seed, bots.map((bot) => botById(bot.id))) : null);

test('a log survives export and import with the same hash', async () => {
  for (const bots of pairs) {
    const log = runDuel(99, bots);
    const back = await importDuelLogJson(exportDuelLogJson(log), playAgain);
    assert.equal(back.hash, duelLogHash(log));
    assert.deepEqual(back.log, JSON.parse(JSON.stringify(log)));
    assert.deepEqual(back.checks.map((check) => check.ok), [true, true, true, true]);
  }
});

test('a changed log is caught, even when its hash was recomputed', async () => {
  const log = runDuel(99, [botById('sprint'), botById('marge')]);
  const edit = async (change, rehash) => {
    const data = JSON.parse(exportDuelLogJson(log));
    change(data);
    if (rehash) { const { format, rules, hash, ...rest } = data; data.hash = duelLogHash(rest); }
    return Object.fromEntries((await importDuelLogJson(JSON.stringify(data), playAgain)).checks.map((check) => [check.name, check.ok]));
  };
  const won = log.steps.findIndex((step) => step.winner === 0);
  assert.equal((await edit((data) => { data.steps[won].bids[0] += 1; })).Hash, false);
  assert.equal((await edit((data) => { data.total[0] += 5; }, true)).Rules, false);
  for (const field of ['profit', 'winner', 'decidedBy', 'seats', 'checks', 'capacityBefore', 'capacityAfter', 'scoreBefore', 'scoreAfter', 'totalAfter']) {
    const other = { winner: 1, decidedBy: 'tie', seats: [1, 0], checks: ['pass', 'pass'] };
    const result = await edit((data) => { const step = data.steps[won]; step[field] = other[field] ?? (Array.isArray(step[field]) ? step[field].map((n) => n + 1) : step[field] + 1); }, true);
    assert.deepEqual([field, result.Hash, result.Rules, result.Replay], [field, true, false, false]);
  }
  assert.equal((await edit((data) => { data.steps[3].ceiling += data.steps[3].ceiling === 28 ? -1 : 1; }, true)).Orders, false);
  const passed = log.steps.findIndex((step) => step.bids[0] === null && step.winner === null);
  assert.deepEqual(await edit((data) => { data.steps[passed].bids[0] = 1; data.steps[passed].checks[0] = 'not-above-cost'; }, true), { Hash: true, Rules: true, Orders: true, Replay: false });
  const stranger = await edit((data) => { data.bots[0].id = 'mine:Stranger:1'; }, true);
  assert.deepEqual(stranger, { Hash: true, Rules: true, Orders: true, Replay: null });
});

test('a file that is not a log says what is wrong with it', async () => {
  const data = () => JSON.parse(exportDuelLogJson(runDuel(1, [botById('sprint'), botById('marge')])));
  const refused = async (change, message) => { const log = data(); change(log); await assert.rejects(importDuelLogJson(JSON.stringify(log), playAgain), message); };
  await assert.rejects(importDuelLogJson('{oops', playAgain), /not JSON/);
  await assert.rejects(importDuelLogJson('{}', playAgain), /not a BotArena log/);
  await refused((log) => log.steps.pop(), /59 orders instead of 60/);
  await refused((log) => { log.seed = 'nine'; }, /seed is not a whole number/);
  await refused((log) => { log.bots.pop(); }, /two bots/);
  await refused((log) => { log.steps[4].bids = ['<b>', 3]; }, /"bids" is missing or wrong in step 5/);
  await refused((log) => { delete log.total; }, /no final result/);
});

test('the bid the replay says would have won really wins, and one point more does not', () => {
  for (const bots of pairs) {
    const log = runDuel(11, bots);
    log.steps.forEach((step, index) => {
      if (step.winner === null) return;
      const loser = 1 - step.winner;
      const { bid } = winningBid(step, loser);
      if (bid === undefined) return;
      assert.equal(playOutChange(log, bots, index, loser, bid).after.steps[index].winner, loser);
      if (bid < step.ceiling) assert.notEqual(playOutChange(log, bots, index, loser, bid + 1).after.steps[index].winner, loser);
    });
  }
});

test('the turning point is the best single change: no other bid at any order does better', () => {
  const bots = [botById('sprint'), botById('falke')];
  const log = runDuel(5, bots);
  const side = 1 - log.winner;
  let best = -Infinity;
  log.steps.forEach((step, index) => { for (let bid = 0; bid <= 28; bid += 1) best = Math.max(best, playOutChange(log, bots, index, side, bid || null).gain); });
  assert.equal(findTurningPoint(log, bots).gain, best);
  assert.equal(explainOrder(log, bots, 0, log.steps[0].winner ?? 0).instead, null);
});

test('the league counts every duel twice over: 3 points a win, 1 a draw', () => {
  const table = runRoundRobin(BUILT_IN_BOTS, seedsFrom(1, 10));
  for (const row of table) {
    assert.equal(row.wins + row.draws + row.losses, (BUILT_IN_BOTS.length - 1) * 10);
    assert.equal(row.points, row.wins * 3 + row.draws);
  }
  assert.equal(table.reduce((n, row) => n + row.wins, 0), table.reduce((n, row) => n + row.losses, 0));
  assert.ok(table[0].losses > 0, 'no bot wins everything');
});

test('a comparison lists exactly the orders whose result changed', () => {
  const report = compareVersions(botById('taktik-1'), botById('taktik-2'), ['sprint', 'marge', 'falke'].map(botById), seedsFrom(1, 3));
  assert.equal(report.duels.length, 9);
  for (const duel of report.duels) {
    const listed = new Set(duel.changes.map((change) => change.step));
    duel.x.steps.forEach((step, index) => assert.equal(listed.has(index), step.winner !== duel.y.steps[index].winner || step.profit !== duel.y.steps[index].profit));
    assert.equal(duel.changes.reduce((sum, change) => sum + change.difference, 0), duel.difference);
    if (duel.changes.length) assert.equal(duel.changes[0].cause, 'direct', 'the first change in a duel has no earlier change to blame');
    for (const { step, cause, before, after } of duel.changes) {
      const inPlace = botById('taktik-2').bid(viewFromLog(before, 0));
      assert.equal(cause, inPlace === before.bids[0] ? 'knock-on' : 'direct', `step ${step}`);
      if (cause === 'knock-on') assert.notDeepEqual(before.capacityBefore, after.capacityBefore, 'a knock-on needs other capacity somewhere');
    }
  }
  assert.ok(new Set(report.changed.map((change) => change.cause)).size === 2, 'both kinds occur');
  assert.ok(report.y.points > report.x.points);
});

test('the duel in the screenshots: one order won back would have turned it', () => {
  const bots = [botById('taktik-2'), botById('marge')];
  const log = runDuel(943, bots);
  assert.deepEqual([duelLogHash(log), log.total], ['A22C51FF', [160, 161]]);
  const turn = findTurningPoint(log, bots);
  assert.deepEqual([log.steps[turn.step].playing, log.steps[turn.step].order, turn.side, turn.bid, turn.after.total], [2, 11, 0, 18, [173, 146]]);
  assert.equal(log.steps[turn.step].decidedBy, 'tie');
});

test('a second check, which calls none of the code that played the duel, passes every order and catches a log changed by hand', () => {
  for (const [i, bot] of BUILT_IN_BOTS.entries()) for (const seed of [1, 943, 5000 + i]) assert.deepEqual(brokenOrders(runDuel(seed, [bot, BUILT_IN_BOTS[(i + 3) % 10]])), []);
  const caught = (at, change) => { const log = runDuel(943, ['taktik-2', 'marge'].map(botById)); change(log.steps[at], log); return brokenOrders(log); };
  for (const [at, rule, change] of [
    [4, 'thirty orders, played twice', (step) => { step.order = 6; }],
    [59, 'the same orders in both playings', (step) => { step.ceiling += step.ceiling < 28 ? 1 : -1; }],
    [12, 'seats swapped', (step) => { step.seats = [1, 0]; }],
    [44, 'the lowest valid bid wins', (step) => { step.bids[0] = 17; }],
    [44, 'capacity spent by the winner alone', (step) => { step.capacityBefore[0] += 1; }],
    [44, 'profit is the bid minus the cost', (step) => { step.profit += 1; }],
    [59, 'profit is the bid minus the cost', (step, log) => { log.total = [log.total[0] + 1, log.total[1]]; }],
  ]) assert.deepEqual(caught(at, change), [{ step: at, rule }]);
  assert.equal(caught(3, (step) => { step.size = 6; })[0].rule, 'the size and ceiling an order can have');
});
