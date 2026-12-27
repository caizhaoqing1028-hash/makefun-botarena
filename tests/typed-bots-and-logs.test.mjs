// Typed bots and duel logs in a real Chrome: the sandbox, saved versions, a log on its way out and back in.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { all, bring, close, folder, hash, nothingOdd, open, page, save, saved, shows, SHOWN, text } from './open-page.mjs';

after(close);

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
  await page.click('.result .cell[data-step="33"]');
  assert.match(await text('.headline h1'), /^Order 4, playing 2/, 'every order of the result opens in the replay');
  await open('developer');
  assert.equal(await run(bot('  while (true) {}'), 'was stopped after 3 seconds. It never answered the order of size'), 0);
  await page.click('[data-action="export"]'); // the page is still alive
});

test('saved bots join the league, and its table still fits the page', async () => {
  await open('developer');
  for (const share of ['0.4', '0.6']) await save(`export default ({ size, ceiling, capacity }) => (size > capacity ? null : Math.round(size * 3 + (ceiling - size * 3) * ${share}));`);
  await open('leaderboard');
  await page.click('[name="mine"]');
  await page.until('document.querySelectorAll(".places tbody tr").length === 12');
  assert.match((await all('.places tbody .name')).join(), /My bot v1.*My bot v2|My bot v2.*My bot v1/);
  assert.ok(await page.evaluate('Math.max(...[...document.querySelectorAll(".league tbody td")].map((cell) => cell.getBoundingClientRect().right)) <= innerWidth'));
  await open('developer');
  for (let left = 2; left > 0; left -= 1) await page.click('[data-action="remove"]');
});

test('two saved versions can be compared, and a log of a typed bot comes back whole', async () => {
  await open('developer');
  for (const share of ['0.4', '0.6']) await save(`export default ({ size, ceiling, capacity }) => (size > capacity ? null : Math.round(size * 3 + (ceiling - size * 3) * ${share}));`);
  await page.click('[data-action="compare"]');
  await shows('.compare h1', 'Same opponents and seeds: v1 wins');
  await shows('.compare h1', ', v2 wins');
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

test('a slow bot cannot draw over a screen or a duel that was opened after it', async () => {
  await page.evaluate('localStorage.clear()');
  await open('developer');
  for (const extra of [1, 2]) await save(`export default ({ size, ceiling, capacity }) => { for (let i = 0; i < 2e6; i += 1); return size > capacity || size * 3 + ${extra} > ceiling ? null : size * 3 + ${extra}; };`);
  const leave = (action, route) => page.evaluate(`document.querySelector(${JSON.stringify(action)}).click(); location.hash = '#/${route}';`);
  await leave('[value="run"]', 'leaderboard');
  await shows('.league h1', 'Taktik v2 leads');
  await page.evaluate('location.hash = "#/developer"');
  await page.until('document.querySelector(\'[data-action="compare"]\') !== null');
  await leave('[data-action="compare"]', `replay?${SHOWN}&step=41`);
  await shows('.headline h1', 'Order 11, playing 2');
  await page.evaluate('location.hash = "#/arena"');
  await page.until('document.querySelector(".truck") !== null');
  await page.fill('select[data-side="0"]', 'mine:My bot:2');
  await page.fill('select[data-side="0"]', 'sprint');
  await page.until('document.querySelector("select[data-side]").value === "sprint"');
  const shown = await hash();
  await page.pause(1500); // long enough for the slow duel to have come in
  assert.equal(await hash(), shown);
  assert.equal(await page.evaluate('location.hash'), '#/arena?seed=943&a=sprint&b=marge&step=1');
  nothingOdd();
});

test('somebody who presses everything in a hurry breaks nothing', async () => {
  await open('arena');
  const press = `(async () => {
    let state = 7;
    const luck = (n) => { state = (state * 48271) % 2147483647; return state % n; };
    for (let i = 0; i < 220; i += 1) {
      const all = [...document.querySelectorAll('a, button, select, input')].filter((one) => !one.disabled && one.getClientRects().length > 0 && !/port|remove/.test(one.dataset.action));
      const one = all[luck(all.length)];
      if (one.matches('select')) one.selectedIndex = luck(one.options.length);
      if (one.matches('input')) one.value = luck(12);
      if (one.matches('select, input')) one.dispatchEvent(new Event('change', { bubbles: true }));
      else one.click();
      await new Promise((resolve) => setTimeout(resolve, luck(2) * luck(40)));
    }
  })()`;
  await page.evaluate(press);
  nothingOdd();
  await open('arena');
  assert.equal((await all('.truck')).length, 2);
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
  assert.deepEqual(await all('.again:not(.broken) span'), ['Re-run from the seed'], 'the imported duel was run again from its seed');
  const log = JSON.parse(readFileSync(file, 'utf8'));
  log.steps[44].bids[0] = 17;
  const edited = join(folder, 'edited.json');
  writeFileSync(edited, JSON.stringify(log));
  await bring(edited);
  await shows('.checks h2', 'This log does not check out');
  assert.match(await text('.checks .bad'), /The file says A22C51FF, its content gives [0-9A-F]{8}/);
  assert.match(await text('.checks'), /At playing 2, order 15 the .+ does not follow from the bids/, 'the order changed by hand is named');
  assert.deepEqual(await all('.again.broken'), ['Re-run from the seed A22C51FF'], 'the seed still gives the duel as it was played');
  await page.click('nav a[href="#/arena"]');
  await shows('.stamp.broken', '59 of 60 orders follow the rules');
  await page.click('nav a[href="#/replay"]');
  await page.until('document.querySelector(".checks") !== null');
  writeFileSync(edited, 'not a log');
  await bring(edited);
  await shows('.notice', 'This is not JSON');
});

test('the page asks nobody else for anything and reports no errors', nothingOdd);
