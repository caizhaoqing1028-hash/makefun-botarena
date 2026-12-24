// Runs work that involves a bot someone typed in. Built-in bots run right here; typed code runs in a worker that is
// thrown away afterwards, so an endless loop or a crash stops the bot and not the page.
import { performTask } from './arena-tasks.js';
import { botById } from './ten-built-in-bots.js';

const TIME_LIMIT_MS = { duel: 3000, compare: 12000, league: 12000 };

/**
 * Do a task from arena-tasks.js. A bot in it is a built-in id, or { id, name, version, source } for typed code.
 * Rejects with an Error whose `line` is the line of the typed code at fault, when that is known.
 */
export async function runTask(task, signal) {
  const typed = Object.values(task).flat().filter((bot) => typeof bot?.source === 'string');
  if (typed.length === 0) return task.kind === 'duel' ? performTask(task, botById) : keep(task);
  for (const bot of typed) await checkSyntax(bot.source);
  return askWorker(task, signal);
}

/** The built-in bots play a table the same way every time, so once is enough. */
const kept = new Map();
function keep(task) {
  const key = JSON.stringify(task);
  if (!kept.has(key)) kept.set(key, performTask(task, botById));
  return kept.get(key);
}

/**
 * A screen's own line to runTask. Asking again, or stop(), throws the work in progress away, worker and all, and its
 * answer never arrives: a slow bot cannot draw over a newer duel or over the next screen.
 */
export function oneAtATime() {
  let running = null;
  const stop = () => running?.abort();
  const run = (task) => new Promise((resolve, reject) => {
    stop();
    const { signal } = (running = new AbortController());
    const unlessDropped = (settle) => (value) => { if (!signal.aborted) settle(value); };
    runTask(task, signal).then(unlessDropped(resolve), unlessDropped(reject));
  });
  return { run, stop };
}

function askWorker(task, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { resolve(); return; }
    const worker = new Worker(new URL('./bot-sandbox-worker.js', import.meta.url), { type: 'module' });
    let last = null;
    const limit = TIME_LIMIT_MS[task.kind];
    const timer = setTimeout(() => finish(() => reject(new Error(`The bot was stopped after ${limit / 1000} seconds. ${last ? `It never answered ${last}.` : 'It never started.'} Look for a loop that does not end.`))), limit);
    const finish = (settle) => { clearTimeout(timer); worker.terminate(); settle(); };
    worker.onmessage = ({ data }) => {
      if (data.asking) last = data.asking;
      else if (data.failed) finish(() => reject(Object.assign(new Error(data.failed.message), { line: data.failed.line })));
      else finish(() => resolve(data.result));
    };
    worker.onerror = (event) => {
      event.preventDefault(); // the screen says it in words
      finish(() => reject(new Error(`The sandbox did not start: ${event.message || 'this browser blocks module workers here'}.`)));
    };
    signal?.addEventListener('abort', () => finish(resolve));
    worker.postMessage(task);
  });
}

/** A module that fails to parse gives no line number, a plain worker script does: ask one first. */
function checkSyntax(source) {
  if (!/export\s+default/.test(source)) return Promise.reject(new Error('The code needs one "export default function bid(view) { … }".'));
  const outside = source.split('\n').findIndex((line) => /^\s*import\b|\bimport\s*\(/.test(line));
  if (outside >= 0) return Promise.reject(Object.assign(new Error('A bot is one file and cannot import another.'), { line: outside + 1 }));
  const blank = (words) => words.replace(/[^\n]/g, ' ');
  const plain = source.replace(/export\s+default/, (words) => blank(words).replace(/ {2}$/, '0,')).replace(/^\s*export(?=\s+(const|let|var|function|class)\b)/gm, blank);
  const script = `throw 0;${plain}`;
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onerror = (event) => {
      event.preventDefault();
      worker.terminate();
      URL.revokeObjectURL(url);
      if (/SyntaxError/.test(event.message)) reject(Object.assign(new Error(event.message.replace(/^Uncaught /, '')), { line: event.lineno }));
      else resolve();
    };
  });
}
