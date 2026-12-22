// Bots typed on the developer page, kept in this browser only. Each save is a new version, so versions can be compared.
const KEY = 'botarena.my-bots';

export const STARTER_SOURCE = `// Asked once per order. Return a bid, or null to pass.
export default function bid(view) {
  const { size, ceiling, capacity } = view;
  if (size > capacity) return null;  // cannot carry it
  const cost = size * 3;             // a bid must be above this
  const room = ceiling - cost;       // the most it can earn
  if (room / size < 5) return null;  // pays too little
  return Math.round(cost + room * 0.6);
}

// Save this, make it 0.5, save again, then compare the two.
`;

export function savedBots() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((bot) => typeof bot?.source === 'string' && typeof bot?.name === 'string' && Number.isInteger(bot?.version)) : [];
  } catch {
    return [];
  }
}

/** Save the source as the next version of `name` and return that bot. Saving the same code twice keeps one version. */
export function saveVersion(name, source) {
  const list = savedBots();
  const own = list.filter((bot) => bot.name === name);
  const latest = own.at(-1);
  if (latest?.source === source) return latest;
  const version = (latest?.version ?? 0) + 1;
  const bot = { id: `mine:${name}:${version}`, name, version, source };
  store([...list, bot]);
  return bot;
}

export function removeVersion(id) {
  store(savedBots().filter((bot) => bot.id !== id));
}

function store(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    throw new Error('This browser did not let the page save the bot. Copy your code before you close the tab.');
  }
}
