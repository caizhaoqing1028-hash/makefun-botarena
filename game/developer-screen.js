// Write a bot, run it against a house bot, read what went wrong, save it as a version, move logs in and out.
import { RULES } from './lowest-valid-bid-wins.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { STARTER_SOURCE, removeVersion, savedBots, saveVersion } from './save-versions-of-your-own-bot.js';
import { BUILT_IN_BOTS, botLabel } from './ten-built-in-bots.js';
import { pointsByOrder } from './all-sixty-orders.js';
import { html, paint, plural, portrait } from './page-parts.js';

const FIELDS = [
  ['size', `units the order needs, ${RULES.size.join(' to ')}`],
  ['ceiling', `the most it pays, ${RULES.ceiling.join(' to ')}`],
  ['capacity', `units you have left, ${RULES.capacity} at first`],
  ['ordersLeft', 'orders still to come after this one'],
];

export function openDeveloper(root, app) {
  const { draft } = app.settings;
  const line = oneAtATime();
  draft.source ??= savedBots().at(-1)?.source ?? STARTER_SOURCE;
  root.innerHTML = String(html`<section class="developer"><div class="editor">
      <h1>${portrait({ id: 'mine' })}Write a bot</h1>
      <p>One function. It gets the order, returns a bid, and never sees the rival's.</p>
      <div class="code"><ol aria-hidden="true" data-part="lines"></ol><textarea spellcheck="false" autocapitalize="off" aria-label="Bot source code" data-part="source"></textarea></div>
      <form class="settings"><label>Name <input name="name" maxlength="16" value="${draft.name}"></label><label>Rival <select name="rival">${BUILT_IN_BOTS.map((bot) => html`<option value="${bot.id}"${bot.id === draft.rival ? html` selected` : ''}>${botLabel(bot)}</option>`)}</select></label>
        <button class="main" name="do" value="run">Run a duel</button><button name="do" value="save">Save version</button></form>
    </div><div class="manual">
      <h2>What bid(view, random) gets</h2><dl>${FIELDS.map(([name, meaning]) => html`<dt>${name}</dt><dd>${meaning}</dd>`)}</dl>
      <p>Return a whole number above size × ${RULES.costPerUnit} and up to the ceiling, or null to pass. The same view must always give the same answer, so for luck call random(): it repeats with the seed.</p>
      <div data-part="versions"></div>
      <h2>Duel logs</h2><p>The seed, both bots, all 60 orders and their hash. An import is checked against the rules.</p>
      <p class="transport"><button data-action="export">Export this duel as JSON</button><button data-action="import">Import a JSON log</button></p>
    </div>
    <div class="result" aria-live="polite" data-part="result"><p>Run a duel, and its 60 orders appear here. Each one opens in the replay.</p></div></section>`);
  const part = (name) => root.querySelector(`[data-part="${name}"]`);
  const editor = part('source');
  editor.value = draft.source;

  function number(badLine = null) {
    paint(part('lines'), editor.value.split('\n').map((_, i) => html`<li${i + 1 === badLine ? html` class="bad"` : ''}></li>`));
  }

  function listVersions() {
    const mine = savedBots();
    const [older, newer] = lastTwoVersions(mine);
    paint(part('versions'), html`<div class="with-button"><h2>Your versions</h2>${newer && html`<button data-action="compare">Compare v${older.version} with v${newer.version}</button>`}</div>
      ${mine.length === 0 ? html`<p>None yet. Save two versions and compare them on the same orders.</p>` : html`<ul class="versions">${mine.map((bot) => html`<li><b>${bot.name} v${bot.version}</b><button data-action="load" data-id="${bot.id}">Edit</button><button data-action="remove" data-id="${bot.id}">Delete</button></li>`)}</ul>`}`);
  }

  async function run() {
    paint(part('result'), html`<p>Running…</p>`);
    number();
    const bot = { id: 'draft', name: draft.name, version: 0, source: draft.source };
    try {
      const duel = await line.run({ kind: 'duel', seed: app.state.seed, bots: [bot, draft.rival] });
      app.setDuel(duel, ['draft', draft.rival]);
      const { log, hash } = duel;
      const mine = log.steps.filter((step) => step.winner === 0).length;
      const invalid = log.steps.filter((step) => !['valid', 'pass'].includes(step.checks[0]));
      paint(part('result'), html`<p class="outcome"><b>${log.winner === null ? 'Draw' : log.winner === 0 ? `${draft.name} wins` : `${draft.name} loses`} ${log.total.join(' to ')}</b> Seed ${log.seed}, log ${hash}. It won ${plural(mine, 'order')} of 60. <button data-action="watch">Replay this duel</button></p>
        ${invalid.length > 0 && html`<p class="problem">${plural(invalid.length, 'bid')} did not count. The first: ${invalid[0].bids[0]} at order ${invalid[0].order}, playing ${invalid[0].playing} (${explainCheck(invalid[0])}).</p>`}
        <div class="waybill">${pointsByOrder(log, -1, log.steps.length)}</div>`);
    } catch (error) {
      number(error.line);
      paint(part('result'), html`<p class="problem">${error.line ? `Line ${error.line}: ` : ''}${error.message}</p>`);
    }
  }

  const actions = {
    export: () => app.exportLog(),
    import: () => app.importLog(),
    watch: () => app.open('replay'),
    load: ({ dataset }) => { const bot = savedBots().find((saved) => saved.id === dataset.id); draft.source = bot.source; draft.name = bot.name; editor.value = bot.source; root.querySelector('[name="name"]').value = bot.name; number(); },
    remove: ({ dataset }) => { removeVersion(dataset.id); app.forgetBot(dataset.id); listVersions(); },
    compare: () => { app.settings.compare.versions = lastTwoVersions(savedBots()).map((bot) => bot.id); app.settings.compare.duel = null; app.open('compare'); },
  };
  root.onclick = (event) => {
    const target = event.target.closest('[data-action], [data-step]');
    if (target?.dataset.step) { app.goTo(Number(target.dataset.step)); app.open('replay'); }
    else if (target) actions[target.dataset.action]?.(target);
  };
  root.onchange = null;
  root.oninput = (event) => {
    if (event.target === editor) { draft.source = editor.value; number(); }
    if (event.target.name === 'name') draft.name = event.target.value.trim() || 'My bot';
    if (event.target.name === 'rival') draft.rival = event.target.value;
  };
  root.onsubmit = (event) => {
    event.preventDefault();
    if (event.submitter?.value !== 'save') { run(); return; }
    try {
      const bot = saveVersion(draft.name, draft.source);
      paint(part('result'), html`<p class="outcome"><b>Saved ${bot.name} v${bot.version}</b> It is now in every bot menu.</p>`);
    } catch (error) {
      paint(part('result'), html`<p class="problem">${error.message}</p>`);
    }
    listVersions();
  };
  editor.onkeydown = (event) => {
    if (event.key !== 'Tab' || event.shiftKey) return;
    event.preventDefault();
    editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
    draft.source = editor.value;
  };
  const lines = part('lines');
  editor.onscroll = () => { lines.style.transform = `translateY(${-editor.scrollTop}px)`; };
  number();
  listVersions();
  return { draw() {}, stop: line.stop, keys: {}, run };
}

/** The two newest versions of the bot saved last. */
const lastTwoVersions = (saved) => saved.filter((bot) => bot.name === saved.at(-1).name).slice(-2);

function explainCheck({ checks, size, ceiling, capacityBefore }) {
  return { 'not-whole': 'not a whole number', 'not-above-cost': `not above the cost of ${size * RULES.costPerUnit}`, 'over-ceiling': `over the ceiling of ${ceiling}`, 'no-capacity': `the order needs ${size} units and ${capacityBefore[0]} were left` }[checks[0]];
}
