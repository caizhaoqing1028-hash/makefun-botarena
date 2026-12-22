// Takes the four screenshots from the running page: node tools/take-screenshots.mjs
// Each one opens an address anybody can open, so every number in the pictures can be looked up again.
import { readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openChrome } from './chrome.mjs';
import { serveGame } from './serve.mjs';

const MOST_BYTES = 256 * 1024;
const FOLDER = fileURLToPath(new URL('../screenshots/', import.meta.url));
const DUEL = 'seed=943&a=taktik-2&b=marge';
const SHOTS = [
  { name: '1-arena', route: `arena?${DUEL}&step=44`, ends: 'step=45', async then(page) { // a running duel, its clock stopped once order 15 is open
    await page.click('[data-action="play"]');
    await page.until('location.hash.endsWith("step=45") && document.querySelectorAll(".envelope").length === 0');
    await page.evaluate('for (let timer = setTimeout(() => {}); timer > 0; timer -= 1) clearTimeout(timer);');
  } },
  { name: '2-replay', route: `replay?${DUEL}&step=1`, ends: 'step=41', then: (page) => page.click('[data-action="turn"]') },
  { name: '3-leaderboard', route: 'leaderboard' },
  { name: '4-compare', route: 'compare' },
];

/** A PNG where it fits the size limit, otherwise the best JPEG that does. */
async function capture(page) {
  const png = await page.shot();
  if (png.length <= MOST_BYTES) return ['png', png];
  for (let quality = 96; quality > 80; quality -= 1) {
    const jpg = await page.shot({ format: 'jpeg', quality });
    if (jpg.length <= MOST_BYTES) return ['jpg', jpg];
  }
  throw new Error(`A picture does not fit into ${MOST_BYTES} bytes.`);
}

/** Every picture on the page has arrived, every animation is over, and the result has been drawn. */
const SETTLED = `Promise.all([...document.querySelectorAll('img, image')].map((one) => { const copy = new Image(); copy.src = one.href?.baseVal ?? one.src; return copy.decode(); }))
  .then(() => Promise.all(document.getAnimations().map((one) => one.finished))).then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))`;

const server = await serveGame();
const page = await openChrome(1280, 800);
try {
  for (const { name, route, then, ends = '' } of SHOTS) {
    await page.goto('about:blank');
    await page.goto(`${server.url}#/${route}`, 'document.body?.dataset.ready === "yes"');
    await then?.(page);
    await page.evaluate('document.activeElement?.blur()');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 });
    await page.evaluate(SETTLED);
    const [kind, bytes] = await capture(page);
    const address = await page.evaluate('location.hash');
    if (!address.endsWith(ends)) throw new Error(`${name} shows ${address}, not ${ends}`);
    for (const old of readdirSync(FOLDER).filter((file) => file.startsWith(`${name}.`))) rmSync(FOLDER + old);
    writeFileSync(`${FOLDER}${name}.${kind}`, bytes);
    console.log(`${name}.${kind}  ${(bytes.length / 1024).toFixed(0)} KiB  ${address}`);
  }
} finally {
  await page.close();
  server.stop();
}
