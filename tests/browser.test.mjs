// The whole page in a real Chrome: every screen, the sandbox, and a log on its way out and back in.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { openChrome } from '../tools/chrome.mjs';
import { serveGame } from '../tools/serve.mjs';
import { botById } from '../game/built-in-bots.js';
import { runDuel } from '../game/duel-engine.js';

let server;
let page;
const folder = mkdtempSync(join(tmpdir(), 'botarena-files-'));
const SHOWN = 'seed=943&a=taktik-2&b=marge';

before(async () => {
  server = await serveGame();
  page = await openChrome(1280, 800);
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
  await page.send('Page.setInterceptFileChooserDialog', { enabled: true });
});
after(async () => {
  await page?.close();
  server?.stop();
  rmSync(folder, { recursive: true, force: true });
});

const open = async (route) => {
  await page.goto('about:blank');
  await page.goto(`${server.url}#/${route}`, 'document.body?.dataset.ready === "yes"');
};
const text = (selector) => page.evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
const all = (selector) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((one) => one.innerText.replace(/\\s+/g, ' ').trim())`);
const shows = (selector, words) => page.until(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(words)})`);
const hash = () => text('.label p b');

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
          crates: count(document, '.ruler [href="art/crate.webp"]'), blocks: count(document, '.ruler [href="art/block.webp"]'), calls: [...document.querySelectorAll('.call')].map((line) => line.textContent.replace(/\\s+/g, ' ').trim()) };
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
  await page.click('.reason.a [aria-label="One point less"]');
  assert.equal(await text('.headline p'), 'With 18 it wins +9, and the duel ends 173 to 146');
  await page.press('ArrowRight');
  assert.match(await text('.headline h1'), /^Order 12, playing 2/);
  await page.click('[data-action="arena"]');
  assert.equal(await text('.order-line h1'), 'Playing 2, order 12 of 30');
});

test('the leaderboard adds up, and a square opens its duel', async () => {
  await open('leaderboard');
  const rows = await page.evaluate('[...document.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td:not(.versus):not(.rank)")].map((cell) => Number(cell.textContent)))');
  assert.equal(rows.length, 6);
  for (const [won, drawn, lost, points] of rows) assert.deepEqual([won + drawn + lost, points], [50, won * 3 + drawn]);
  await page.fill('[name="count"]', '3');
  await shows('.label p', '45');
  await page.click('.versus.down button');
  await page.until('location.hash.startsWith("#/arena?seed=1&")');
});

test('the comparison follows the picked duel, and a changed order opens its replay', async () => {
  await open('compare');
  assert.match(await text('.compare h2'), /^Falke, seed 5: 19 orders changed/);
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

test('a typed bot runs, and every mistake is named with its line', async () => {
  await open('developer');
  const run = async (source, expected) => {
    await page.fill('[data-part="source"]', source);
    await page.click('[value="run"]');
    await shows('[data-part="result"]', expected);
    return page.evaluate('[...document.querySelectorAll(".code li")].findIndex((line) => line.className === "bad") + 1');
  };
  const bot = (...body) => ['export default function bid(view, random) {', ...body, '}'].join('\n');
  await page.click('[value="run"]');
  await shows('[data-part="result"]', 'of 60');
  assert.equal(await run(bot('  return view.size +;'), 'Line 2: SyntaxError'), 2);
  assert.equal(await run(bot('  const half = 2;', '  return view.price.low;'), 'Line 3: TypeError'), 3);
  assert.equal(await run(bot('  return "12";'), 'not the text "12"'), 0);
  assert.equal(await run(bot('  return Math.random() * 20;'), 'Line 2: Error'), 2);
  assert.equal(await run("import x from './x.js';\nexport default () => 1;", 'Line 1: A bot is one file'), 1);
  assert.equal(await run('let calls = 0;\nexport default (view) => { calls += 1; return calls; };', 'is not repeatable'), 0);
  assert.equal(await run('const bid = () => 9;', 'export default function bid'), 0);
  assert.equal(await run(bot('  return typeof fetch + typeof postMessage;'), 'undefinedundefined'), 0);
  assert.equal(await run(bot('  return view.ceiling + 1;'), 'over the ceiling of'), 0);
  assert.equal(await run(bot('  return Math.floor(view.size * 3 + 1 + random() * 3);'), 'of 60'), 0);
  assert.equal(await run(bot('  while (true) {}'), 'was stopped after 3 seconds. It never answered the order with'), 0);
  await page.click('[data-action="export"]'); // the page is still alive
});

test('two saved versions can be compared, and a log of a typed bot comes back whole', async () => {
  await open('developer');
  for (const share of ['0.4', '0.6']) {
    await page.fill('[data-part="source"]', `export default ({ size, ceiling, capacity }) => (size > capacity ? null : Math.round(size * 3 + (ceiling - size * 3) * ${share}));`);
    await page.click('[value="save"]');
    await shows('[data-part="result"]', 'Saved My bot');
  }
  await page.click('[data-action="compare"]');
  await shows('.compare h1', 'My bot v2');
  await page.click('.change');
  await page.until('location.hash.includes("a=mine") && document.querySelector(".headline") !== null');
  const own = await hash();
  await page.click('[data-action="export"]');
  await page.until('true', 200);
  const file = await saved(own);
  await bring(file);
  await shows('.checks h2', 'This log checks out');
  assert.equal((await all('.checks .good')).length, 4);
  assert.equal(await hash(), own);
  await open('developer');
  for (let left = 2; left > 0; left -= 1) await page.click('[data-action="remove"]');
  assert.match(await text('[data-part="versions"]'), /None yet/);
  await open('replay');
  await bring(file);
  await shows('.checks .unknown', 'not in this browser');
});

test('an exported log opens again with its hash, and an edited one is caught', async () => {
  await open(`replay?${SHOWN}&step=41`);
  await page.click('[data-action="export"]');
  const file = await saved('A22C51FF');
  await open('replay?seed=5&a=sprint&b=falke');
  await bring(file);
  await shows('.checks h2', 'This log checks out');
  assert.equal(await hash(), 'A22C51FF');
  assert.deepEqual(await all('.checks b'), ['Hash', 'Rules', 'Orders', 'Replay']);
  const log = JSON.parse(readFileSync(file, 'utf8'));
  log.steps[44].bids[0] = 17;
  const edited = join(folder, 'edited.json');
  writeFileSync(edited, JSON.stringify(log));
  await bring(edited);
  await shows('.checks h2', 'This log does not check out');
  assert.match(await text('.checks .bad'), /The file says A22C51FF, its content gives [0-9A-F]{8}/);
  writeFileSync(edited, 'not a log');
  await bring(edited);
  await shows('.notice', 'This is not JSON');
});

test('on a phone nothing sticks out sideways', async () => {
  await page.size(390, 800);
  for (const route of [`arena?${SHOWN}&step=45`, `replay?${SHOWN}&step=41`, 'leaderboard', 'compare', 'developer']) {
    await open(route);
    assert.deepEqual([route, await page.evaluate('document.scrollingElement.scrollWidth')], [route, 390]);
  }
  await page.size(1280, 800);
});

test('the page asks nobody else for anything and reports no errors', () => {
  const odd = page.logs.filter((line) => !line.startsWith(`request ${server.url}`) && !/^request (about|data|blob):/.test(line));
  assert.deepEqual(odd, []);
});

/** The exported file, once the browser has finished writing it. */
async function saved(ownHash) {
  for (let i = 0; i < 100; i += 1) {
    const name = readdirSync(folder).find((one) => one.includes(ownHash) && one.endsWith('.json'));
    if (name) return join(folder, name);
    await page.pause(30);
  }
  throw new Error(`No file for ${ownHash}: ${readdirSync(folder)}`);
}

/** Press "Import" and hand the file chooser this file. */
async function bring(file) {
  const chooser = page.next('Page.fileChooserOpened');
  await page.click('[data-action="import"]');
  const { backendNodeId } = await chooser;
  await page.send('DOM.setFileInputFiles', { files: [file], backendNodeId });
}
