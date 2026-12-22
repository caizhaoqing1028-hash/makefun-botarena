// What the browser tests share: the page in a real Chrome, ways to read it, and a log on its way out and back in.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openChrome } from '../tools/chrome.mjs';
import { serveGame } from '../tools/serve.mjs';

export const SHOWN = 'seed=943&a=taktik-2&b=marge';
export const folder = mkdtempSync(join(tmpdir(), 'botarena-files-'));
const server = await serveGame();
export const page = await openChrome(1280, 800);
await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
await page.send('Page.setInterceptFileChooserDialog', { enabled: true });

export async function close() {
  await page.close();
  server.stop();
  rmSync(folder, { recursive: true, force: true });
}

/** Load one address from nothing, the way a pasted link does. */
export async function open(route) {
  await page.goto('about:blank');
  await page.goto(`${server.url}#/${route}`, 'document.body?.dataset.ready === "yes"');
}

export const text = (selector) => page.evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);
export const all = (selector) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((one) => one.innerText.replace(/\\s+/g, ' ').trim())`);
export const shows = (selector, words) => page.until(`document.querySelector(${JSON.stringify(selector)})?.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(words)})`);
export const hash = () => text('.label p b');

/** Type a bot on the developer page and save it as the next version. */
export async function save(source) {
  const before = (await all('.versions li')).length;
  await page.fill('[data-part="source"]', source);
  await page.click('[value="save"]');
  await page.until(`document.querySelectorAll('.versions li').length === ${before + 1}`);
}

/** The exported file, once the browser has finished writing it. */
export async function saved(ownHash) {
  for (let i = 0; i < 100; i += 1) {
    const name = readdirSync(folder).find((one) => one.includes(ownHash) && one.endsWith('.json'));
    if (name) return join(folder, name);
    await page.pause(30);
  }
  throw new Error(`No file for ${ownHash}: ${readdirSync(folder)}`);
}

/** Press "Import" and hand the file chooser this file. */
export async function bring(file) {
  const chooser = page.next('Page.fileChooserOpened');
  await page.click('[data-action="import"]');
  const { backendNodeId } = await chooser;
  await page.send('DOM.setFileInputFiles', { files: [file], backendNodeId });
}

/** Everything the page asked for came from this computer, and nothing in it failed. */
export function nothingOdd() {
  const odd = page.logs.filter((line) => !line.startsWith(`request ${server.url}`) && !/^request (about|data|blob):/.test(line));
  assert.deepEqual(odd, []);
}
