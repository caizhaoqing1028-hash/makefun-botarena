// The house bots. Each is a pure function of what the rules let it see, so its duels replay exactly.
import { RULES, costOf } from './lowest-valid-bid-wins.js';

export const BUILT_IN_BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    version: 1,
    about: 'Bids low to win volume: 35% of the way from cost to ceiling, whenever at least 7 points lie between them.',
    bid: (view) => (roomIn(view) >= 7 ? offer(view, 0.35) : null),
  },
  {
    id: 'marge',
    name: 'Marge',
    version: 1,
    about: 'Bids for margin where at least 8 points lie between cost and ceiling: 70% of the way up at first, 45% by the last order.',
    bid: (view) => (roomIn(view) >= 8 ? offer(view, 0.45 + 0.25 * (view.ordersLeft / 29)) : null),
  },
  {
    id: 'falke',
    name: 'Falke',
    version: 1,
    about: 'Waits for orders with at least 6.5 points of room per unit, then bids 55% of the way up.',
    bid: (view) => (roomIn(view) / view.size >= 6.5 ? offer(view, 0.55) : null),
  },
  {
    id: 'pegel',
    name: 'Pegel',
    version: 1,
    about: 'Watches its level: the more of its truck is free for the orders still to come, the lower it bids, from 80% of the way up down to 30%.',
    bid: (view) => {
      const ahead = view.capacity / RULES.capacity - view.ordersLeft / RULES.orders;
      return roomIn(view) >= 7 ? offer(view, Math.min(0.8, Math.max(0.3, 0.55 - ahead))) : null;
    },
  },
  {
    id: 'krume',
    name: 'Krume',
    version: 1,
    about: 'Lives on crumbs: only orders of 1 or 2 units with at least 5 points between cost and ceiling, at 60% of the way up.',
    bid: (view) => (view.size <= 2 && roomIn(view) >= 5 ? offer(view, 0.6) : null),
  },
  {
    id: 'mitte',
    name: 'Mitte',
    version: 1,
    about: 'Bids halfway between cost and ceiling on every order it can carry.',
    bid: (view) => offer(view, 0.5),
  },
  {
    id: 'nachzug',
    name: 'Nachzug',
    version: 1,
    about: 'Lets the first 12 orders go by, then fills its truck at 45% of the way up.',
    bid: (view) => (view.ordersLeft < 18 && roomIn(view) >= 5 ? offer(view, 0.45) : null),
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
    about: 'Passes on 15% of orders and bids at random on the rest. The luck comes from the seed, so it repeats exactly.',
    bid: (view, random) => (random() < 0.15 ? null : offer(view, random())),
  },
];

/** What a newer version changed, in the words the comparison screen shows. */
export const VERSION_NOTES = {
  'taktik-2': 'v2 skips poorly paid orders while capacity is short.',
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
