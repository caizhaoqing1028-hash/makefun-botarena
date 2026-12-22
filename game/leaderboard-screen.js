// The league table and, beside it, who beats whom.
import { seedsFrom } from './round-robin-leaderboard.js';
import { oneAtATime } from './bot-sandbox.js';
import { BUILT_IN_BOTS, botLabel } from './built-in-bots.js';
import { html, paint, plural, portrait } from './page-parts.js';

export function openLeaderboard(root, app) {
  const { league } = app.settings;
  const line = oneAtATime();
  root.innerHTML = '<section class="league"><div data-part="head"></div><div class="wide" data-part="table"></div><div data-part="foot"></div></section>';
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  async function draw() {
    const seeds = seedsFrom(league.first, league.count);
    let rows;
    try {
      rows = await line.run({ kind: 'league', bots: app.leagueBots().map((bot) => app.botRef(bot.id)), seeds });
    } catch (error) {
      paint(part('head'), html`<h1>The league stopped</h1><p class="problem">${error.message}</p>`);
      return;
    }
    const pairs = (rows.length * (rows.length - 1)) / 2;
    const [top] = rows;
    paint(part('head'), html`<h1>${headline(rows)}</h1><p>Round robin: ${pairs} pairs × ${plural(seeds.length, 'seed')}, both seat orders. Win 3, draw 1: ${top.wins} × 3 + ${top.draws} = ${top.points}</p>`);
    paint(part('table'), html`<table style="--bots:${rows.length}"><thead><tr><td colspan="7"></td><th class="group" colspan="${rows.length}" scope="colgroup">Duels won–lost against</th></tr>
      <tr><th></th><th class="name">Bot</th><th title="Duels won">W</th><th title="Duels drawn">D</th><th title="Duels lost">L</th><th>Points</th><th title="Mean score of a duel">Average</th>${rows.map(({ bot }) => html`<th class="versus" title="${botLabel(bot)}">${portrait(bot)}<span class="hidden">${botLabel(bot)}</span></th>`)}</tr></thead>
      <tbody>${rows.map((row, i) => html`<tr><td class="rank">${i + 1}</td><th class="name" scope="row">${portrait(row.bot)}${botLabel(row.bot)}</th><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td><td class="points">${row.points}</td><td>${row.average.toFixed(1)}</td>
        ${rows.map(({ bot }) => meeting(row, bot))}</tr>`)}</tbody></table>`);
    paint(part('foot'), html`<p>W, D, L: duels won, drawn and lost. Average: the mean score of a duel. Press a coloured square to watch the first duel of that pair.
      ${app.botChoices().some((bot) => bot.mine) && html`<label><input type="checkbox" name="mine"${league.mine ? html` checked` : ''}> Let my saved bots play too</label>`}</p>
      <h2>How they bid</h2><dl class="bots">${BUILT_IN_BOTS.map((bot) => html`<dt>${portrait(bot)}${botLabel(bot)}</dt><dd>${bot.about}</dd>`)}</dl>`);
  }

  root.onchange = ({ target }) => {
    if (target.name !== 'mine') return;
    league.mine = target.checked;
    app.relabel();
    draw();
  };
  root.onclick = (event) => {
    const cell = event.target.closest('[data-duel]');
    if (cell) app.openDuel(league.first, cell.dataset.duel.split('|'), 'arena');
  };
  const ready = draw();
  return { draw, ready, stop: line.stop, keys: {} };
}

/** One square of the table: this row's bot against that column's. */
function meeting(row, rival) {
  if (row.bot.id === rival.id) return html`<td class="versus self"></td>`;
  const { wins, draws, losses } = row.against[rival.id];
  const share = (wins + draws / 2) / (wins + draws + losses);
  const mood = share > 0.5 ? 'up' : share < 0.5 ? 'down' : 'even';
  return html`<td class="versus ${mood}" style="--by:${(Math.abs(share - 0.5) * 2).toFixed(2)}"><button data-duel="${row.bot.id}|${rival.id}" title="${botLabel(row.bot)} against ${botLabel(rival)}: ${wins} won, ${draws} drawn, ${losses} lost">${wins}–${losses}</button></td>`;
}

/** The table's own story: who leads, and who beats the leader. */
function headline(rows) {
  const { bot: leader } = rows[0];
  const [nemesis] = rows.slice(1).map((row) => ({ bot: row.bot, ...row.against[leader.id] })).filter(({ wins, losses }) => wins > losses).sort((p, q) => q.wins - q.losses - (p.wins - p.losses));
  if (!nemesis) return `${botLabel(leader)} leads and loses to nobody`;
  return `${botLabel(leader)} leads, but ${botLabel(nemesis.bot)} beats it ${nemesis.wins}–${nemesis.losses}`;
}
