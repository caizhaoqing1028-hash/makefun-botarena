// The page opened straight from the disk, without a server: the joined script is current, and everything works there too.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { JOINED, joinForDoubleClick } from '../tools/join-for-double-click.mjs';
import { all, bring, close, hash, page, save, saved, shows, SHOWN, text } from './open-page.mjs';

after(close);
const address = pathToFileURL(resolve(join(JOINED, '..', 'index.html'))).href;
const open = async (route) => {
  await page.goto('about:blank');
  await page.goto(`${address}#/${route}`, 'document.body?.dataset.ready === "yes"');
};

test('the joined script was written from the modules as they are now', () => {
  assert.equal(readFileSync(JOINED, 'utf8'), joinForDoubleClick(), 'run node tools/join-for-double-click.mjs');
});

test('opened by double-click, the same duel has the same hash, and logs go out and come back', async () => {
  await open(`replay?${SHOWN}&step=41`);
  assert.equal(await hash(), 'A22C51FF');
  assert.equal(await text('.headline p'), '18 would have won it, and the duel 173 to 146');
  await page.click('[data-action="export"]');
  await bring(await saved('A22C51FF'));
  await shows('.checks h2', 'This log checks out');
  assert.equal((await all('.checks .good')).length, 4);
});

test('opened by double-click, typed bots run in their sandbox and can be compared', async () => {
  await open('developer');
  await page.fill('[data-part="source"]', 'export default (view) => view.price.low;');
  await page.click('[value="run"]');
  await shows('[data-part="result"]', 'Line 1: TypeError');
  for (const extra of [2, 4]) await save(`export default ({ size, ceiling, capacity }) => (size > capacity || size * 3 + ${extra} > ceiling ? null : size * 3 + ${extra});`);
  await page.click('[data-action="compare"]');
  await shows('.compare h1', 'Same opponents and seeds: v1 wins');
  await shows('.compare h1', ', v2 wins');
});
