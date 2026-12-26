// The live duel: one order at a time, first both bids sealed, then open.
import { RULES, costOf, validRange } from './lowest-valid-bid-wins.js';
import { RANGES, viewFromLog } from './bot-interface.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { botById, botLabel } from './ten-built-in-bots.js';
import { playComparison, winsOfBoth } from './comparison-screen.js';
import { playLeague } from './leaderboard-screen.js';
import { priceRuler } from './price-ruler.js';
import { pointsByOrder } from './all-sixty-orders.js';
import { capacitySum, cargo, grouped, html, icon, paint, plural, portrait, scoreSum, SIDE, sideName } from './page-parts.js';

const SEALED_MS = 420;
const OPEN_MS = 1150;
const SPEEDS = [1, 3, 10];

/** All of a duel's rules in one line, with the engine's own numbers. */
const THE_RULES = [
  html`<b>${RULES.orders}</b> orders × <b>2</b>, seats swapped`,
  html`<b>${RULES.size.join('–')}</b> units`,
  html`Ceiling <b>${RULES.ceiling.join('–')}</b>`,
  html`Cost <b>${RULES.costPerUnit}</b> a unit`,
  html`Capacity <b>${RULES.capacity}</b> each`,
  'Lowest valid sealed bid wins',
  html`Tie: seat <b>${RULES.tieGoesToSeat}</b>`,
  'No valid bid: nobody',
];

/** Show the duel in `root`. Returns what the app needs to redraw it, stop it and steer it from the keyboard. */
export function openArena(root, app) {
  let timer = null;
  let sealed = false;
  let speed = 0;

  root.innerHTML = String(html`<section class="arena">
    <p class="the-rules">${THE_RULES.map((rule) => html`<span>${rule}</span>`)}</p>
    <div class="order-line" data-part="order"></div>
    <div class="trucks" data-part="trucks"></div>
    <div data-part="ruler"></div>
    <div class="waybill" data-part="strip"></div>
    <div class="behind"><div class="contract" data-part="contract"></div><div class="doors" data-part="doors"></div></div>
    <div class="controls" data-part="controls"></div>
  </section>`);
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  function draw() {
    const { duel, step: at } = app.state;
    const { log } = duel;
    const step = log.steps[at];
    paint(part('order'), orderLine(log, at, sealed));
    paint(part('trucks'), [0, 1].map((side) => truck(app, log, step, side, sealed)));
    paint(part('ruler'), priceRuler(log, step, { sealed }));
    paint(part('strip'), pointsByOrder(log, at, at + (sealed ? 0 : 1)));
    paint(part('contract'), contract(log, step, sealed));
    paint(part('controls'), controls(timer !== null, at, log, SPEEDS[speed]));
  }

  /** What stands behind this duel: both bots' places in the league, and what the newer version of a bot won. */
  const lines = [oneAtATime(), oneAtATime()];
  async function standing() {
    paint(part('doors'), doors(app, [], null));
    await new Promise((painted) => setTimeout(painted, 30)); // the duel first
    try {
      const [rows, report] = await Promise.all([playLeague(lines[0], app), playComparison(lines[1], app, app.settings.compare)]);
      if (part('doors')) paint(part('doors'), doors(app, rows, report));
    } catch { /* a typed bot that fails says so on the screen that shows it */ }
  }

  const wait = (ms) => { timer = setTimeout(tick, ms / SPEEDS[speed]); };
  const lastStep = () => app.state.duel.log.steps.length - 1;

  function tick() {
    if (sealed) {
      sealed = false;
      wait(OPEN_MS);
    } else if (app.state.step === lastStep()) {
      timer = null;
    } else {
      app.goTo(app.state.step + 1);
      sealed = true;
      wait(SEALED_MS);
    }
    draw();
  }

  function pause() {
    clearTimeout(timer);
    timer = null;
    sealed = false;
  }

  const jump = (to) => { pause(); app.goTo(to); draw(); };
  const actions = {
    first: () => jump(0),
    back: () => jump(app.state.step - 1),
    next: () => jump(app.state.step + 1),
    last: () => jump(lastStep()),
    play: () => {
      if (timer !== null) pause();
      else {
        if (app.state.step === lastStep()) app.goTo(0);
        wait(OPEN_MS / 2);
      }
      draw();
    },
    speed: () => { speed = (speed + 1) % SPEEDS.length; root.firstChild.style.setProperty('--speed', SPEEDS[speed]); draw(); },
    replay: () => app.open('replay'),
    write: () => app.open('developer'),
    export: () => app.exportLog(),
    import: () => app.importLog(),
  };

  root.onclick = (event) => {
    const target = event.target.closest('[data-action], [data-step]');
    if (target?.dataset.step) jump(Number(target.dataset.step));
    else if (target) actions[target.dataset.action]?.();
  };
  root.onchange = (event) => {
    if (!event.target.dataset.side) return;
    pause();
    app.chooseBot(Number(event.target.dataset.side), event.target.value);
  };
  draw();
  return { draw, ready: standing(), stop() { pause(); lines.forEach((line) => line.stop()); }, keys: { ' ': actions.play, ArrowLeft: actions.back, ArrowRight: actions.next, Home: actions.first, End: actions.last } };
}

/** Which order this is, what it needs and pays, and how it went; at the very end, who won the duel. */
function orderLine(log, at, sealed) {
  const step = log.steps[at];
  const over = at === log.steps.length - 1;
  const [text, side] = sealed ? ['Both bids are sealed', null] : over ? [result(log), log.winner] : [verdict(log, step), step.winner];
  return html`<h1>Playing ${step.playing} of 2, order ${step.order} of ${RULES.orders}</h1><p>${plural(step.size, 'unit')}, pays up to ${step.ceiling}</p><p class="verdict ${SIDE[side] ?? ''}">${text}</p>`;
}

function verdict(log, step) {
  if (step.winner === null) return validRange(step) === null ? 'No bid can be valid: it goes to nobody' : 'No valid bid: it goes to nobody';
  const name = sideName(log, step.winner);
  if (step.decidedBy === 'tie') return `Equal bids: ${name} wins from seat ${RULES.tieGoesToSeat}`;
  return `${name} wins: ${step.decidedBy === 'only-valid' ? 'the only valid bid' : `${step.bids[step.winner]} is lower than ${step.bids[1 - step.winner]}`}`;
}

/** How the duel ended: the higher total wins, equal totals are a draw. */
const result = (log) => (log.winner === null ? `The duel is a draw, ${log.total.join(' to ')}` : `${sideName(log, log.winner)} wins the duel ${log.total[log.winner]} to ${log.total[1 - log.winner]}`);

/** A bot drives a truck: its name, bid and score on the side, its capacity in the hold, its seat on the door. */
function truck(app, log, step, side, sealed) {
  const won = !sealed && step.winner === side;
  const left = step.capacityBefore[side];
  const after = sealed ? left : step.capacityAfter[side];
  const long = won && `${step.totalAfter[side] - step.profit}${step.profit}`.length > 4;
  const choices = app.botChoices().map((bot) => html`<option value="${bot.id}"${bot.id === log.bots[side].id ? html` selected` : ''}>${bot.label}</option>`);
  return html`<div class="truck ${SIDE[side]}${won ? ' won' : ''}">
    <img src="art/truck-${SIDE[side]}.webp" alt=""><span class="window">${portrait(log.bots[side])}</span>
    <p class="seat">Seat <b>${step.seats.indexOf(side) + 1}</b></p>
    <div class="board">
      <div class="driver"><label><span class="hidden">Bot ${SIDE[side].toUpperCase()}</span><select data-side="${side}">${choices}</select></label><p>${answer(step.bids[side], sealed)}</p></div>
      <div class="figure score${long ? ' long' : ''}"><span>Score</span><b>${scoreSum(step, side, won)}</b></div>
      <ul class="terms">${terms(step, side, sealed).map(([met, name, sum]) => html`<li class="${MET[met]}">${icon(MET[met])} ${name} <b>${sum}</b></li>`)}</ul>
    </div>
    <div class="hold">${cargo(left, after, side === 1)}<p class="figure"><span>Capacity left of ${RULES.capacity}</span><b>${capacitySum(step, side, won)}</b></p></div>
  </div>`;
}

const answer = (bid, sealed) => (sealed ? html`sealed ${envelope()}` : bid === null ? 'passes' : html`bids <b>${bid}</b>`);

const MET = { true: 'tick', false: 'cross', null: 'open' };

/** The four things a bid must meet to win the order: [met, name, its numbers]. Null is a question the bid has not come to. */
function terms(step, side, sealed) {
  const [cost, left] = [costOf(step.size), step.capacityBefore[side]];
  const room = [sealed ? null : step.size <= left, 'Enough capacity', `${step.size} ${step.size <= left ? '≤' : '>'} ${left}`];
  const bid = sealed ? null : step.bids[side];
  if (bid === null) return [[null, 'Above cost', `> ${cost}`], room, [null, 'Up to ceiling', `≤ ${step.ceiling}`], [null, 'Lowest bid', sealed ? '?' : 'no bid']];
  const above = step.checks[side] === 'not-whole' ? [false, 'Whole number', bid] : [bid > cost, 'Above cost', `${bid} ${bid > cost ? '>' : '≤'} ${cost}`];
  return [above, room, [bid <= step.ceiling, 'Up to ceiling', `${bid} ${bid <= step.ceiling ? '≤' : '>'} ${step.ceiling}`], lowest(step, side)];
}

/** The last of the four: how this bid stands against the other one. */
function lowest(step, side) {
  const [bid, other] = [step.bids[side], step.bids[1 - side]];
  const won = step.winner === side;
  if (step.checks[side] !== 'valid') return [null, 'Lowest bid', 'not valid'];
  if (step.decidedBy === 'only-valid') return [true, 'Only valid bid', ''];
  if (step.decidedBy === 'tie') return [won, `Tie, seat ${step.seats.indexOf(side) + 1}`, `${bid} = ${other}`];
  return [won, 'Lowest bid', `${bid} ${won ? '<' : '>'} ${other}`];
}

/** The bot interface with this order in it: what each bot was given, which is all it sees, and what it returned. */
function contract(log, step, sealed) {
  const views = [0, 1].map((side) => Object.entries(viewFromLog(step, side)));
  const luck = log.bots.some(({ id }) => botById(id)?.bid.length > 1);
  return html`<h2>Bot<br> interface</h2>
    <table${luck && html` class="luck"`}><thead><tr><th><span class="hidden">Bot</span>bid({</th>${views[0].map(([name], i) => html`<th><b>${name}</b>${i < views[0].length - 1 && ','}</th>`)}<th>}<span>${luck && ', random'}</span>)<span>: number | null</span></th></tr></thead>
      <tbody><tr class="range"><th scope="row">range</th>${views[0].map(([name]) => html`<td>${RANGES[name].join('–')}</td>`)}<td><span>null is a pass</span></td></tr>
        ${[0, 1].map((side) => html`<tr class="${SIDE[side]}"><th scope="row"><span>${sideName(log, side)}</span></th>${views[side].map(([, value]) => html`<td>${value}</td>`)}<td>${sealed ? html`<span>has answered</span>` : html`<span>returned</span> <b>${step.bids[side] ?? 'null'}</b>`}</td></tr>`)}</tbody></table>`;
}

/** The way to the two tables, each with its result: where both bots stand, and what both versions won. */
function doors(app, rows, report) {
  const placed = app.state.bots.map((id, side) => ({ side, place: rows.findIndex((row) => row.bot.id === id) + 1 }))
    .filter(({ place }, side, both) => place > 0 && (side === 0 || place !== both[0].place)).sort((p, q) => p.place - q.place);
  const places = placed.length > 0 ? placed.map(({ side, place }) => html` <b class="${SIDE[side]}">${nth(place)} ${botLabel(rows[place - 1].bot)}</b>`) : rows.slice(0, 1).map(({ bot }) => html` <b>1st ${botLabel(bot)}</b>`);
  return html`<a href="#/leaderboard"><span>Leaderboard</span>${places}${rows.length > 0 && html` <small>of ${rows.length} bots</small>`}</a>
    <a href="#/compare"><span>Compare</span>${report && winsOfBoth(report)}</a>`;
}

const nth = (place) => `${place}${(place % 100 - place % 10 !== 10 && { 1: 'st', 2: 'nd', 3: 'rd' }[place % 10]) || 'th'}`;

const envelope = () => html`<svg class="envelope" viewBox="0 0 60 40" aria-hidden="true"><rect x="2" y="2" width="56" height="36" rx="3"/><path d="M3 4l27 20L57 4"/></svg>`;

function controls(playing, at, log, speed) {
  const end = at === log.steps.length - 1;
  const button = (action, name, off) => html`<button data-action="${action}" aria-label="${name}" title="${name}"${off ? html` disabled` : ''}>${icon(action)}</button>`;
  return html`${button('first', 'First order', at === 0)}${button('back', 'Step back', at === 0)}
    <button class="main" data-action="play">${icon(playing ? 'pause' : 'play')}${playing ? 'Pause' : 'Play'}</button>
    ${button('next', 'Step forward', end)}${button('last', 'Last order', end)}<button data-action="speed" title="Playing speed">Speed ${speed}×</button>
    <button data-action="replay">Replay and explain</button><button data-action="write">Write a bot</button>
    <button class="apart" data-action="export">Export log JSON</button><button data-action="import">Import log JSON</button>`;
}
