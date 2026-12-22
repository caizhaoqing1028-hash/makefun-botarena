// Takes the four screenshots from the running page: node tools/take-screenshots.mjs
// Each one opens an address anybody can open, so every number in the pictures can be looked up again.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openChrome } from './chrome.mjs';
import { serveGame } from './serve.mjs';

const MOST_BYTES = 256 * 1024;
const DUEL = 'seed=943&a=taktik-2&b=marge';
const SHOTS = [
  { name: '1-arena', route: `arena?${DUEL}&step=44`, async then(page) { // let it play on into order 15 and stop the clock there
    await page.click('[data-action="play"]');
    await page.until('location.hash.endsWith("step=45") && document.querySelectorAll(".envelope").length === 0');
  } },
  { name: '2-replay', route: `replay?${DUEL}&step=1`, then: (page) => page.click('[data-action="turn"]') },
  { name: '3-leaderboard', route: 'leaderboard' },
  { name: '4-compare', route: 'compare' },
];

const server = await serveGame();
const page = await openChrome(1280, 800);
try {
  for (const { name, route, then } of SHOTS) {
    await page.goto('about:blank');
    await page.goto(`${server.url}#/${route}`, 'document.body?.dataset.ready === "yes"');
    await then?.(page);
    await page.evaluate('document.activeElement?.blur()');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 });
    await page.evaluate('Promise.all(document.getAnimations().map((one) => one.finished))');
    const png = await page.shot();
    if (png.length > MOST_BYTES) throw new Error(`${name} is ${png.length} bytes, over ${MOST_BYTES}`);
    writeFileSync(fileURLToPath(new URL(`../screenshots/${name}.png`, import.meta.url)), png);
    console.log(`${name}.png  ${(png.length / 1024).toFixed(0)} KiB  ${await page.evaluate('location.hash')}`);
  }
} finally {
  await page.close();
  server.stop();
}
