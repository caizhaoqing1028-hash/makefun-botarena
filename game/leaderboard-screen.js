// The league table with the duels won against each bot, and below it what a new version of a bot changed.
import { seedsFrom } from './round-robin-leaderboard.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { BUILT_IN_BOTS, botLabel } from './ten-built-in-bots.js';
import { changesAtAGlance, playComparison } from './comparison-screen.js';
import { grouped, html, paint, plural, portrait } from './page-parts.js';

export function openLeaderboard(root, app) {
  const { league, compare } = app.settings;
  const line = oneAtATime();
  const second = oneAtATime();
  let report = null;
  root.innerHTML = '<section class="league"><div class="over" data-part="head"></div><div class="wide" data-part="table"></div><p data-part="sum"></p><div class="glance" data-part="news"></div><div data-part="foot"></div></section>';
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  async function draw() {
    const seeds = seedsFrom(league.first, league.count);
    let rows;
    try {
      rows = await playLeague(line, app);
    } catch (error) {
      paint(part('head'), html`<h1>The league stopped</h1><p class="problem">${error.message}</p>`);
      return;
    }
    const [top] = rows;
    paint(part('head'), html`<h1>Round robin: ${botLabel(top.bot)} leads</h1><p>Duels won of ${seeds.length} against each bot</p>`);
    paint(part('table'), html`<table class="places" style="--bots:${rows.length}"><thead><tr><th></th><th class="name">${rows.length} bots</th><th title="Duels won">W</th><th title="Duels drawn">D</th><th title="Duels lost">L</th><th class="points" title="3 for a win, 1 for a draw">Points</th><th title="Average score of a duel">Avg</th>${rows.map(({ bot }, i) => html`<th class="versus" title="${botLabel(bot)}">${i + 1}${portrait(bot)}</th>`)}</tr></thead>
      <tbody>${rows.map((row, i) => html`<tr><td class="rank">${i + 1}</td><th class="name" scope="row">${portrait(row.bot)}${botLabel(row.bot)}</th><td>${row.wins}</td><td class="less">${row.draws}</td><td>${row.losses}</td><td class="points">${row.points}</td><td class="average">${row.average.toFixed(0)}</td>${rows.map(({ bot }) => meeting(row, bot))}</tr>`)}</tbody></table>`);
    paint(part('sum'), html`Win 3 points, draw 1: ${top.wins} × 3 + ${top.draws} = ${top.points}. ${whoBeats(rows)}`);
    paint(part('foot'), html`<p>Press a square to watch the first of its duels.
      ${app.botChoices().some((bot) => bot.mine) && html`<label><input type="checkbox" name="mine"${league.mine ? html` checked` : ''}> Let my saved bots play too</label>`}</p>
      <h2>How they bid</h2><dl class="bots">${BUILT_IN_BOTS.map((bot) => html`<dt>${portrait(bot)}${botLabel(bot)}</dt><dd>${bot.about}</dd>`)}</dl>`);
  }

  /** The comparison as it is set on its own screen, in short. */
  async function news() {
    try {
      report = await playComparison(second, app, compare);
      paint(part('news'), changesAtAGlance(report));
    } catch (error) {
      paint(part('news'), html`<h2>The comparison stopped</h2><p class="problem">${error.message}</p>`);
    }
  }

  root.onchange = ({ target }) => {
    if (target.name !== 'mine') return;
    league.mine = target.checked;
    app.relabel();
    draw();
  };
  root.onclick = (event) => {
    const cell = event.target.closest('[data-duel]');
    const change = event.target.closest('[data-open]');
    if (cell) app.openDuel(league.first, cell.dataset.duel.split('|'), 'arena');
    if (change) {
      const { seed, rival } = report.duels[Number(change.dataset.duel)];
      app.openDuel(seed, [change.dataset.open, rival.id], 'replay', Number(change.dataset.at));
    }
  };
  const ready = Promise.all([draw(), news()]);
  return { draw, ready, stop() { line.stop(); second.stop(); }, keys: {} };
}

/** Play the league as it is set: its rows, the leader first. */
export function playLeague(line, app) {
  const { league } = app.settings;
  return line.run({ kind: 'league', bots: app.leagueBots().map((bot) => app.botRef(bot.id)), seeds: seedsFrom(league.first, league.count) });
}

/** The first thing the leader's row of results tells: who won more of their duels than it did. */
function whoBeats([leader, ...others]) {
  const better = others.filter(({ bot }) => leader.against[bot.id].losses > leader.against[bot.id].wins);
  if (better.length === 0) return `Nobody beats ${botLabel(leader.bot)}.`;
  return better.length === 1 ? `Only ${botLabel(better[0].bot)} beats ${botLabel(leader.bot)}.` : `${better.length} bots beat ${botLabel(leader.bot)}.`;
}

/** One square: this row's bot against that column's, coloured by who won more of their duels. */
function meeting(row, rival) {
  if (row.bot.id === rival.id) return html`<td class="versus self"></td>`;
  const { wins, draws, losses } = row.against[rival.id];
  const share = (wins + draws / 2) / (wins + draws + losses);
  const mood = share > 0.5 ? 'up' : share < 0.5 ? 'down' : 'even';
  return html`<td class="versus ${mood}" style="--by:${(Math.abs(share - 0.5) * 2).toFixed(2)}"><button data-duel="${row.bot.id}|${rival.id}" title="${botLabel(row.bot)} against ${botLabel(rival)}: ${wins} won, ${draws} drawn, ${losses} lost">${wins}</button></td>`;
}
