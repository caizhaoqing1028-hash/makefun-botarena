// Runs work that involves a bot someone typed in. Built-in bots run right here; typed code runs in a worker that is
// thrown away afterwards, so an endless loop or a crash stops the bot and not the page.
import { performTask } from './arena-tasks.js';
import { botById } from './built-in-bots.js';

const TIME_LIMIT_MS = { duel: 3000, compare: 12000, league: 12000 };

/**
 * Do a task from arena-tasks.js. A bot in it is a built-in id, or { id, name, version, source } for typed code.
 * Rejects with an Error whose `line` is the line of the typed code at fault, when that is known.
 */
export async function runTask(task) {
  const typed = Object.values(task).flat().filter((bot) => typeof bot?.source === 'string');
  if (typed.length === 0) return performTask(task, botById);
  for (const bot of typed) await checkSyntax(bot.source);
  return askWorker(task);
}

function askWorker(task) {
  return new Promise((resolve, reject) => {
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
    worker.onerror = (event) => finish(() => reject(new Error(`The sandbox did not start: ${event.message || 'this browser blocks module workers here'}.`)));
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
