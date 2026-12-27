// The live duel: one order at a time, first both bids sealed, then open.
import { RULES, costOf, validRange } from './lowest-valid-bid-wins.js';
import { RANGES, viewFromLog } from './bot-interface.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { botById } from './ten-built-in-bots.js';
import { playComparison, winsOfBoth } from './comparison-screen.js';
import { priceRuler } from './price-ruler.js';
import { pointsByOrder } from './all-sixty-orders.js';
import { winningBid } from './why-an-order-was-won-or-lost.js';
import { cargo, html, icon, paint, plural, portrait, SIDE, sideName } from './page-parts.js';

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
    <div class="yard"><div data-part="truck-0"></div><div class="duel"><div class="order-line" data-part="order"></div><div class="board"><div class="bids" data-part="bids"></div><div data-part="ruler"></div><div data-part="verdict"></div></div></div><div data-part="truck-1"></div></div>
    <div class="waybill" data-part="strip"></div>
    <div class="contract" data-part="contract"></div>
    <div class="controls"><div data-part="controls"></div><a class="door" href="#/compare" data-part="door"></a></div>
  </section>`);
  const part = (name) => root.querySelector(`[data-part="${name}"]`);

  function draw() {
    const { duel, step: at } = app.state;
    const { log } = duel;
    const step = log.steps[at];
    const [text, winner] = verdict(log, at, sealed);
    paint(part('order'), html`${portrait(log.bots[0])}<h1><span>Round ${step.playing}, order ${step.order} of ${RULES.orders}</span> ${plural(step.size, 'unit')}, ceiling ${step.ceiling}</h1>${portrait(log.bots[1])}`);
    paint(part('bids'), [0, 1].map((side) => bidCard(log, step, side, sealed)));
    paint(part('ruler'), priceRuler(log, step, { sealed, small: true }));
    paint(part('verdict'), html`<p class="verdict ${SIDE[winner] ?? ''}" style="--long:${text.length}">${text}</p><p class="instead">${instead(log, step, at, sealed)}</p>`);
    [0, 1].forEach((side) => paint(part(`truck-${side}`), truck(app, log, step, side, sealed)));
    paint(part('strip'), pointsByOrder(log, at, at + (sealed ? 0 : 1)));
    paint(part('contract'), contract(log, step, sealed));
    paint(part('controls'), controls(timer !== null, at, log, SPEEDS[speed]));
  }

  /** Beside the duel the comparison is played, for what the newer version of a bot won. */
  const line = oneAtATime();
  async function compared() {
    paint(part('door'), 'Compare versions');
    await new Promise((painted) => setTimeout(painted, 30)); // the duel first
    try {
      const report = await playComparison(line, app, app.settings.compare);
      if (part('door') !== null) paint(part('door'), html`Compare ${winsOfBoth(report)}`);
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

/** How the order went, and which side that names; at the very end, who won the duel. */
function verdict(log, at, sealed) {
  const step = log.steps[at];
  if (sealed) return ['Both bids are sealed', null];
  if (at === log.steps.length - 1) return [result(log), log.winner];
  if (step.winner === null) return [validRange(step) === null ? 'No bid can be valid: nobody gets it' : 'No valid bid: nobody gets it', null];
  const name = sideName(log, step.winner);
  if (step.decidedBy === 'tie') return [`Equal bids go to seat ${RULES.tieGoesToSeat}: ${name} wins`, step.winner];
  const [won, lost] = [step.bids[step.winner], step.bids[1 - step.winner]];
  return [step.decidedBy === 'only-valid' ? `${name} wins with ${won}, the only valid bid` : `${name} wins: ${won} is lower than ${lost}`, step.winner];
}

/** Under the verdict, in one sentence: what the bot that did not get the order could have done. */
function instead(log, step, at, sealed) {
  if (sealed) return `The lowest valid bid will win, seat ${RULES.tieGoesToSeat} at equal bids`;
  if (at === log.steps.length - 1) return `All ${log.steps.length} orders are played: the higher score wins`;
  if (step.winner === null) return validRange(step) === null ? `Its cost of ${costOf(step.size)} reaches its ceiling of ${step.ceiling}` : 'Any valid bid would have won it';
  const { bid, blocked } = winningBid(step, 1 - step.winner);
  const name = sideName(log, 1 - step.winner);
  if (blocked) return blocked === 'no-capacity' ? `${name} has no room for ${plural(step.size, 'unit')}` : `${name} had no lower valid bid`;
  return `${name} would have won it with ${bid}`;
}

/** How the duel ended: the higher total wins, equal totals are a draw. */
const result = (log) => (log.winner === null ? `The duel is a draw, ${log.total.join(' to ')}` : `${sideName(log, log.winner)} wins the duel ${log.total[log.winner]} to ${log.total[1 - log.winner]}`);

/** A bot's truck from behind: its name and score on the door, its capacity in the hold, its seat on the plate. */
function truck(app, log, step, side, sealed) {
  const won = !sealed && step.winner === side;
  const left = step.capacityBefore[side];
  const after = sealed ? left : step.capacityAfter[side];
  const total = step.totalAfter[side] - (sealed && step.winner === side ? step.profit : 0);
  const seat = step.seats.indexOf(side) + 1;
  const choices = app.botChoices().map((bot) => html`<option value="${bot.id}"${bot.id === log.bots[side].id ? html` selected` : ''}>${bot.label}</option>`);
  return html`<section class="truck ${SIDE[side]}">
    <p class="driver"><label><span class="hidden">Bot ${SIDE[side].toUpperCase()}</span><select data-side="${side}">${choices}</select></label></p>
    <p class="score"><b>${total}</b><span>points${won && html`<br>${total - step.profit} + ${step.profit}`}</span></p>
    <p class="left">${won ? html`<b>${left} − <i>${step.size}</i> = ${after}</b>` : html`<b>${left}</b> of ${RULES.capacity}`} units left</p>
    <div class="hold">${cargo(left, after)}${after < RULES.capacity && html`<p class="tally">${RULES.capacity - after} of ${RULES.capacity} loaded</p>`}</div>
    <p class="seat">Seat ${seat}${seat === RULES.tieGoesToSeat && ' wins ties'}</p>
  </section>`;
}

/** One side's bid, sealed or open, beside the four things it has to meet, each with its numbers. */
function bidCard(log, step, side, sealed) {
  const bid = step.bids[side];
  return html`<section class="bid ${SIDE[side]}${!sealed && step.winner === side ? ' won' : ''}"><h2><span>${sideName(log, side)}</span> ${sealed ? 'has bid' : bid === null ? 'passes' : 'bids'}</h2>
    <p class="${bid === null && !sealed ? 'none' : 'big'}">${sealed ? envelope() : bid ?? '–'}</p>
    <ul>${terms(step, side, sealed).map(([met, words]) => html`<li class="${MET[met]}">${icon(MET[met])} ${words}</li>`)}</ul></section>`;
}

const MET = { true: 'tick', false: 'cross', null: 'open' };

/** The four things a bid must meet to win the order: [met, words]. Null is a question the bid has not come to. */
function terms(step, side, sealed) {
  const [cost, left, bid] = [costOf(step.size), step.capacityBefore[side], sealed ? null : step.bids[side]];
  const room = [sealed ? null : step.size <= left, `${step.size} ${step.size <= left ? '≤' : '>'} ${left} units left`];
  if (bid === null) return [[null, `above cost ${cost}`], [null, `up to ceiling ${step.ceiling}`], room, [null, sealed ? 'lowest bid' : 'no bid']];
  const above = step.checks[side] === 'not-whole' ? [false, 'not a whole number'] : [bid > cost, `${bid} ${bid > cost ? '>' : '≤'} cost ${cost}`];
  return [above, [bid <= step.ceiling, `${bid} ${bid <= step.ceiling ? '≤' : '>'} ceiling ${step.ceiling}`], room, lowest(step, side)];
}

/** The last of the four: how this bid stands against the other one. */
function lowest(step, side) {
  const won = step.winner === side;
  if (step.checks[side] !== 'valid') return [null, 'not a valid bid'];
  if (step.decidedBy === 'only-valid') return [true, 'only valid bid'];
  if (step.decidedBy === 'tie') return [won, `equal, seat ${step.seats.indexOf(side) + 1}`];
  return [won, won ? 'the lowest bid' : 'not the lowest'];
}

/** The bot interface: its type, with what each value can be, and under it the two calls of this order, which are all a bot sees. */
function contract(log, step, sealed) {
  const views = [0, 1].map((side) => Object.entries(viewFromLog(step, side)));
  const luck = log.bots.some(({ id }) => botById(id)?.bid.length > 1);
  const end = luck ? '}, random)' : '})';
  const call = (name, values, answer) => html`<th scope="row"><span>${name}</span></th><td>bid({</td>${values.map(([key, value], i) => html`<td><i>${key}:</i> ${value}${i < values.length - 1 && ','}</td>`)}<td>${end}${answer}</td>`;
  return html`<table><tr>${call('Bot interface', views[0].map(([key]) => [key, RANGES[key].join('–')]), html`: number | null${!luck && html` <small>null is a pass</small>`}`)}</tr>
    ${[0, 1].map((side) => html`<tr class="${SIDE[side]}">${call(sideName(log, side), views[side], sealed ? ' has answered' : html` returned <b>${step.bids[side] ?? 'null'}</b>`)}</tr>`)}</table>`;
}

const envelope = () => html`<svg class="envelope" viewBox="0 0 60 40" aria-hidden="true"><rect x="2" y="2" width="56" height="36" rx="3"/><path d="M3 4l27 20L57 4"/></svg>`;

function controls(playing, at, log, speed) {
  const end = at === log.steps.length - 1;
  const button = (action, name, off) => html`<button data-action="${action}" aria-label="${name}" title="${name}"${off ? html` disabled` : ''}>${icon(action)}</button>`;
  return html`${button('first', 'First order', at === 0)}${button('back', 'Step back', at === 0)}
    <button class="main" data-action="play">${icon(playing ? 'pause' : 'play')}${playing ? 'Pause' : 'Play'}</button>
    ${button('next', 'Step forward', end)}${button('last', 'Last order', end)}<button data-action="speed" title="Playing speed">Speed ${speed}×</button>
    <button data-action="write">Write a bot</button>
    <button class="apart" data-action="export">Export log JSON</button><button data-action="import">Import log JSON</button>`;
}
