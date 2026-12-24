// Everything random in a duel comes from here, and everything here comes from the seed.
import { RULES } from './lowest-valid-bid-wins.js';

/** A small, well-mixed generator (mulberry32): the same 32-bit start always gives the same numbers in [0, 1). */
export function randomFrom(start) {
  let state = start >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a seed: size and ceiling are each drawn evenly from their range. */
export function ordersFromSeed(seed) {
  const next = randomFrom(Math.imul(seed + 1, 0x9e3779b1));
  const draw = ([low, high]) => low + Math.floor(next() * (high - low + 1));
  return Array.from({ length: RULES.orders }, (_, index) => ({ number: index + 1, size: draw(RULES.size), ceiling: draw(RULES.ceiling) }));
}

/**
 * The repeatable luck a bot may use: its own random() for each seed, bot, playing and order.
 * It says nothing about the orders still to come.
 */
export function luckFor(seed, side, playing, orderNumber) {
  const random = randomFrom(Math.imul(seed + 7, 0x85ebca6b) ^ Math.imul(side * 2 + playing + 1, 0xc2b2ae35) ^ Math.imul(orderNumber, 0x27d4eb2f));
  random();
  return random;
}

export const SEED_MAX = 999999;

/** Read a seed someone typed. Throws an Error whose message says what to type instead. */
export function parseSeed(text) {
  const trimmed = String(text).trim();
  if (!/^\d{1,6}$/.test(trimmed)) throw new Error(`A seed is a whole number from 0 to ${SEED_MAX}.`);
  return Number(trimmed);
}
