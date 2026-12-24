// The screens in a real Chrome: every number shown is the engine's, every control does what it says.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { botById, botLabel } from '../game/ten-built-in-bots.js';
import { seedsFrom } from '../game/round-robin-leaderboard.js';
import { runDuel } from '../game/thirty-orders-played-twice.js';
import { compareVersions } from '../game/two-versions-on-the-same-seeds.js';
import { playOutChange } from '../game/why-an-order-was-won-or-lost.js';
import { all, close, hash, nothingOdd, open, page, shows, SHOWN, text } from './open-page.mjs';

after(close);

test('the arena steps, plays with sealed bids, and follows the keyboard', async () => {
  await open(`arena?${SHOWN}&step=45`);
  assert.equal(await text('.order-line h1'), 'Playing 2, order 15 of 30');
  assert.equal(await hash(), 'A22C51FF');
  assert.deepEqual(await all('.truck .figure b'), ['9 < 19 ≤ 25', '125', '20', '9 < 18 ≤ 25', '119 + 9 = 128', '8 − 3 = 5']);
  assert.equal(await text('.verdict'), 'Marge wins: 18 is lower than 19');
  await page.click('[data-action="next"]');
  assert.equal(await text('.order-line h1'), 'Playing 2, order 16 of 30');
  await page.press('ArrowLeft');
  assert.equal(await text('.order-line h1'), 'Playing 2, order 15 of 30');
  await page.click('.cell[data-step="0"]');
  assert.equal(await text('.order-line h1'), 'Playing 1, order 1 of 30');
  await page.click('[data-action="play"]');
  await page.until('document.querySelectorAll(".envelope").length === 2');
  assert.deepEqual(await all('.flag'), [], 'no bid shows while the bids are sealed');
  await page.until('document.querySelectorAll(".envelope").length === 0');
  await page.press(' ');
  assert.equal(await text('[data-action="play"]'), 'Play');
  await page.press('End');
  assert.equal(await text('.order-line h1'), 'Playing 2, order 30 of 30');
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
  assert.deepEqual(await all('.headline > *'), ['Order 11, playing 2: Taktik v2 lost on equal bids', '18 would have won it, and the duel 173 to 146']);
  await page.click('.ledger .bid.a [aria-label="One point less"]');
  assert.equal(await text('.headline p'), 'With 18 it wins +9, and the duel ends 173 to 146');
  await page.press('ArrowRight');
  assert.match(await text('.headline h1'), /^Order 12, playing 2/);
  await page.click('[data-action="arena"]');
  assert.equal(await text('.order-line h1'), 'Playing 2, order 12 of 30');
});

test('the line over the orders is the lead the engine counted, and the dashed one the duel with the other bid', async () => {
  const bots = [botById('taktik-2'), botById('marge')];
  const { log, leads } = { log: runDuel(943, bots), leads: runDuel(943, bots).steps.map((step) => step.totalAfter[0] - step.totalAfter[1]) };
  const other = playOutChange(log, bots, 40, 0, 18).after.steps.slice(40).map((step) => step.totalAfter[0] - step.totalAfter[1]);
  const drawn = (kind) => page.evaluate(`[...document.querySelectorAll('.lead .${kind}')].flatMap((path) => path.getAttribute('d').match(/V[\\d.]+/g).map((height) => Number(height.slice(1))))`);
  const heights = (list, all) => { const [top, bottom] = [Math.max(...all), Math.min(...all)]; return list.map((lead) => Number((((top - lead) / (top - bottom)) * 100).toFixed(2))); };
  await open(`arena?${SHOWN}&step=45`);
  assert.deepEqual(await drawn('line'), heights(leads.slice(0, 45), leads));
  await open(`replay?${SHOWN}&step=41`);
  assert.deepEqual(await drawn('line'), heights(leads, [...leads, ...other]));
  assert.deepEqual(await drawn('apart'), heights(other, [...leads, ...other]));
  assert.equal(await text('.strip-name .a'), 'Dashed: the lead with 18');
  assert.equal(other.at(-1), 173 - 146);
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

test('the leaderboard adds up, and a square opens its duel', async () => {
  await open('leaderboard');
  const rows = await page.evaluate('[...document.querySelectorAll(".places tbody tr")].map((row) => [...row.querySelectorAll("td:not(.rank)")].map((cell) => Number(cell.textContent)))');
  assert.equal(rows.length, 10);
  for (const [won, drawn, lost, points] of rows) assert.deepEqual([won + drawn + lost, points], [900, won * 3 + drawn]);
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
  assert.deepEqual(await all('.glance h2, .glance h3'), ['Taktik v1 wins 7, v2 wins 34', `Sprint, seed 15: ${x.total[0]} ${y.total[0]}`]);
  assert.deepEqual(await all('.against li'), ['Sprint 4 16', 'Marge 2 16', 'Falke 1 2']);
  const earned = ({ winner, profit }) => (winner === 0 ? `+${profit}` : '0');
  const shown = await page.evaluate('[...document.querySelectorAll(".changed li[class]:not(.heading)")].map((row) => [row.className, ...[...row.querySelectorAll("em, b")].map((cell) => cell.textContent)])');
  assert.deepEqual(shown, changes.map(({ before, after, cause }) => [cause, `${before.order}`, earned(before), earned(after)]));
  const [was, lost, won, is] = /(\d+) − (\d+) \+ (\d+) = (\d+)$/.exec(await text('.glance .sum')).slice(1).map(Number);
  assert.deepEqual([was - lost + won, is], [is, y.total[0]]);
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
