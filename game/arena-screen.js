// The live duel: one order at a time, first both bids sealed, then open.
import { RULES, validRange } from './sealed-bid-rules.js';
import { viewFromLog } from './bot-interface.js';
import { botById } from './built-in-bots.js';
import { priceRuler, reasonFor } from './price-ruler.js';
import { cab, hold, html, icon, orderStrip, paint, plural, SIDE, sideName, wheels } from './page-parts.js';

const SEALED_MS = 420;
const OPEN_MS = 1150;
const SPEEDS = [1, 3, 10];

/** Show the duel in `root`. Returns what the app needs to redraw it, stop it and steer it from the keyboard. */
export function openArena(root, app) {
  let timer = null;
  let sealed = false;
  let speed = 0;

  root.innerHTML = String(html`<section class="arena">
    <div class="order-line" data-part="order"></div>
    <div data-part="lane-0"></div>
    <div data-part="ruler"></div>
    <div data-part="lane-1"></div>
    <div data-part="strip"></div>
    <div class="controls" data-part="controls"></div>
  </section>`);
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  function draw() {
    const { duel, step: at } = app.state;
    const { log } = duel;
    const step = log.steps[at];
    paint(part('order'), orderLine(log, at, sealed));
    for (const side of [0, 1]) paint(part(`lane-${side}`), lane(app, log, step, side, sealed));
    paint(part('ruler'), priceRuler(log, step, { sealed }));
    paint(part('strip'), orderStrip(log, at, at + (sealed ? 0 : 1)));
    paint(part('controls'), controls(timer !== null, at, log, SPEEDS[speed]));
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
    speed: () => { speed = (speed + 1) % SPEEDS.length; draw(); },
    replay: () => app.open('replay'),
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
  return { draw, stop: pause, keys: { ' ': actions.play, ArrowLeft: actions.back, ArrowRight: actions.next, Home: actions.first, End: actions.last } };
}

/** Which order this is, what it takes and pays, and the one rule that decides it; at the very end, who won the duel. */
function orderLine(log, at, sealed) {
  const step = log.steps[at];
  const range = validRange(step);
  const over = at === log.steps.length - 1 && !sealed;
  return html`<h1>Playing ${step.playing}, order ${step.order} of ${RULES.orders}</h1>
    <p>${plural(step.size, 'unit')}, pays up to ${step.ceiling}. ${range === null ? 'No bid can be valid.' : `Valid bids: ${range.lowest === range.highest ? range.lowest : `${range.lowest} to ${range.highest}`}.`}</p>
    ${over ? html`<p class="rule result ${SIDE[log.winner] ?? ''}">${result(log)}</p>` : html`<p class="rule">Lowest valid bid wins, a tie goes to seat ${RULES.tieGoesToSeat}</p>`}`;
}

/** How the duel ended: the higher total wins, equal totals are a draw. */
const result = (log) => (log.winner === null ? `The duel is a draw, ${log.total.join(' to ')}` : `${sideName(log, log.winner)} wins the duel ${log.total[log.winner]} to ${log.total[1 - log.winner]}`);

function lane(app, log, step, side, sealed) {
  const won = !sealed && step.winner === side;
  const seat = step.seats.indexOf(side) + 1;
  const left = step.capacityBefore[side];
  const after = sealed ? left : step.capacityAfter[side];
  const total = step.totalAfter[side];
  const before = total - (step.winner === side ? step.profit : 0);
  const bid = step.bids[side];
  const choices = app.botChoices().map((bot) => html`<option value="${bot.id}"${bot.id === log.bots[side].id ? html` selected` : ''}>${bot.label}</option>`);
  return html`<div class="lane ${SIDE[side]}${won ? ' won' : ''}">
    <div class="trailer">
      <p class="seat">Seat<b>${seat}</b></p>
      <div class="who"><label><span class="hidden">Bot ${SIDE[side].toUpperCase()}</span><select data-side="${side}">${choices}</select></label><p>${sealed ? 'Has answered' : outcome(step, side)}</p></div>
      <div class="figure"><span>Sealed bid</span><b>${sealed ? envelope() : bid ?? html`<small>Pass</small>`}</b></div>
      <div class="figure"><span>Capacity left of ${RULES.capacity}</span><b>${won ? html`${left} <i>−</i> ${step.size} <i>=</i> ${after}` : after}</b></div>
      ${hold(left, after)}
      <div class="figure score"><span>Score</span><b>${won ? html`${before} <i>+</i> ${step.profit} <i>=</i> ${total}` : before}</b></div>
    </div>
    ${cab()}
    <p class="call">${wheels(3)}<span><code>${callText(viewFromLog(step, side), botById(log.bots[side].id))}</code> ${sealed ? 'has answered' : html`returned <b>${bid ?? 'null'}</b>`}</span>${wheels(1)}</p>
  </div>`;
}

/** The very call the engine made: a bot sees this and nothing else. */
const callText = (view, bot) => `bid({ ${Object.entries(view).map(([name, value]) => `${name}: ${value}`).join(', ')} }${bot?.bid.length > 1 ? ', random' : ''})`;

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
    <button data-action="replay">Replay and explain</button>
    <span class="legend">Grey: no valid bid</span><button data-action="export">Export log JSON</button><button data-action="import">Import log JSON</button>`;
}
