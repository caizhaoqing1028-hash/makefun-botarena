// The inside of the sandbox: takes the network and the clock away, loads typed bots as modules, and does one task.
import { performTask } from './arena-tasks.js';
import { botById } from './ten-built-in-bots.js';

const tell = self.postMessage.bind(self);
for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'EventSource', 'WebTransport', 'Worker', 'BroadcastChannel', 'indexedDB', 'caches', 'importScripts', 'postMessage', 'close']) {
  for (let owner = self; owner !== null; owner = Object.getPrototypeOf(owner)) {
    if (owner === self || Object.hasOwn(owner, name)) Object.defineProperty(owner, name, { value: undefined });
  }
}
const refuse = (name) => () => { throw new Error(`${name} gives another answer every time, so the duel could not be replayed. For luck, call random(), the second thing bid is given.`); };
Math.random = refuse('Math.random');
Date.now = refuse('Date.now');
performance.now = refuse('performance.now');

self.onmessage = async ({ data: task }) => {
  try {
    const loaded = new Map();
    for (const bot of Object.values(task).flat()) if (typeof bot?.source === 'string') loaded.set(bot.id, await load(bot));
    const plain = JSON.parse(JSON.stringify(task, (_, value) => (typeof value?.source === 'string' ? value.id : value)));
    tell({ result: performTask(plain, (id) => loaded.get(id) ?? botById(id)) });
  } catch (error) {
    tell({ failed: { message: error?.message ?? String(error), line: error?.line ?? lineIn(error) } });
  }
};

async function load({ id, name, version, source }) {
  const { default: bid } = await import(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
  if (typeof bid !== 'function') throw new Error('The default export is not a function. Write "export default function bid(view) { … }".');
  return {
    id,
    name,
    version,
    bid(view, random) {
      const where = `the order of size ${view.size}, ceiling ${view.ceiling}, with ${view.ordersLeft} still to come`;
      tell({ asking: where }); // so that a loop that never ends can still be named
      try {
        return bid(view, random);
      } catch (error) {
        throw Object.assign(new Error(`${error?.name ?? 'Error'} on ${where}: ${error?.message ?? error}`), { line: lineIn(error) });
      }
    },
  };
}

function lineIn(error) {
  const found = /blob:[^\s)]*:(\d+):\d+/.exec(error?.stack ?? '');
  return found ? Number(found[1]) : undefined;
}
