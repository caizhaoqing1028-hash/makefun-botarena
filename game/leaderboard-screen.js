// The league table, beside it what a new version of a bot changed, and below them who beats whom.
import { seedsFrom } from './round-robin-leaderboard.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { BUILT_IN_BOTS, botLabel } from './ten-built-in-bots.js';
import { changesAtAGlance, playComparison } from './comparison-screen.js';
import { html, paint, portrait } from './page-parts.js';

export function openLeaderboard(root, app) {
  const { league, compare } = app.settings;
  const line = oneAtATime();
  const second = oneAtATime();
  let report = null;
  root.innerHTML = '<section class="league"><div class="two"><div class="standings"><div data-part="head"></div><div class="wide" data-part="table"></div><p data-part="sum"></p></div><div class="glance" data-part="news"></div></div><div data-part="foot"></div></section>';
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
    paint(part('head'), html`<h1>Round robin: ${botLabel(top.bot)} leads ${rows.length} bots</h1>`);
    paint(part('table'), html`<table class="places" style="--bots:${rows.length}"><thead><tr class="caption"><th colspan="2"></th><th colspan="${rows.length}">+ beats, − loses to</th><th colspan="5"></th></tr>
      <tr><th></th><th class="name">Bot</th>${rows.map(({ bot }, i) => html`<th class="versus" title="${botLabel(bot)}">${i + 1}</th>`)}<th title="Duels won">W</th><th title="Duels drawn">D</th><th title="Duels lost">L</th><th class="points" title="3 for a win, 1 for a draw">Points</th><th title="Average score of a duel">Avg</th></tr></thead>
      <tbody>${rows.map((row, i) => html`<tr><td class="rank">${i + 1}</td><th class="name" scope="row">${portrait(row.bot)}${botLabel(row.bot)}</th>${rows.map(({ bot }) => meeting(row, bot, ({ wins, losses }) => (wins > losses ? '+' : wins < losses ? '−' : '=')))}<td>${row.wins}</td><td class="less">${row.draws}</td><td>${row.losses}</td><td class="points">${row.points}</td><td class="average">${row.average.toFixed(0)}</td></tr>`)}</tbody></table>`);
    paint(part('sum'), html`<span>Win 3, draw 1: ${top.wins} × 3 + ${top.draws} = ${top.points} points</span> <span>${whoBeats(rows)}</span>`);
    paint(part('foot'), html`<p>Press a square to watch the first of its duels.
      ${app.botChoices().some((bot) => bot.mine) && html`<label><input type="checkbox" name="mine"${league.mine ? html` checked` : ''}> Let my saved bots play too</label>`}</p>
      <h2>Duels won of ${seeds.length} against each</h2><div class="wide"><table class="meetings" style="--bots:${rows.length}"><thead><tr><th class="name">Bot</th>${rows.map(({ bot }) => html`<th class="versus" title="${botLabel(bot)}">${portrait(bot)}<span class="hidden">${botLabel(bot)}</span></th>`)}<th>All</th></tr></thead>
      <tbody>${rows.map((row) => html`<tr><th class="name" scope="row">${portrait(row.bot)}${botLabel(row.bot)}</th>${rows.map(({ bot }) => meeting(row, bot, ({ wins }) => wins))}<td>${row.wins}</td></tr>`)}</tbody></table></div>
      <h2>How they bid</h2><dl class="bots">${BUILT_IN_BOTS.map((bot) => html`<dt>${portrait(bot)}${botLabel(bot)}</dt><dd>${bot.about}</dd>`)}</dl>`);
  }

  /** The comparison as it is set on its own screen, in short. */
  async function news() {
    try {
      report = await playComparison(second, app, compare);
      paint(part('news'), changesAtAGlance(report, compare.duel));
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
      const { seed, rival } = report.duels[compare.duel];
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

/** One square: this row's bot against that column's, coloured by who won more of their duels. */
function meeting(row, rival, say) {
  if (row.bot.id === rival.id) return html`<td class="versus self"></td>`;
  const { wins, draws, losses } = row.against[rival.id];
  const share = (wins + draws / 2) / (wins + draws + losses);
  const mood = share > 0.5 ? 'up' : share < 0.5 ? 'down' : 'even';
  return html`<td class="versus ${mood}" style="--by:${(Math.abs(share - 0.5) * 2).toFixed(2)}"><button data-duel="${row.bot.id}|${rival.id}" title="${botLabel(row.bot)} against ${botLabel(rival)}: ${wins} won, ${draws} drawn, ${losses} lost">${say(row.against[rival.id])}</button></td>`;
}

/** The table's own story: who beats the leader. */
function whoBeats(rows) {
  const { bot: leader } = rows[0];
  const better = rows.slice(1).map((row) => ({ bot: row.bot, ...row.against[leader.id] })).filter(({ wins, losses }) => wins > losses).sort((p, q) => q.wins - q.losses - (p.wins - p.losses));
  if (better.length === 0) return 'Nobody beats it.';
  const [{ bot, wins, losses }] = better;
  return better.length === 1 ? `Only ${botLabel(bot)} beats it, ${wins} to ${losses}.` : `${better.length} bots beat it, ${botLabel(bot)} by ${wins} to ${losses}.`;
}
