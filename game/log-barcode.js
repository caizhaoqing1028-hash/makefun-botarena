// The log hash as a real Code 39 barcode, the way a shipping label carries its number. A phone scanner reads it back.
import { html } from './page-parts.js';

// Nine elements a sign, bar first, 1 for a wide one. Only the signs a hash can hold, and the star that starts and ends it.
const SIGNS = {
  0: '000110100', 1: '100100001', 2: '001100001', 3: '101100000', 4: '000110001', 5: '100110000', 6: '001110000', 7: '000100101', 8: '100100100', 9: '001100100',
  A: '100001001', B: '001001001', C: '101001000', D: '000011001', E: '100011000', F: '001011000', '*': '010010100',
};
const WIDE = 3;

/** Bars as [start, width] in modules, and the whole width. */
export function code39(text) {
  const bars = [];
  let at = 0;
  for (const sign of `*${text}*`) {
    [...SIGNS[sign]].forEach((wide, i) => {
      const width = wide === '1' ? WIDE : 1;
      if (i % 2 === 0) bars.push([at, width]);
      at += width;
    });
    at += 1; // the narrow gap between two signs
  }
  return { bars, width: at - 1 };
}

export function barcode(text) {
  const { bars, width } = code39(text);
  return html`<svg class="barcode" viewBox="0 0 ${width} 40" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Barcode of ${text}">${bars.map(([x, w]) => html`<rect x="${x}" width="${w}" height="40"/>`)}</svg>`;
}
