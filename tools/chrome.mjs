// Drives a headless Chrome over its DevTools socket with Node alone, so taking the screenshots needs no packages.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REFUSED } from './serve.mjs';

const CHROME = process.env.CHROME ?? { win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform] ?? 'google-chrome';
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Open one page of `width` by `height`. `logs` collects console lines, uncaught errors and every address asked for. */
export async function openChrome(width, height) {
  const profile = mkdtempSync(join(tmpdir(), 'botarena-'));
  const child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', `--window-size=${width},${height}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const { port } = new URL(await socketAddress(child));
  const forget = async () => {
    if (child.exitCode === null) await Promise.race([new Promise((resolve) => { child.once('exit', resolve); }), pause(3000)]);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* Windows may still hold a file; it is in the temp folder */ }
  };
  if (REFUSED.includes(Number(port))) {
    child.kill();
    await forget();
    return openChrome(width, height);
  }
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((target) => target.type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => { socket.addEventListener('open', resolve, { once: true }); });

  const logs = [];
  const awaited = [];
  const waiting = new Map();
  let lastId = 0;
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) {
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      if (error) reject(new Error(error.message));
      else resolve(result);
    } else if (method === 'Runtime.exceptionThrown') logs.push(`error ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    else if (method === 'Runtime.consoleAPICalled') logs.push(`${params.type} ${params.args.map((arg) => arg.value ?? arg.description).join(' ')}`);
    else if (method === 'Network.requestWillBeSent') logs.push(`request ${params.request.url}`);
    const due = awaited.findIndex((one) => one.method === method);
    if (due >= 0) awaited.splice(due, 1)[0].resolve(params);
  });
  const next = (method) => new Promise((resolve) => { awaited.push({ method, resolve }); });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    lastId += 1;
    waiting.set(lastId, { resolve, reject });
    socket.send(JSON.stringify({ id: lastId, method, params }));
  });
  await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable'].map((method) => send(method)));

  const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await size(width, height);

  async function evaluate(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  /** Wait until an expression is true on the page. */
  async function until(expression, ms = 5000) {
    for (const end = Date.now() + ms; Date.now() < end; await pause(20)) {
      try {
        if (await evaluate(expression)) return;
      } catch { /* the page is still changing */ }
    }
    throw new Error(`Never true: ${expression}\nThe page said: ${logs.filter((line) => !line.startsWith('request ')).join('\n') || 'nothing'}`);
  }

  const find = (selector) => `document.querySelector(${JSON.stringify(selector)})`;

  /** A real mouse click in the middle of an element. */
  async function click(selector) {
    await until(`${find(selector)} !== null`);
    const [x, y] = await evaluate(`(() => { const one = ${find(selector)}; one.scrollIntoView({ block: 'nearest' }); const { left, top, width, height } = one.getBoundingClientRect(); return [left + width / 2, top + height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }

  /** Press a key such as 'ArrowRight', ' ' or 'Enter' wherever the focus is. */
  async function press(key) {
    const text = { Enter: '\r', ' ': ' ' }[key];
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, text, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, Enter: 13, ' ': 32, Tab: 9 }[key] });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key });
  }

  /** Replace what an input, select or textarea holds, the way a person's edit would report it. */
  const fill = (selector, value) => evaluate(`(() => { const one = ${find(selector)}; one.focus(); one.value = ${JSON.stringify(value)}; for (const type of ['input', 'change']) one.dispatchEvent(new Event(type, { bubbles: true })); })()`);

  return {
    send,
    next,
    click,
    press,
    fill,
    size,
    logs,
    evaluate,
    until,
    pause,
    async goto(url, ready = 'document.readyState === "complete"') { await send('Page.navigate', { url }); await until(ready); },
    async shot(options = { format: 'png' }) { return Buffer.from((await send('Page.captureScreenshot', options)).data, 'base64'); },
    async close() {
      await send('Browser.close').catch(() => child.kill());
      await forget();
    },
  };
}

function socketAddress(child) {
  return new Promise((resolve, reject) => {
    let said = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${said}`)), 15000);
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.stderr.on('data', (chunk) => {
      said += chunk;
      const found = /ws:\/\/\S+/.exec(said);
      if (found) { clearTimeout(timer); resolve(found[0]); }
    });
  });
}
