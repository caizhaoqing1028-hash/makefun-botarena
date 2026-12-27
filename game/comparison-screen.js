// Two versions of one bot on the same rivals, seeds and orders, and every order whose result changed.
import { seedsFrom } from './round-robin-leaderboard.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { VERSION_NOTES, botLabel } from './ten-built-in-bots.js';
import { grouped, html, icon, paint, plural, portrait, signed } from './page-parts.js';

export function openComparison(root, app) {
  const { compare } = app.settings;
  const line = oneAtATime();
  let report = null; // null while a comparison is being played
  root.innerHTML = '<section class="compare"><div data-part="head"></div><div class="rivals" data-part="rivals"></div><div data-part="changes"></div></section>';
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  async function run() {
    report = null;
    try {
      report = await playComparison(line, app, compare);
      draw();
    } catch (error) {
      paint(part('head'), html`<h1>The comparison stopped</h1><p class="problem">${error.message}</p>`);
      paint(part('rivals'), [0, 1, 2].map((slot) => html`<section class="rival">${botMenu(app, `rival-${slot}`, `Rival ${slot + 1}`, compare.rivals[slot])}</section>`));
      paint(part('changes'), html`<p>${botMenu(app, 'x', 'Before', compare.versions[0])} ${botMenu(app, 'y', 'After', compare.versions[1])}</p>`);
    }
  }

  function draw() {
    const title = verdict(report);
    paint(part('head'), html`<h1 style="--long:${title.length}">${title}</h1><p>${noteFor(report)}</p>`);
    paint(part('rivals'), compare.rivals.map((id, slot) => rivalCard(app, report, slot, compare.duel)));
    paint(part('changes'), changesIn(app, report, compare));
  }

  root.onclick = (event) => {
    if (report === null) return;
    const pick = event.target.closest('[data-pick]');
    const open = event.target.closest('[data-open]');
    if (pick) { compare.duel = Number(pick.dataset.pick); draw(); }
    if (open) {
      const { seed, rival } = report.duels[compare.duel];
      app.openDuel(seed, [open.dataset.open, rival.id], 'replay', Number(open.dataset.at));
    }
  };
  root.onchange = ({ target }) => {
    if (target.name === 'x') compare.versions[0] = target.value;
    else if (target.name === 'y') compare.versions[1] = target.value;
    else compare.rivals[Number(target.name.slice(-1))] = target.value;
    compare.duel = null;
    run();
  };
  const ready = run();
  return { draw: run, ready, stop: line.stop, keys: {} };
}

/** Play the comparison that is set in `compare`, and settle which of its duels is shown. */
export async function playComparison(line, app, compare) {
  const report = await line.run({ kind: 'compare', versions: compare.versions.map(app.botRef), rivals: compare.rivals.map(app.botRef), seeds: seedsFrom(compare.first, compare.count) });
  if (!report.duels[compare.duel]) compare.duel = clearest(report.duels);
  return report;
}

/** The duel to open first: one the newer version turned into a win, with the fewest changes to read; failing that, the biggest swing. */
function clearest(duels) {
  const turned = duels.map((duel, index) => ({ duel, index })).filter(({ duel }) => duel.x.winner !== 0 && duel.y.winner === 0).sort((p, q) => p.duel.changes.length - q.duel.changes.length);
  if (turned.length > 0) return turned[0].index;
  return duels.reduce((best, duel, i) => (Math.abs(duel.difference) > Math.abs(duels[best].difference) ? i : best), 0);
}

const shortName = (bot, other) => (bot.name === other.name ? `v${bot.version}` : botLabel(bot));

function verdict({ versions: [older, newer], x, y }) {
  const [before, after] = [shortName(older, newer), shortName(newer, older)];
  if (x.points === y.points) return `Same opponents and seeds: ${before} and ${after} take ${x.points} points each`;
  return `Same opponents and seeds: ${before} wins ${x.wins}, ${after} wins ${y.points > x.points ? '' : 'only '}${y.wins}`;
}

function noteFor({ versions: [older, newer], changed, x, y }) {
  if (changed.length === 0) return 'The same rivals, seeds and orders, and every order ended the same.';
  const chosen = changed.filter((change) => change.cause === 'direct').length;
  return html`Average ${x.average.toFixed(0)} ${icon('to')} ${y.average.toFixed(0)}. ${plural(changed.length, 'order')} changed: ${grouped(chosen)} by ${shortName(newer, older)}'s choice, ${grouped(changed.length - chosen)} as a knock-on.`;
}

/** What the newer version does otherwise, where that is known: the built-in ones say it, a typed one is asked nothing. */
const newIn = (older, newer) => (older.name === newer.name && older.version === newer.version - 1 && VERSION_NOTES[newer.id]) || `${shortName(newer, older)} chose otherwise.`;

const botMenu = (app, name, label, value) => html`<label><span class="hidden">${label}</span><select name="${name}">${app.botChoices().map((bot) => html`<option value="${bot.id}"${bot.id === value ? html` selected` : ''}>${bot.label}</option>`)}</select></label>`;

/** One rival: what both versions scored on every seed, filled in where that won the duel, so the wins can be counted off. */
function rivalCard(app, { duels, versions: [older, newer] }, slot, chosen) {
  const each = duels.length / 3;
  const own = duels.map((duel, index) => ({ ...duel, index })).slice(slot * each, (slot + 1) * each);
  const won = (version) => own.filter((duel) => duel[version].winner === 0).length;
  const average = (version) => (own.reduce((sum, duel) => sum + duel[version].total[0], 0) / each).toFixed(0);
  const score = ({ winner, total }) => html`<b class="${winner === 0 ? 'won' : winner === null ? 'drawn' : ''}">${total[0]}</b>`;
  const seedName = (seed) => (seed > 999 ? String(seed).slice(-2) : seed);
  return html`<section class="rival" style="--n:${each};--long:${botLabel(own[0].rival).length}">
    <div class="who">${portrait(own[0].rival)}${botMenu(app, `rival-${slot}`, `Rival ${slot + 1}`, own[0].rival.id)}</div><p class="wins${each > 9 ? ' many' : ''}"><small>Wins</small>${won('x')} ${icon('to')} ${won('y')}</p>
    <div class="seeds${each > 8 ? ' dense' : ''}"><p><small>Seed</small><span>${shortName(older, newer)}</span><span>${shortName(newer, older)}</span></p>
      ${own.map((duel) => html`<button data-pick="${duel.index}" aria-pressed="${duel.index === chosen}" title="Seed ${duel.seed}: ${duel.x.total.join(' to ')} became ${duel.y.total.join(' to ')}"><small>${seedName(duel.seed)}</small>${score(duel.x)}${score(duel.y)}</button>`)}
      <p><small>Average</small><span>${average('x')}</span><span>${average('y')}</span></p></div>
  </section>`;
}

/** The comparison in a box: how many of the same duels either version won. */
export const winsOfBoth = ({ duels, versions: [older, newer], x, y }) => html`<span title="The same ${plural(duels.length, 'duel')} for both">Compare ${shortName(older, newer)}, ${shortName(newer, older)}</span> <b>${x.wins} ${icon('to')} ${y.wins} wins</b>`;

/** What kept a version from an order it did not win. */
const missedBy = (step) => (step.size > step.capacityBefore[0] ? 'no capacity left' : step.bids[0] === null ? 'passes' : step.checks[0] === 'valid' ? 'outbid' : 'not valid');

/** The comparison in one panel: the duels both versions won, against whom, and one of the duels with every order that changed in it. */
export function changesAtAGlance({ duels, versions: [older, newer], changed, x, y }, { duel: chosen }) {
  const each = duels.length / 3;
  const won = (own, version) => own.filter((duel) => duel[version].winner === 0).length;
  const row = (name, own) => html`<th scope="row">${name}</th><td>${won(own, 'x')} ${icon('to')} ${won(own, 'y')}</td><td>${addedUp(own.reduce((sum, { difference }) => sum + difference, 0))}</td>`;
  return html`<div class="outcome"><h2>${botLabel(older)} ${icon('to')} ${shortName(newer, older)}</h2><p>of the same ${plural(duels.length, 'duel')}</p><b>${x.wins} ${icon('to')} ${y.wins} <small>wins</small></b></div>
    <table class="turned"><thead><tr><th>Opponent</th><th>Duels won</th><th>Score gained</th></tr></thead><tbody>${[0, 1, 2].map((slot) => duels.slice(slot * each, (slot + 1) * each)).map((own) => html`<tr>${row(html`${portrait(own[0].rival)}<span>${botLabel(own[0].rival)}</span>`, own)}</tr>`)}</tbody>
      <tfoot><tr>${row(html`<a href="#/compare">${grouped(changed.length)} orders changed</a>`, duels)}</tr></tfoot></table>
    ${duels[chosen].changes.length > 0 && oneDuel(duels[chosen], [older, newer], chosen)}`;
}

/** One duel of the comparison: under each order that changed, the points it brought either version, or what kept it from them. */
function oneDuel({ x, y, changes, rival, seed }, [older, newer], index) {
  const inPlaying = (playing) => changes.filter(({ before }) => before.playing === playing);
  const [first, second] = [inPlaying(1), inPlaying(2)];
  const same = first.length === second.length && first.every((change, i) => change.before.order === second[i].before.order && change.difference === second[i].difference);
  const list = first.length < second.length ? second : first;
  const most = [...list].sort((p, q) => Math.abs(q.difference) - Math.abs(p.difference)).slice(0, 8);
  const shown = list.filter((change) => most.includes(change));
  const line = (version, when) => {
    const cells = [];
    for (const { step, [when]: result } of shown) {
      const words = result.winner !== 0 && missedBy(result);
      if (words && cells.at(-1)?.words === words) cells.at(-1).wide += 1;
      else cells.push({ words, wide: 1, step, result });
    }
    return html`<tr class="${when}"><th scope="row">${botLabel(version)}</th>${cells.map(({ words, wide, step, result }) => html`<td colspan="${wide}" data-open="${version.id}" data-duel="${index}" data-at="${step}">${words || html`<b>+${result.profit}</b>`}</td>`)}</tr>`;
  };
  return html`<div><h2>${botLabel(rival)}, seed ${seed}: ${turnedInto(x, y)}</h2><p>${newIn(older, newer)}</p></div>
    <table class="turned orders"><thead><tr><th>Order</th>${shown.map(({ before, cause }) => html`<th class="${cause}">${before.order}</th>`)}</tr></thead><tbody>${line(older, 'before')}${line(newer, 'after')}</tbody></table>
    <p>${same ? 'Alike in both playings' : `Playing ${shown[0].before.playing} shown`}: ${x.total[0]} − <b class="older">${sumOf(changes, 'before')}</b> + <b class="newer">${sumOf(changes, 'after')}</b> = ${y.total[0]} points</p>`;
}

const addedUp = (points) => (points < 0 ? `−${grouped(-points)}` : `+${grouped(points)}`);
const tone = (difference) => (difference > 0 ? 'gain' : difference < 0 ? 'drop' : '');

/** The chosen duel: both versions' results on every changed order, first as a picture, then as a list. */
function changesIn(app, { duels, versions }, { duel: chosen }) {
  const duel = duels[chosen];
  const { x, y, changes, rival, seed } = duel;
  const [older, newer] = versions;
  return html`<h2>${botLabel(rival)}, seed ${seed}: ${plural(changes.length, 'order')} changed, ${turnedInto(x, y)}</h2>
    <div class="waybill">${changeChart(app, duel, versions)}
      <div class="reckoning"><p>${changes.length === 0 ? 'Both versions got the same result on every order.' : html`Yellow: ${newIn(older, newer)} Grey: a knock-on of earlier changes.`}</p>
        <p class="sum">${x.total[0]} − <b class="older">${sumOf(changes, 'before')}</b> + <b class="newer">${sumOf(changes, 'after')}</b> = ${y.total[0]}</p></div></div>
    ${changes.length > 0 && html`<h3 class="in-full">${changes.length === 1 ? 'The changed order' : `All ${changes.length} changed orders`} in full</h3>
    <table class="changes"><thead><tr><th class="name">Order</th><th>Units</th><th>Ceiling</th><th>${botLabel(older)}</th><th>${botLabel(newer)}</th><th>Points</th><th class="name">Why</th><th>Replay it</th></tr></thead>
      <tbody>${changes.map((change) => changeRow(change, versions))}</tbody></table>`}`;
}

function changeChart(app, { x, y, changes }, [older, newer]) {
  const most = Math.max(1, ...changes.flatMap(({ before, after }) => [earned(before), earned(after)]));
  const column = (change) => {
    const { before, after, step, cause } = change;
    const height = (result) => `${((earned(result) / most) * 100).toFixed(1)}%`;
    return html`<button class="change ${cause}" data-open="${newer.id}" data-at="${step}" title="${orderName(before)}: ${resultOf(before)} became ${resultOf(after)}. Open the replay">
      <span class="older">${earned(before) > 0 ? html`<i style="height:${height(before)}"></i><b>${signed(before.profit)}</b>` : html`<small>${shortReason(before)}</small>`}</span>
      <em>${before.order}</em>
      <span class="newer">${earned(after) > 0 ? html`<i style="height:${height(after)}"></i><b>${signed(after.profit)}</b>` : html`<small>${shortReason(after)}</small>`}</span>
    </button>`;
  };
  const groups = [1, 2].map((playing) => changes.filter((change) => change.before.playing === playing));
  return html`<div class="chart${changes.length > 24 ? ' dense' : ''}" style="--n:${Math.max(changes.length, 12)}">
    <div class="versions-side"><p>${botMenu(app, 'x', 'Before', older.id)}<b>${portrait(older)}${x.total[0]}<small>: ${x.total[1]}</small></b></p><span>Order</span><p>${botMenu(app, 'y', 'After', newer.id)}<b>${portrait(newer)}${y.total[0]}<small>: ${y.total[1]}</small></b></p></div>
    ${groups.map((group, i) => group.length > 0 && html`<div class="playing" style="flex-grow:${group.length}" role="group" aria-label="Playing ${i + 1}"><h3>Playing ${i + 1}</h3>${group.map(column)}</div>`)}
  </div>`;
}

function turnedInto(x, y) {
  const outcome = ({ winner }) => (winner === 0 ? 'win' : winner === null ? 'draw' : 'loss');
  return outcome(x) === outcome(y) ? `still a ${outcome(y)}` : `a ${outcome(x)} became a ${outcome(y)}`;
}

const earned = (step) => (step.winner === 0 ? step.profit : 0);
const sumOf = (changes, when) => changes.reduce((sum, change) => sum + earned(change[when]), 0);
const orderName = (step) => `Playing ${step.playing}, order ${step.order}`;

function shortReason(step) {
  if (step.size > step.capacityBefore[0]) return `${step.capacityBefore[0]} left`;
  return step.bids[0] === null ? 'pass' : step.checks[0] === 'valid' ? 'lost' : 'invalid';
}

function resultOf(step) {
  if (step.winner === 0) return `bid ${step.bids[0]}, won ${signed(step.profit)}`;
  if (step.size > step.capacityBefore[0]) return `${plural(step.capacityBefore[0], 'unit')} left`;
  if (step.bids[0] === null) return 'passed';
  return step.checks[0] === 'valid' ? `bid ${step.bids[0]}, lost to ${step.bids[1]}` : `bid ${step.bids[0]}, not valid`;
}

function changeRow({ before, after, step, difference, cause }, [older, newer]) {
  const why = cause === 'direct' ? `${shortName(newer, older)}'s own choice` : before.capacityBefore[0] !== after.capacityBefore[0] ? `${before.capacityBefore[0]} units left became ${after.capacityBefore[0]}` : `The rival's ${before.capacityBefore[1]} units left became ${after.capacityBefore[1]}`;
  return html`<tr class="${cause}"><th class="name" scope="row">${orderName(before)}</th><td>${before.size}</td><td>${before.ceiling}</td><td>${resultOf(before)}</td><td>${resultOf(after)}</td><td><b class="${tone(difference)}">${signed(difference)}</b></td><td class="name">${why}</td>
    <td><button data-open="${older.id}" data-at="${step}">v${older.version}</button> <button data-open="${newer.id}" data-at="${step}">v${newer.version}</button></td></tr>`;
}
