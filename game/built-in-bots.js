// The house bots. Each is a pure function of what the rules let it see, so its duels replay exactly.
import { costOf } from './sealed-bid-rules.js';

export const BUILT_IN_BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    version: 1,
    about: 'Bids low to win volume: a third of the way from cost to ceiling, whenever there are 7 points between them.',
    bid: (view) => (roomIn(view) >= 7 ? offer(view, 0.35) : null),
  },
  {
    id: 'marge',
    name: 'Marge',
    version: 1,
    about: 'Bids for margin: 70% of the way to the ceiling at first, down to 45% as the orders run out.',
    bid: (view) => (roomIn(view) >= 8 ? offer(view, 0.45 + 0.25 * (view.ordersLeft / 29)) : null),
  },
  {
    id: 'falke',
    name: 'Falke',
    version: 1,
    about: 'Waits for small, rich orders with 6.5 points of room per unit, then bids just over half way.',
    bid: (view) => (roomIn(view) / view.size >= 6.5 ? offer(view, 0.55) : null),
  },
  {
    id: 'taktik-1',
    name: 'Taktik',
    version: 1,
    about: 'Bids 60% of the way to the ceiling on every order it can carry.',
    bid: (view) => offer(view, 0.6),
  },
  {
    id: 'taktik-2',
    name: 'Taktik',
    version: 2,
    about: 'Same bid as v1, but the fewer units it has per order still to come, the more room per unit it asks for.',
    bid: (view) => {
      const unitsPerOrder = view.capacity / (view.ordersLeft + 1);
      const roomWanted = 10 - 5 * unitsPerOrder;
      return roomIn(view) / view.size >= roomWanted ? offer(view, 0.6) : null;
    },
  },
  {
    id: 'zufall',
    name: 'Zufall-fix',
    version: 1,
    about: 'Bids at random between cost and ceiling. The luck comes from the seed, so it repeats exactly.',
    bid: (view, random) => (random() < 0.15 ? null : offer(view, random())),
  },
];

/** What a newer version changed, in the words the comparison screen shows. */
export const VERSION_NOTES = {
  'taktik-2': 'v2 passes on orders that pay too little per unit while its capacity is scarce. The bid itself is the same.',
};

export const botById = (id) => BUILT_IN_BOTS.find((bot) => bot.id === id);

/** The name a screen shows: the version only where a bot has more than one. */
export function botLabel({ id, name, version }) {
  return id.startsWith('taktik') || id.startsWith('mine:') ? `${name} v${version}` : name;
}

const roomIn = (view) => view.ceiling - costOf(view.size);

/** A valid bid that share of the way from cost to ceiling, or a pass when the order is out of reach. */
function offer(view, share) {
  const cost = costOf(view.size);
  if (view.size > view.capacity || cost >= view.ceiling) return null;
  return Math.min(view.ceiling, Math.max(cost + 1, Math.round(cost + share * roomIn(view))));
}
