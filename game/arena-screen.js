// The live duel: one order at a time, first both bids sealed, then open.
import { RULES, costOf, validRange } from './lowest-valid-bid-wins.js';
import { viewFromLog } from './bot-interface.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { botById, botLabel } from './ten-built-in-bots.js';
import { playComparison, winsInALine } from './comparison-screen.js';
import { playLeague } from './leaderboard-screen.js';
import { priceRuler, reasonFor } from './price-ruler.js';
import { orderStacks } from './all-sixty-orders.js';
import { capacitySum, cargo, grouped, html, icon, paint, plural, portrait, scoreSum, SIDE, sideName, signed } from './page-parts.js';

const SEALED_MS = 420;
const OPEN_MS = 1150;
const SPEEDS = [1, 3, 10];

/** The rules, read off the engine's own numbers. The bid's limits stand on the trucks, beside the bids. */
const RULE_PLATE = [
  [`${RULES.orders} orders`, 'twice, seats swapped'],
  [`${RULES.size.join('–')} units`, 'an order needs'],
  [`${RULES.ceiling.join('–')} points`, 'is its ceiling'],
  [`${RULES.costPerUnit} a unit`, 'is the cost'],
  [`${RULES.capacity} units`, 'capacity each time'],
  ['Lowest', 'valid sealed bid wins'],
  [`Seat ${RULES.tieGoesToSeat}`, 'wins equal bids'],
  ['Nobody', 'if no bid is valid'],
];

/** Show the duel in `root`. Returns what the app needs to redraw it, stop it and steer it from the keyboard. */
export function openArena(root, app) {
  let timer = null;
  let sealed = false;
  let speed = 0;

  root.innerHTML = String(html`<section class="arena">
    <div class="order-line" data-part="order"></div>
    <div class="trucks" data-part="trucks"></div>
    <div data-part="ruler"></div>
    <div class="waybill">
      <div data-part="strip"></div>
      <div class="calls"><div data-part="calls"></div><div class="before" data-part="before"></div></div>
      <div class="doors" data-part="doors"></div>
      <dl class="plate">${RULE_PLATE.map(([rule, about]) => html`<div><dt>${rule}</dt><dd>${about}</dd></div>`)}</dl>
    </div>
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
    paint(part('strip'), orderStacks(log, at, at + (sealed ? 0 : 1)));
    paint(part('calls'), [0, 1].map((side) => call(log, step, side, sealed)));
    paint(part('before'), at === 0 ? html`<p>The first order</p>` : log.steps.slice(Math.max(0, at - 2), at).reverse().map((one) => earlier(log, one)));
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
      <label class="driver"><span class="hidden">Bot ${SIDE[side].toUpperCase()}</span><select data-side="${side}">${choices}</select></label><p class="how">${sealed ? 'Has answered' : outcome(step, side)}</p>
      ${bidFigure(step, side, sealed)}
      <div class="figure score${long ? ' long' : ''}"><span>Score</span><b>${scoreSum(step, side, won)}</b></div>
    </div>
    <div class="hold">${cargo(left, after, side === 1)}<p class="figure"><span>Capacity left of ${RULES.capacity}</span><b>${capacitySum(step, side, won)}</b></p></div>
  </div>`;
}

/** The bid written as the rule it has to meet, so its validity can be read off; the broken half of an invalid one is struck. */
function bidFigure(step, side, sealed) {
  const bid = step.bids[side];
  if (sealed || bid === null) return html`<div class="figure"><span>Sealed bid</span><b>${sealed ? envelope() : 'Pass'}</b></div>`;
  const broken = (check) => (step.checks[side] === check ? html` class="broken"` : '');
  return html`<div class="figure"><span>${step.checks[side] === 'valid' ? html`${icon('tick')} Valid: cost` : html`${icon('cross')} Cost`} &lt; bid ≤ ceiling</span><b><i${broken('not-above-cost')}>${costOf(step.size)} &lt;</i> ${bid} <i${broken('over-ceiling')}>≤ ${step.ceiling}</i></b></div>`;
}

/** The very call the engine made: a bot sees this and nothing else. */
function call(log, step, side, sealed) {
  const view = Object.entries(viewFromLog(step, side)).map(([name, value]) => `${name}: ${value}`).join(', ');
  const luck = botById(log.bots[side].id)?.bid.length > 1 ? ', random' : '';
  return html`<p class="call ${SIDE[side]}"><b>${sideName(log, side)}</b> <code>bid({ ${view} }${luck})</code> ${sealed ? 'has answered' : html`returned <b>${step.bids[side] ?? 'null'}</b>`}</p>`;
}

/** The way to the two tables, each with its result in a line. */
function doors(app, rows, report) {
  const place = (id) => rows.findIndex((row) => row.bot.id === id) + 1;
  const places = [...new Set(app.state.bots)].filter(place).map((id) => `${botLabel(rows[place(id) - 1].bot)} ${place(id)}${{ 1: 'st', 2: 'nd', 3: 'rd' }[place(id)] ?? 'th'}`);
  const duels = (rows.length * (rows.length - 1)) / 2 * app.settings.league.count;
  return html`<a href="#/leaderboard"><b>Leaderboard</b> ${rows.length > 0 && `${rows.length} bots, ${grouped(duels)} duels: ${places.join(', ') || `${botLabel(rows[0].bot)} leads`}`}</a>
    <a href="#/compare"><b>Compare</b> ${report && winsInALine(report)}</a>`;
}

/** An order before this one: both bids, and who won it for how much. */
function earlier(log, step) {
  return html`<p>Order ${step.order}</p><p>${[0, 1].map((side) => html`<b class="${SIDE[side]}">${step.bids[side] ?? 'pass'}</b>${side === 0 && ' : '}`)}</p><p>${step.winner === null ? 'nobody' : `${sideName(log, step.winner)} ${signed(step.profit)}`}</p>`;
}

function outcome(step, side) {
  if (step.bids[side] === null) return step.size > step.capacityBefore[side] ? `Needs ${step.size}, has ${step.capacityBefore[side]}` : 'Passes';
  if (step.checks[side] !== 'valid') return `Not valid: ${reasonFor(step.checks[side])}`;
  if (step.winner === side) return { tie: 'Tie, seat 1 wins it', 'only-valid': 'Only valid bid', lowest: 'Lowest valid bid' }[step.decidedBy];
  return step.decidedBy === 'tie' ? 'Tie, but in seat 2' : `Beaten by ${plural(step.bids[side] - step.bids[1 - side], 'point')}`;
}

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
