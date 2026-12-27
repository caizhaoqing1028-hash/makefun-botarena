// The screens in a real Chrome: every number shown is the engine's, every control does what it says.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { BUILT_IN_BOTS, botById, botLabel } from '../game/ten-built-in-bots.js';
import { runRoundRobin, seedsFrom } from '../game/round-robin-leaderboard.js';
import { runDuel } from '../game/thirty-orders-played-twice.js';
import { compareVersions } from '../game/two-versions-on-the-same-seeds.js';
import { playOutChange, winningBid } from '../game/why-an-order-was-won-or-lost.js';
import { all, close, hash, nothingOdd, open, page, shows, SHOWN, text } from './open-page.mjs';

after(close);

test('the arena steps, plays with sealed bids, and follows the keyboard', async () => {
  await open(`arena?${SHOWN}&step=45`);
  assert.equal(await text('.duel h1'), 'Round 2, order 15 of 30 3 units, ceiling 25');
  assert.equal(await hash(), 'A22C51FF');
  assert.deepEqual(await all('.score, .left, .seat'), ['125 points', '20 of 24 units left', 'Seat 2', '128 points 119 + 9', '8 − 3 = 5 units left', 'Seat 1 wins ties']);
  assert.deepEqual(await all('.tally'), ['4 of 24 loaded', '19 of 24 loaded']);
  assert.deepEqual(await all('.bid :is(h2, .big)'), ['Taktik v2 bids', '19', 'Marge bids', '18']);
  assert.deepEqual(await all('.bid li'), ['19 > cost 9', '19 ≤ ceiling 25', '3 ≤ 20 units left', 'not the lowest', '18 > cost 9', '18 ≤ ceiling 25', '3 ≤ 8 units left', 'the lowest bid']);
  assert.deepEqual(await page.evaluate('[...document.querySelectorAll(".bid li")].map((term) => term.className)'), ['tick', 'tick', 'tick', 'cross', 'tick', 'tick', 'tick', 'tick']);
  assert.deepEqual([await text('.verdict'), await text('.instead')], ['Marge wins: 18 is lower than 19', 'Taktik v2 would have won it with 17']);
  await page.click('[data-action="next"]');
  assert.equal(await text('.duel h1'), 'Round 2, order 16 of 30 1 unit, ceiling 26');
  await page.press('ArrowLeft');
  assert.equal(await text('.duel h1'), 'Round 2, order 15 of 30 3 units, ceiling 25');
  await page.click('.cell[data-step="0"]');
  assert.match(await text('.duel h1'), /^Round 1, order 1 of 30 /);
  await page.click('[data-action="play"]');
  await page.until('document.querySelectorAll(".envelope").length === 2');
  assert.deepEqual(await all('.flag'), [], 'no bid shows while the bids are sealed');
  assert.deepEqual(await page.evaluate('[...new Set([...document.querySelectorAll(".bid li")].map((term) => term.className))]'), ['open'], 'nothing is ticked before the bids are open');
  await page.until('document.querySelectorAll(".envelope").length === 0');
  await page.press(' ');
  assert.equal(await text('[data-action="play"]'), 'Play');
  await page.press('End');
  assert.deepEqual([await text('.duel h1'), await text('.verdict')], ['Round 2, order 30 of 30 2 units, ceiling 11', 'Marge wins the duel 161 to 160']);
  assert.match(await page.evaluate('location.hash'), /seed=943&a=taktik-2&b=marge&step=60/);
});

/** Whether the rules let a side's bid count: a whole number above the cost, up to the ceiling, for an order that fits. */
const counts = ({ size, ceiling, bids, capacityBefore }, side) => bids[side] !== null && bids[side] > size * 3 && bids[side] <= ceiling && size <= capacityBefore[side];

/** The four terms of a bid, judged here from the rules alone: a tick, a cross, or open where there is no valid bid to judge. */
function termsOf(step, side) {
  const { size, ceiling, bids: { [side]: bid, [1 - side]: other }, capacityBefore: { [side]: left } } = step;
  const cost = size * 3;
  const room = size <= left ? `tick ${size} ≤ ${left} units left` : `cross ${size} > ${left} units left`;
  if (bid === null) return [`open above cost ${cost}`, `open up to ceiling ${ceiling}`, room, 'open no bid'];
  const seat = step.seats.indexOf(side) + 1;
  const last = !counts(step, side) ? 'open not a valid bid' : !counts(step, 1 - side) ? 'tick only valid bid' : bid === other ? `${seat === 1 ? 'tick' : 'cross'} equal, seat ${seat}` : bid < other ? 'tick the lowest bid' : 'cross not the lowest';
  return [bid > cost ? `tick ${bid} > cost ${cost}` : `cross ${bid} ≤ cost ${cost}`, bid <= ceiling ? `tick ${bid} ≤ ceiling ${ceiling}` : `cross ${bid} > ceiling ${ceiling}`, room, last];
}

/** Who gets an order and why, judged from the rules alone. */
function verdictOf(step, names) {
  const valid = [0, 1].filter((side) => counts(step, side));
  if (valid.length === 0) return step.size * 3 >= step.ceiling ? 'No bid can be valid: nobody gets it' : 'No valid bid: nobody gets it';
  if (valid.length === 1) return `${names[valid[0]]} wins with ${step.bids[valid[0]]}, the only valid bid`;
  if (step.bids[0] === step.bids[1]) return `Equal bids go to seat 1: ${names[step.seats[0]]} wins`;
  return `${names[step.bids[0] < step.bids[1] ? 0 : 1]} wins: ${Math.min(...step.bids)} is lower than ${Math.max(...step.bids)}`;
}

/** What the bot without the order could have done, judged from the rules alone. */
function insteadOf(step, names) {
  const valid = [0, 1].filter((side) => counts(step, side));
  const cost = step.size * 3;
  if (valid.length === 0) return cost >= step.ceiling ? `Its cost of ${cost} reaches its ceiling of ${step.ceiling}` : 'Any valid bid would have won it';
  const loser = 1 - step.winner;
  if (step.size > step.capacityBefore[loser]) return `${names[loser]} has no room for ${step.size} unit${step.size === 1 ? '' : 's'}`;
  const enough = step.seats[0] === loser ? step.bids[step.winner] : step.bids[step.winner] - 1; // seat 1 wins equal bids, seat 2 has to go one lower
  return enough > cost ? `${names[loser]} would have won it with ${enough}` : `${names[loser]} had no lower valid bid`;
}

test('every number and every crate on the arena is the engine\'s, order by order', async () => {
  for (const [seed, a, b] of [[943, 'taktik-2', 'marge'], [5, 'zufall', 'sprint'], [31, 'falke', 'taktik-1']]) {
    await open(`arena?seed=${seed}&a=${a}&b=${b}&step=1`);
    const shown = await page.evaluate(`(() => {
      const read = (root, selector) => root.querySelector(selector).textContent.replace(/\\s+/g, ' ').trim();
      const count = (root, selector) => root.querySelectorAll(selector).length;
      return Array.from({ length: 60 }, (_, i) => {
        if (i > 0) document.querySelector('[data-action="next"]').click();
        return { trucks: [...document.querySelectorAll('.truck')].map((truck) => [read(truck, '.seat'), read(truck, '.score'), read(truck, '.left'), count(truck, '.cargo image'), count(truck, '.fresh')]),
          bids: [...document.querySelectorAll('.bid')].map((bid) => [read(bid, 'h2'), read(bid, 'p'), [...bid.querySelectorAll('li')].map((term) => term.className + ' ' + term.textContent.replace(/\\s+/g, ' ').trim())]),
          verdict: read(document, '.verdict'), instead: read(document, '.instead'), crates: count(document, '.ruler [href="art/crate.webp"]'), blocks: count(document, '.ruler [href="art/block.webp"]'), calls: [...document.querySelectorAll('.contract tr')].map((row) => [...row.children].map((cell) => cell.textContent.trim())) };
      });
    })()`);
    const { steps } = runDuel(seed, [botById(a), botById(b)]);
    const names = [a, b].map((id) => botLabel(botById(id)));
    steps.forEach((step, i) => {
      const trucks = [0, 1].map((side) => {
        const [won, left, total, seat] = [step.winner === side, step.capacityBefore[side], step.totalAfter[side], step.seats.indexOf(side) + 1];
        return [seat === 1 ? 'Seat 1 wins ties' : 'Seat 2', won ? `${total}points${total - step.profit} + ${step.profit}` : `${total}points`,
          `${won ? `${left} − ${step.size} = ${left - step.size}` : `${left} of 24`} units left`, 24 - step.capacityAfter[side], won ? step.size : 0];
      });
      assert.deepEqual(shown[i].trucks, trucks, `seed ${seed}, step ${i + 1}`);
      assert.deepEqual(shown[i].bids, [0, 1].map((side) => [`${names[side]} ${step.bids[side] === null ? 'passes' : 'bids'}`, `${step.bids[side] ?? '–'}`, termsOf(step, side)]), `seed ${seed}, step ${i + 1}`);
      if (i < 59) assert.deepEqual([shown[i].verdict, shown[i].instead], [verdictOf(step, names), insteadOf(step, names)]);
      assert.deepEqual([shown[i].crates, shown[i].blocks], [step.size, step.profit]);
      const luck = a === 'zufall'; // the one bot that asks for random
      const end = luck ? '}, random)' : '})';
      const call = (name, size, ceiling, capacity, ordersLeft, answer) => [name, 'bid({', `size: ${size},`, `ceiling: ${ceiling},`, `capacity: ${capacity},`, `ordersLeft: ${ordersLeft}`, `${end}${answer}`];
      assert.deepEqual(shown[i].calls, [call('Bot interface', '1–5', '8–28', '0–24', '0–29', `: number | null${luck ? '' : ' null is a pass'}`),
        ...[0, 1].map((side) => call(names[side], step.size, step.ceiling, step.capacityBefore[side], 30 - step.order, ` returned ${step.bids[side]}`))], 'the interface shows what the engine gave each bot and what it got back');
    });
  }
});

test('the seed and the bots can be changed, and a wrong seed says so', async () => {
  await open(`arena?${SHOWN}&step=45`);
  await page.fill('[name="seed"]', '7');
  await page.until('location.hash.includes("seed=7&")');
  const other = await hash();
  assert.match(other, /^[0-9A-F]{8}$/);
  assert.notEqual(other, 'A22C51FF');
  await page.fill('select[data-side="0"]', 'sprint');
  await page.until('location.hash.includes("a=sprint")');
  assert.notEqual(await hash(), other);
  await page.fill('[name="seed"]', 'twelve');
  await page.until('document.querySelector(".notice") !== null');
  assert.match(await text('.notice'), /whole number/);
  await page.click('[data-random]');
  await page.until('document.querySelector(".notice") === null');
  await open(`arena?${SHOWN}`);
  assert.equal(await hash(), 'A22C51FF', 'the same seed and bots give the same hash again');
});

test('the replay explains an order, tries other bids, and finds the turning point', async () => {
  await open(`replay?${SHOWN}&step=1`);
  assert.equal(await text('[data-action="turn"]'), 'Turning point: step 41');
  await page.click('[data-action="turn"]');
  assert.deepEqual([await text('.step'), await text('[data-action="turn"]')], ['Step 41 of 60', 'This is the turning point']);
  assert.deepEqual(await all('.headline > *'), ['Round 2, order 11: Taktik v2 lost on equal bids to seat 1', '18 would have won it, and the duel 173 to 146']);
  await page.click('.ledger .bid.a [aria-label="One point less"]');
  assert.equal(await text('.headline p'), 'With 18 it wins +9, and the duel ends 173 to 146');
  await page.press('ArrowRight');
  assert.match(await text('.headline h1'), /^Round 2, order 12/);
  await page.click('nav a[href="#/arena"]');
  await shows('.duel h1', 'Round 2, order 12 of 30 1 unit, ceiling 15');
});

test('under the ruler stand the points of all 60 orders: each row adds up to its score, both rows to the total', async () => {
  const { steps } = runDuel(943, [botById('taktik-2'), botById('marge')]);
  await open(`arena?${SHOWN}&step=45`);
  const cells = await page.evaluate('[...document.querySelectorAll(".cells .cell")].map((cell) => [cell.classList[1], cell.textContent])');
  assert.deepEqual(cells, steps.map(({ winner, profit }, i) => (i >= 45 ? ['later', ''] : winner === null ? ['nobody', '–'] : [['a', 'b'][winner], `${profit}`])));
  const won = (row, colour) => row.filter(([side]) => side === colour).reduce((sum, [, points]) => sum + Number(points), 0);
  const scores = [cells.slice(0, 30), cells.slice(30)].map((row) => [won(row, 'a'), won(row, 'b')]);
  assert.deepEqual(scores, [[98, 61], [27, 67]]);
  assert.deepEqual(await all('.strip-points'), ['98 : 61', '27 : 67', '125 : 128']);
  assert.deepEqual(await all('.numbers span'), Array.from({ length: 30 }, (_, i) => `${i + 1}`));
  assert.deepEqual([await text('.cells .cell.now'), await text('.numbers .now')], ['9', '15']);
});

test('the line on the replay is the lead the engine counted, and the dashed one the duel with the other bid', async () => {
  const bots = [botById('taktik-2'), botById('marge')];
  const log = runDuel(943, bots);
  const lead = ({ totalAfter: [a, b] }) => a - b;
  const leads = log.steps.map(lead);
  const change = playOutChange(log, bots, 40, 0, 18).after;
  const other = change.steps.slice(40).map(lead);
  const [top, bottom] = [Math.max(...leads, ...other), Math.min(...leads, ...other)];
  const points = (list, from) => list.flatMap((one, i) => [Number((((top - one) / (top - bottom)) * 100).toFixed(2)), from + i + 1]);
  const drawn = (kind) => page.evaluate(`document.querySelector('.lead .${kind}').getAttribute('d').match(/[VH][\\d.]+/g).map((move) => Number(move.slice(1)))`);
  await open(`replay?${SHOWN}&step=41`);
  assert.deepEqual(await drawn('line'), points(leads, 0));
  assert.deepEqual(await drawn('apart'), points(other, 40));
  assert.deepEqual(await all('.ends p'), [`With 18 ${change.total.join(' : ')}`, `As played ${log.total.join(' : ')}`]);
  assert.equal(await text('.controls .step'), 'Step 41 of 60');
  const places = await page.evaluate(`(() => { const [line, now] = ['.lead', '.band .now'].map((one) => document.querySelector(one).getBoundingClientRect()); return [(now.left + now.width / 2 - line.left) / line.width * 60, document.querySelector('.lead .here').getAttribute('x')]; })()`);
  assert.ok(Math.abs(places[0] - 40.5) < 0.1 && places[1] === '40', `the open order stands under its place on the line: ${places}`);
  await page.click('.band .cell[data-step="8"]');
  assert.match(await text('.headline h1'), /^Round 1, order 9/);
  const stuck = log.steps.findIndex((step) => winningBid(step, 1 - (step.winner ?? log.winner)).blocked);
  await open(`replay?${SHOWN}&step=${stuck + 1}`);
  assert.deepEqual([await all('.ends p'), await all('.lead .apart')], [['As played 160 : 161'], []], `no other bid could have won step ${stuck + 1}`);
});

test('the ledger on the replay is the log, line by line', async () => {
  const { steps } = runDuel(943, [botById('taktik-2'), botById('marge')]);
  const lines = (from) => steps.slice(from, from + 3).map((step) => [step.playing, step.order, step.size, step.ceiling, ...step.bids.map((bid) => bid ?? 'pass'), step.winner === null ? 'nobody' : `${['Taktik v2', 'Marge'][step.winner]} +${step.profit}`, step.capacityAfter.join(' : '), step.totalAfter.join(' : ')].map(String));
  for (const [step, from] of [[1, 0], [2, 0], [18, 16], [41, 39], [60, 57]]) {
    await open(`replay?${SHOWN}&step=${step}`);
    const shown = await page.evaluate(`[...document.querySelectorAll('.ledger tbody tr')].map((row) => [...row.cells].map((cell) => cell.innerText.replace(/[−+]?\\s*\\n\\s*[−+]?/g, '').trim()))`);
    assert.deepEqual(shown.map((row) => row.map((cell) => cell.replace(/^−\s*|\s*\+$/g, ''))), lines(from), `step ${step}`);
  }
  await page.click('.ledger tbody tr:first-child');
  await page.until('location.hash.endsWith("step=58")');
});

test('the replay plays the duel again from its seed and shows both hashes, and the label makes room for a long seed', async () => {
  const label = () => page.evaluate('[...document.querySelectorAll(".label > *")].filter((field) => !field.matches(".dice")).map((field) => field.innerText.replace(/\\s+/g, " ").trim())');
  await open(`arena?${SHOWN}`);
  assert.deepEqual(await label(), ['Seed', 'Log hash same when re-run A22C51FF', 'Orders follow the rules 60 of 60']);
  await open(`replay?${SHOWN}`);
  assert.deepEqual(await label(), ['Seed', 'Log hash A22C51FF', 'Re-run from the seed A22C51FF']);
  for (const [screen, fields] of [['arena', 2], ['replay', 3]]) {
    await open(`${screen}?seed=123456&a=taktik-2&b=marge`);
    assert.equal((await label()).length, fields);
    assert.ok(await page.evaluate('document.querySelector("header").offsetHeight < 100'), `the label on the ${screen} stays one line high`);
  }
});

test('one line on the arena states every rule with the engine\'s numbers, and all of it is in sight', async () => {
  await open(`arena?${SHOWN}`);
  assert.deepEqual(await all('.the-rules span'), ['30 orders × 2, seats swapped', '1–5 units', 'Ceiling 8–28', 'Cost 3 a unit', 'Capacity 24 each', 'Lowest valid sealed bid wins', 'Tie: seat 1', 'No valid bid: nobody']);
  const [first, last, left, right] = await page.evaluate('(() => { const [line, one] = [".the-rules", ".waybill"].map((box) => document.querySelector(box)); const words = [...line.children].map((word) => word.getBoundingClientRect()); const room = one.getBoundingClientRect(); return [words[0].left, words.at(-1).right, room.left, room.right]; })()');
  assert.ok(first >= left - 1 && last <= right + 1, `the line runs from ${first} to ${last}, the page from ${left} to ${right}`);
});

test('the leaderboard has wins, draws, losses, points and averages, they add up, and a square opens its duel', async () => {
  await open('leaderboard');
  const rows = await page.evaluate('[...document.querySelectorAll(".places tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent.trim()))');
  const [places, squares] = [rows.map((row) => row.slice(0, 7)), rows.map((row) => row.slice(7).map(Number))];
  const moods = await page.evaluate('[...document.querySelectorAll(".places tbody tr")].map((row) => [...row.querySelectorAll(".versus")].map((cell) => cell.className.split(" ").at(-1)))');
  assert.deepEqual(await page.evaluate('[...document.querySelectorAll(".places thead th")].map((head) => head.textContent)'), ['', '10 bots', 'W', 'D', 'L', 'Points', 'Avg', ...BUILT_IN_BOTS.map((_, i) => String(i + 1))]);
  const league = runRoundRobin(BUILT_IN_BOTS, seedsFrom(1, 100));
  assert.deepEqual(places.map(([, ...shown]) => shown), league.map((row) => [botLabel(row.bot), row.wins, row.draws, row.losses, row.points, row.average.toFixed(0)].map(String)));
  places.forEach((row, i) => {
    const [won, drawn, lost, points] = row.slice(2, 6).map(Number);
    const beaten = squares[i]; // of 100 duels against each, nothing against itself
    assert.deepEqual([won + drawn + lost, won * 3 + drawn], [900, points], 'nine rivals, 100 duels each; 3 points a win, 1 a draw');
    assert.equal(beaten.reduce((sum, wins) => sum + wins, 0), won, 'a row of squares adds up to the wins');
    assert.equal(beaten.reduce((sum, wins, j) => (j === i ? sum : sum + 100 - wins - squares[j][i]), 0), drawn, 'what neither of a pair won was drawn');
    assert.deepEqual(moods[i], beaten.map((wins, j) => (j === i ? 'self' : wins > squares[j][i] ? 'up' : wins < squares[j][i] ? 'down' : 'even')), 'the colour says who won more');
  });
  assert.deepEqual(await all('.label p b'), ['4,500', '270,000']);
  assert.deepEqual(await all('.league > .over > *, .league > [data-part="sum"]'), ['Round robin: Taktik v2 leads', 'Duels won of 100 against each bot', 'Win 3 points, draw 1: 687 × 3 + 2 = 2063. Only Falke beats Taktik v2.']);
  await open(`arena?${SHOWN}`);
  await page.until('document.querySelector(".door b") !== null');
  assert.equal(await text('.door'), 'Compare Taktik v1 v2: 7 34 wins', 'the way to the comparison says what the newer version won');
  await page.click('nav a[href="#/leaderboard"]');
  await page.until('document.querySelector(".places") !== null');
  await page.fill('[name="count"]', '3');
  await shows('.label p', '135');
  await page.click('.places .versus.down button');
  await page.until('location.hash.startsWith("#/arena?seed=1&")');
});

test('the score sheets are the engine\'s, filled where the duel was won, and the total line adds up for every duel', async () => {
  await open('compare');
  const { duels, changed } = compareVersions(...['taktik-1', 'taktik-2'].map(botById), ['sprint', 'marge', 'falke'].map(botById), seedsFrom(1, 20));
  const cells = await page.evaluate('[...document.querySelectorAll(".seeds button")].map((seed) => [...seed.querySelectorAll("b")].map((cell) => [Number(cell.textContent), cell.className]))');
  assert.deepEqual(cells, duels.map(({ x, y }) => [x, y].map(({ total, winner }) => [total[0], { 0: 'won', null: 'drawn' }[winner] ?? ''])));
  assert.deepEqual(await all('.wins'), ['Wins 4 16', 'Wins 2 16', 'Wins 1 2']);
  const mean = (version) => (duels.reduce((sum, duel) => sum + duel[version].total[0], 0) / duels.length).toFixed(0);
  assert.equal(await text('.compare [data-part="head"] p'), `Average ${mean('x')} ${mean('y')}. 1,394 orders changed: 631 by v2's choice, 763 as a knock-on.`);
  assert.equal(changed.length, 1394);
  for (let duel = 0; duel < duels.length; duel += 1) {
    await page.click(`[data-pick="${duel}"]`);
    const [before, lost, won, after] = (await text('.sum')).match(/\d+/g).map(Number);
    assert.deepEqual([before, before - lost + won, after], [duels[duel].x.total[0], duels[duel].y.total[0], duels[duel].y.total[0]]);
  }
});

const RIVALS = ['sprint', 'marge', 'falke'];
/** The comparison as the table below the league has to show it, worked out from the duels' own logs. */
function glanceOf(older, newer) {
  const total = (points) => `${points < 0 ? '−' : '+'}${Math.abs(points).toLocaleString('en')}`;
  const did = ({ winner, bids: [bid], size, capacityBefore: [left], decidedBy }) => (winner === 0 ? `won at ${bid}` : size > left ? 'no capacity' : bid === null ? 'passed' : `${decidedBy === 'tie' ? 'tied' : 'lost'} at ${bid}`);
  const points = (step) => (step.winner === 0 ? step.bids[0] - 3 * step.size : 0);
  let count = 0;
  const rivals = RIVALS.map((id) => {
    const wins = [0, 0]; const changes = []; let sum = 0;
    for (const seed of seedsFrom(1, 20)) {
      const logs = [older, newer].map((version) => runDuel(seed, [version, id].map(botById)));
      logs.forEach(({ winner }, i) => { wins[i] += winner === 0 ? 1 : 0; });
      sum += logs[1].total[0] - logs[0].total[0];
      logs[0].steps.forEach((before, at) => {
        const after = logs[1].steps[at];
        if (before.winner !== after.winner || (after.winner !== null && before.bids[after.winner] !== after.bids[after.winner])) changes.push({ seed, before, after, gain: points(after) - points(before) });
      });
    }
    count += changes.length;
    const first = (best) => changes.filter(({ gain }) => gain === best).sort((p, q) => p.before.playing - q.before.playing)[0];
    const gains = changes.map(({ gain }) => gain);
    const examples = [first(Math.max(...gains)), first(Math.min(...gains))].map(({ seed, before, after, gain }) => [`Seed ${seed}, order ${before.order}`, did(before), did(after), total(gain)]);
    return { line: [botLabel(botById(id)), `${wins[0]} ${wins[1]}`, total(sum), ...examples[0]], worst: { id, by: Math.min(...gains), example: examples[1] }, wins, sum };
  });
  const add = (what) => rivals.reduce((sum, rival) => sum + what(rival), 0);
  const lowest = Math.min(...rivals.map(({ worst }) => worst.by));
  const { id, example } = rivals.map(({ worst }) => worst).filter(({ by }) => by === lowest).sort((p, q) => p.playing - q.playing)[0];
  return { rows: [...rivals.map(({ line }) => line), [botLabel(botById(id)), 'biggest loss', ...example]], sum: [`${add(({ wins }) => wins[0])} ${add(({ wins }) => wins[1])}`, `${total(add(({ sum }) => sum))} points`, `${count.toLocaleString('en')} of 3,600 orders changed`] };
}
const glance = () => page.evaluate(`(() => { const words = (list) => [...list].map((one) => one.innerText.replace(/\\s+/g, ' ').trim()); return { rows: [...document.querySelectorAll('.turned tbody tr')].map((row) => words(row.children)), sum: words(document.querySelectorAll('.glance .outcome > :not(b + p)')) }; })()`);

test('below the league stands the same comparison: against each rival the wins, the points, the biggest gain and the biggest loss, and what they add up to', async () => {
  await open('leaderboard');
  const want = glanceOf('taktik-1', 'taktik-2');
  assert.deepEqual(await all('.glance h2'), ['Version comparison: Taktik v1 v2']);
  assert.deepEqual(await all('.outcome > *, .turned thead th'), ['7 34', 'wins of 60 duels the same 3 opponents × 20 seeds', '+2,886 points', '1,394 of 3,600 orders changed', 'Opponent', 'Wins', 'Score', 'Orders that changed most', 'Taktik v1', 'Taktik v2', 'Points']);
  const shown = await glance();
  assert.deepEqual(shown, want);
  assert.deepEqual([shown.rows[0], shown.rows[3], shown.sum], [['Sprint', '4 16', '+1,316', 'Seed 3, order 25', 'no capacity', 'won at 18', '+15'], ['Marge', 'biggest loss', 'Seed 4, order 7', 'won at 19', 'passed', '−10'], ['7 34', '+2,886 points', '1,394 of 3,600 orders changed']]);
  await page.click('.turned tr:nth-child(3) [data-open] button');
  const [seed, order] = want.rows[2][3].match(/\d+/g);
  await page.until(`location.hash.startsWith("#/replay?seed=${seed}&a=taktik-2&b=falke&step=${order}")`);
});

test('the panel follows the versions picked on the comparison screen: turned round, every gain is a loss', async () => {
  await open('compare');
  await page.fill('[name="y"]', 'taktik-1');
  await page.fill('[name="x"]', 'taktik-2');
  await page.until('/v2 wins? 34/.test(document.querySelector(".compare h1").textContent) || /34/.test(document.querySelector(".compare h1").textContent)');
  await page.click('nav a[href="#/leaderboard"]');
  await page.until('document.querySelector(".glance h2")?.textContent.startsWith("Version comparison: Taktik v2")');
  const want = glanceOf('taktik-2', 'taktik-1');
  assert.deepEqual(await glance(), want);
  assert.deepEqual([want.rows[3].slice(2), want.sum], [['Seed 3, order 25', 'won at 18', 'no capacity', '−15'], ['34 7', '−2,886 points', '1,394 of 3,600 orders changed']]);
});

test('the comparison follows the picked duel, and a changed order opens its replay', async () => {
  await open('compare');
  assert.match(await text('.compare h2'), /^Sprint, seed 15: 16 orders changed/);
  await page.click('[data-pick="0"]');
  assert.match(await text('.compare h2'), /^Sprint, seed 1:/);
  const count = Number(/(\d+) orders? changed/.exec(await text('.compare h2'))[1]);
  assert.equal((await all('.change')).length, count);
  assert.equal((await all('.changes tbody tr')).length, count);
  await page.click('.change');
  await page.until('location.hash.startsWith("#/replay?seed=1&a=taktik-2&b=sprint")');
  await open('compare');
  await page.fill('[name="y"]', 'marge');
  await shows('.compare h1', 'Marge');
});

test('an address nobody would write still opens a working screen', async () => {
  for (const odd of ['nowhere', 'toString', '__proto__', 'arena?seed=abc&step=x', 'arena?a=__proto__&b=nobody', 'replay?seed=%E0%A4%A&step=999']) {
    await open(odd);
    assert.ok(await page.evaluate('document.querySelector("h1")?.innerText.length > 5'), odd);
  }
});

test('on a phone nothing sticks out sideways', async () => {
  await page.size(390, 800);
  for (const route of [`arena?${SHOWN}&step=45`, `replay?${SHOWN}&step=41`, 'leaderboard', 'compare', 'developer']) {
    await open(route);
    assert.deepEqual([route, await page.evaluate('document.scrollingElement.scrollWidth')], [route, 390]);
  }
  await page.size(1280, 800);
});

test('the longest name a typed bot can have stays inside its panels, in a wide window and on a phone', async () => {
  const id = 'mine:WWWWMMMMWWWWMMMM:12';
  await open('developer');
  await page.evaluate(`localStorage.setItem('botarena.my-bots', JSON.stringify([{ id: '${id}', name: 'WWWWMMMMWWWWMMMM', version: 12, source: 'export default (view) => (view.size > view.capacity ? null : view.size * 3 + 2);' }]))`);
  for (const [width, height] of [[1280, 800], [390, 800]]) {
    await page.size(width, height);
    for (const pair of [`a=${encodeURIComponent(id)}&b=zufall`, `a=zufall&b=${encodeURIComponent(id)}`]) {
      await open(`arena?seed=943&${pair}&step=1`);
      assert.ok((await all('.contract tbody th')).includes('WWWWMMMMWWWWMMMM v12'));
      const over = await page.evaluate('[document.scrollingElement, ...document.querySelectorAll(".contract, .door, .truck, .bid, .verdict, .strip")].filter((panel) => panel.scrollWidth > panel.clientWidth + 1).map((panel) => panel.className || panel.tagName)');
      assert.deepEqual([width, pair, over], [width, pair, []]);
    }
  }
  await page.size(1280, 800);
  await page.evaluate('localStorage.clear()');
});

test('the page asks nobody else for anything and reports no errors', nothingOdd);
