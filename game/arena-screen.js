// The live duel: one order at a time, first both bids sealed, then open.
import { RULES, costOf, validRange } from './lowest-valid-bid-wins.js';
import { viewFromLog } from './bot-interface.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { botById } from './ten-built-in-bots.js';
import { playComparison, winsOfBoth } from './comparison-screen.js';
import { priceRuler, reasonFor } from './price-ruler.js';
import { pointsByOrder } from './all-sixty-orders.js';
import { capacitySum, cargo, html, icon, paint, plural, portrait, SIDE, sideName } from './page-parts.js';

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
    <div class="behind"><div class="contract" data-part="contract"></div><a class="door" href="#/compare" data-part="door"></a></div>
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

  /** Beside the duel the comparison is played, for what the newer version of a bot won. */
  const line = oneAtATime();
  async function compared() {
    paint(part('door'), html`<span>Compare</span>`);
    await new Promise((painted) => setTimeout(painted, 30)); // the duel first
    try {
      const report = await playComparison(line, app, app.settings.compare);
      if (part('door') !== null) paint(part('door'), winsOfBoth(report));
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
  return { draw, ready: compared(), stop() { pause(); line.stop(); }, keys: { ' ': actions.play, ArrowLeft: actions.back, ArrowRight: actions.next, Home: actions.first, End: actions.last } };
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
  const total = step.totalAfter[side] - (sealed && step.winner === side ? step.profit : 0);
  const choices = app.botChoices().map((bot) => html`<option value="${bot.id}"${bot.id === log.bots[side].id ? html` selected` : ''}>${bot.label}</option>`);
  return html`<div class="truck ${SIDE[side]}${won ? ' won' : ''}">
    <img src="art/truck-${SIDE[side]}.webp" alt=""><span class="window">${portrait(log.bots[side])}</span>
    <p class="seat">Seat <b>${step.seats.indexOf(side) + 1}</b></p>
    <div class="board">
      <p class="driver"><label><span class="hidden">Bot ${SIDE[side].toUpperCase()}</span><select data-side="${side}">${choices}</select></label> ${sealed ? 'has bid' : step.bids[side] === null ? 'passes' : 'bids'}</p>
      <p class="score"><span>Score${won && ` ${total - step.profit} + ${step.profit} =`}</span><b>${total}</b></p>
      <p class="answer">${answer(step, side, sealed)}</p>
      <p class="terms">${!sealed && terms(step, side).map(([met, words]) => html`<span class="${met ? 'tick' : 'cross'}">${icon(met ? 'tick' : 'cross')} ${words}</span>`)}</p>
    </div>
    <div class="hold">${cargo(left, after, side === 1)}<p class="figure"><span>Capacity left of ${RULES.capacity}</span><b>${capacitySum(step, side, won)}</b></p></div>
  </div>`;
}

/** A bid as the sum it has to pass: cost < bid ≤ ceiling. */
function answer(step, side, sealed) {
  const [cost, bid] = [costOf(step.size), step.bids[side]];
  if (sealed) return envelope();
  if (bid === null) return html`<b class="pass">no bid</b>`;
  return html`${cost} ${bid > cost ? '<' : '≥'} <b>${bid}</b> ${bid <= step.ceiling ? '≤' : '>'} ${step.ceiling}`;
}

/** What the bid met and what it did not, in a line: is it valid, and is it the lowest? Each is [met, words]. */
function terms(step, side) {
  const [units, check, won] = [`${plural(step.size, 'unit')} fit${step.size === 1 ? 's' : ''}`, step.checks[side], step.winner === side];
  if (step.size > step.capacityBefore[side]) return [[false, `No room for ${plural(step.size, 'unit')}`]];
  if (check === 'pass') return [[true, units]];
  if (check !== 'valid') return [[false, `Not valid: ${reasonFor(check)}`]];
  const least = { 'only-valid': 'Only valid bid', tie: `Equal bids: seat ${RULES.tieGoesToSeat} wins`, lowest: won ? 'Lowest valid bid' : `${plural(step.bids[side] - step.bids[1 - side], 'point')} too high` }[step.decidedBy];
  return [[true, `Valid, ${units}`], [won, least]];
}

/** The bot interface at work: the call each bot was sent, which is all it sees, and what it returned. */
function contract(log, step, sealed) {
  return html`<h2>Bot interface<small>null is a pass</small></h2>${[0, 1].map((side) => html`<b class="${SIDE[side]}">${sideName(log, side)}</b>
    <code>bid({ ${Object.entries(viewFromLog(step, side)).map(([name, value], i) => html`${i > 0 && ', '}<i>${name}:</i> ${value}`)} }${botById(log.bots[side].id)?.bid.length > 1 && ', random'})</code><code>${sealed ? '' : html`→ <b>${step.bids[side] ?? 'null'}</b>`}</code>`)}`;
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
