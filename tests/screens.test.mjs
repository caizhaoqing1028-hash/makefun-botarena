// The screens in a real Chrome: every number shown is the engine's, every control does what it says.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { botById, botLabel } from '../game/ten-built-in-bots.js';
import { seedsFrom } from '../game/round-robin-leaderboard.js';
import { runDuel } from '../game/thirty-orders-played-twice.js';
import { compareVersions } from '../game/two-versions-on-the-same-seeds.js';
import { playOutChange, winningBid } from '../game/why-an-order-was-won-or-lost.js';
import { all, close, hash, nothingOdd, open, page, shows, SHOWN, text } from './open-page.mjs';

after(close);

test('the arena steps, plays with sealed bids, and follows the keyboard', async () => {
  await open(`arena?${SHOWN}&step=45`);
  assert.equal(await text('.order-line h1'), 'Playing 2 of 2, order 15 of 30');
  assert.equal(await hash(), 'A22C51FF');
  assert.deepEqual(await all('.truck .figure b'), ['9 < 19 ≤ 25', '125', '20', '9 < 18 ≤ 25', '119 + 9 = 128', '8 − 3 = 5']);
  assert.equal(await text('.verdict'), 'Marge wins: 18 is lower than 19');
  await page.click('[data-action="next"]');
  assert.equal(await text('.order-line h1'), 'Playing 2 of 2, order 16 of 30');
  await page.press('ArrowLeft');
  assert.equal(await text('.order-line h1'), 'Playing 2 of 2, order 15 of 30');
  await page.click('.cell[data-step="0"]');
  assert.equal(await text('.order-line h1'), 'Playing 1 of 2, order 1 of 30');
  await page.click('[data-action="play"]');
  await page.until('document.querySelectorAll(".envelope").length === 2');
  assert.deepEqual(await all('.flag'), [], 'no bid shows while the bids are sealed');
  await page.until('document.querySelectorAll(".envelope").length === 0');
  await page.press(' ');
  assert.equal(await text('[data-action="play"]'), 'Play');
  await page.press('End');
  assert.equal(await text('.order-line h1'), 'Playing 2 of 2, order 30 of 30');
  assert.match(await page.evaluate('location.hash'), /seed=943&a=taktik-2&b=marge&step=60/);
});

test('every number and every crate on the arena is the engine\'s, order by order', async () => {
  for (const [seed, a, b] of [[943, 'taktik-2', 'marge'], [5, 'zufall', 'sprint'], [31, 'falke', 'taktik-1']]) {
    await open(`arena?seed=${seed}&a=${a}&b=${b}&step=1`);
    const shown = await page.evaluate(`(() => {
      const read = (root, selector) => root.querySelector(selector).textContent.replace(/\\s+/g, ' ').trim();
      const count = (root, selector) => root.querySelectorAll(selector).length;
      return Array.from({ length: 60 }, (_, i) => {
        if (i > 0) document.querySelector('[data-action="next"]').click();
        return { trucks: [...document.querySelectorAll('.truck')].map((truck) => [read(truck, '.seat'), read(truck, '.board .figure b'), read(truck, '.score b'), read(truck, '.hold b'), count(truck, '.cargo image'), count(truck, '.fresh')]),
          crates: count(document, '.ruler [href="art/crate.webp"]'), blocks: count(document, '.ruler [href="art/block.webp"]'), calls: [...document.querySelectorAll('.call')].map((line) => line.textContent.replace(/\\s+/g, ' ').trim()), before: [...document.querySelectorAll('.before p')].map((line) => line.textContent) };
      });
    })()`);
    const { steps } = runDuel(seed, [botById(a), botById(b)]);
    steps.forEach((step, i) => {
      const expected = [0, 1].map((side) => {
        const [won, bid, left, total] = [step.winner === side, step.bids[side], step.capacityBefore[side], step.totalAfter[side]];
        return [`Seat ${step.seats.indexOf(side) + 1}`, bid === null ? 'Pass' : `${step.size * 3} < ${bid} ≤ ${step.ceiling}`, won ? `${total - step.profit} + ${step.profit} = ${total}` : `${total}`,
          won ? `${left} − ${step.size} = ${left - step.size}` : `${left}`, 24 - step.capacityAfter[side], won ? step.size : 0];
      });
      assert.deepEqual(shown[i].trucks, expected, `seed ${seed}, step ${i + 1}`);
      assert.deepEqual([shown[i].crates, shown[i].blocks], [step.size, step.profit]);
      const before = steps.slice(Math.max(0, i - 2), i).reverse().flatMap(({ order, bids, winner, profit }) => [`Order ${order}`, bids.map((bid) => bid ?? 'pass').join(' : '), winner === null ? 'nobody' : `${botLabel(botById([a, b][winner]))} +${profit}`]);
      assert.deepEqual(shown[i].before, i === 0 ? ['The first order'] : before);
      shown[i].calls.forEach((line, side) => assert.ok(line.includes(`bid({ size: ${step.size}, ceiling: ${step.ceiling}, capacity: ${step.capacityBefore[side]}, ordersLeft: ${30 - step.order} }`) && line.endsWith(`returned ${step.bids[side]}`), line));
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
  await page.click('[data-action="turn"]');
  assert.deepEqual(await all('.headline > *'), ['Order 11, playing 2: Taktik v2 lost on equal bids to seat 1', '18 would have won it, and the duel 173 to 146']);
  await page.click('.ledger .bid.a [aria-label="One point less"]');
  assert.equal(await text('.headline p'), 'With 18 it wins +9, and the duel ends 173 to 146');
  await page.press('ArrowRight');
  assert.match(await text('.headline h1'), /^Order 12, playing 2/);
  await page.click('[data-action="arena"]');
  assert.equal(await text('.order-line h1'), 'Playing 2 of 2, order 12 of 30');
});

test('under the ruler stand all 60 orders: a box a unit, in the colour of who won, the ones to come pale', async () => {
  const { steps } = runDuel(943, [botById('taktik-2'), botById('marge')]);
  const colour = (step, i) => (i >= 45 ? 'later' : ['a', 'b'][step.winner] ?? 'nobody');
  await open(`arena?${SHOWN}&step=45`);
  const stacks = await page.evaluate(`[...document.querySelectorAll('.stacks .cell')].map((cell) => {
    const [width, height] = getComputedStyle(cell).backgroundSize.split(' ');
    return [cell.classList[1], Number(cell.style.getPropertyValue('--n')), parseFloat(height) / parseFloat(getComputedStyle(document.documentElement).fontSize)];
  })`);
  assert.deepEqual(stacks.map(([side, boxes]) => [side, boxes]), steps.map((step, i) => [colour(step, i), step.size]));
  const box = stacks[0][2] / steps[0].size;
  for (const [, boxes, height] of stacks) assert.ok(Math.abs(height - boxes * box) < 0.02, `${boxes} boxes stand ${height} high`);
  assert.deepEqual(stacks.slice(0, 30).map(([, boxes]) => boxes), stacks.slice(30).map(([, boxes]) => boxes), 'both playings show the same orders');
  assert.deepEqual(await all('.strip-points'), ['98 : 61', '27 : 67']);
  assert.equal(await text('.stacks .now'), '15');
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
  assert.match(await text('.headline h1'), /^Order 9, playing 1/);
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

test('the label says when a second run gave the same hash, and makes room for a long seed', async () => {
  const label = () => page.evaluate('["span", ".stamp", ".barcode"].map((one) => [...document.querySelectorAll(".label " + one)].map((found) => found.textContent.replace(/\\s+/g, " ").trim() || "drawn"))');
  await open(`arena?${SHOWN}`);
  assert.deepEqual(await label(), [['Seed', 'Log hash same when re-run'], [], ['drawn']]);
  await open(`replay?${SHOWN}`);
  assert.deepEqual(await label(), [['Seed', 'Log hash', 'Re-run:same hash'], ['Re-run:same hash'], []]);
  for (const screen of ['arena', 'replay']) {
    await open(`${screen}?seed=123456&a=taktik-2&b=marge`);
    assert.deepEqual(await label(), [['Seed', 'Log hash same when re-run'], [], []]);
    assert.ok(await page.evaluate('document.querySelector("header").offsetHeight < 100'), 'the label stays one line high');
  }
});

test('the leaderboard adds up, and a square opens its duel', async () => {
  await open('leaderboard');
  const rows = await page.evaluate('[...document.querySelectorAll(".places tbody tr")].map((row) => [".versus", "td:not(.rank, .versus)"].map((cells) => [...row.querySelectorAll(cells)].map((cell) => Number(cell.textContent))))');
  assert.equal(rows.length, 10);
  rows.forEach(([squares, [won, drawn, points]], i) => {
    assert.deepEqual([squares.reduce((sum, wins) => sum + wins, 0), won * 3 + drawn], [won, points], 'a row of squares adds up to the wins, wins and draws to the points');
    assert.equal(squares.reduce((sum, wins, j) => (j === i ? sum : sum + 100 - wins - rows[j][0][i]), 0), drawn, 'what neither of a pair won of its 100 duels was drawn');
  });
  assert.deepEqual(await all('.label p b'), ['4,500', '270,000']);
  await open(`arena?${SHOWN}`);
  assert.match(await text('.doors'), /10 bots, 4,500 duels: Taktik v2 1st, Marge 2nd/, 'the arena names both places');
  await page.click('.doors a');
  await page.until('document.querySelector(".places") !== null');
  await page.fill('[name="count"]', '3');
  await shows('.label p', '135');
  await page.click('.versus.down button');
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

test('beside the table stands the same comparison, with every changed order of one duel', async () => {
  const { duels } = compareVersions(...['taktik-1', 'taktik-2'].map(botById), ['sprint', 'marge', 'falke'].map(botById), seedsFrom(1, 20));
  const { changes, x, y } = duels[14];
  await open('leaderboard');
  assert.deepEqual(await all('.glance h2, .glance h3'), ['Taktik v1 wins 7, v2 wins 34', 'Sprint, seed 15: a loss became a win']);
  assert.deepEqual(await all('.against li'), ['Sprint 4 16', 'Marge 2 16', 'Falke 1 2']);
  const earned = ({ winner, profit }) => (winner === 0 ? `+${profit}` : '0');
  const shown = await page.evaluate('[...document.querySelectorAll(".changed li[class]:not(.heading)")].map((row) => [row.className, ...[...row.querySelectorAll("em, b")].map((cell) => cell.textContent)])');
  assert.deepEqual(shown, changes.map(({ before, after, cause }) => [cause, `${before.order}`, earned(before), earned(after)]));
  const [was, lost, won, is] = /(\d+) − (\d+) \+ (\d+) = (\d+)$/.exec(await text('.glance .sum')).slice(1).map(Number);
  assert.deepEqual([was, was - lost + won, is], [x.total[0], is, y.total[0]]);
  assert.deepEqual([x.winner, y.winner], [1, 0]);
  await page.click('.changed button');
  await page.until('location.hash.startsWith("#/replay?seed=15&a=taktik-2&b=sprint")');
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

test('the page asks nobody else for anything and reports no errors', nothingOdd);
