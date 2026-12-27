// Holds the open duel, the address bar, the label at the top and the five screens together.
import { parseSeed, SEED_MAX } from './same-seed-same-orders.js';
import { exportDuelLogJson, importDuelLogJson } from './export-import-duel-log-json.js';
import { oneAtATime } from './typed-bots-run-in-a-sandbox.js';
import { BUILT_IN_BOTS, botById, botLabel } from './ten-built-in-bots.js';
import { savedBots } from './save-versions-of-your-own-bot.js';
import { openArena } from './arena-screen.js';
import { openReplay } from './replay-screen.js';
import { openLeaderboard } from './leaderboard-screen.js';
import { openComparison } from './comparison-screen.js';
import { openDeveloper } from './developer-screen.js';
import { brokenOrders } from './check-every-order-by-the-rules.js';
import { download, grouped, html, icon, paint } from './page-parts.js';
import { RULES } from './lowest-valid-bid-wins.js';

const SCREENS = { arena: ['Arena', openArena], replay: ['Replay', openReplay], leaderboard: ['Leaderboard', openLeaderboard], compare: ['Compare', openComparison], developer: ['Developer', openDeveloper] };
const FIRST_DUEL = { seed: 943, bots: ['taktik-2', 'marge'] };
const MOST_SEEDS = { league: 200, compare: 20 };

export function startApp(main, header) {
  let screen = null;
  let name = 'arena';
  let notice = '';
  const line = oneAtATime();

  const app = {
    state: { seed: FIRST_DUEL.seed, bots: FIRST_DUEL.bots, duel: null, step: 0 },
    settings: {
      league: { first: 1, count: 100, mine: false },
      compare: { versions: ['taktik-1', 'taktik-2'], rivals: ['sprint', 'marge', 'falke'], first: 1, count: 20, duel: null },
      draft: { source: null, name: 'My bot', rival: 'marge' },
    },
    botChoices: () => [...BUILT_IN_BOTS.map((bot) => ({ id: bot.id, label: botLabel(bot) })), ...savedBots().map((bot) => ({ id: bot.id, label: `${bot.name} v${bot.version}`, mine: true }))],
    leagueBots: () => app.botChoices().filter((bot) => !bot.mine || app.settings.league.mine),
    /** What a task needs to know about a bot: a built-in id, or a saved bot with its source. */
    botRef: (id) => (botById(id) ? id : savedBots().find((bot) => bot.id === id) ?? BUILT_IN_BOTS[0].id),
    goTo(step) {
      app.state.step = Math.min(Math.max(step, 0), app.state.duel.log.steps.length - 1);
      writeAddress();
    },
    setDuel(duel, bots) {
      Object.assign(app.state, { duel, bots, seed: duel.log.seed, step: 0 });
      app.relabel();
    },
    async openDuel(seed, bots, where = name, step = 0) {
      try {
        const duel = await line.run({ kind: 'duel', seed, bots: bots.map(app.botRef) });
        notice = '';
        app.setDuel(duel, bots);
        app.state.step = Math.min(step, duel.log.steps.length - 1);
      } catch (error) {
        notice = error.message;
      }
      return app.open(where);
    },
    chooseBot(side, id) {
      const bots = [...app.state.bots];
      bots[side] = id;
      return app.openDuel(app.state.seed, bots);
    },
    forgetBot(id) {
      const { compare } = app.settings;
      compare.versions = compare.versions.map((version, i) => (version === id ? ['taktik-1', 'taktik-2'][i] : version));
      compare.rivals = compare.rivals.map((rival, i) => (rival === id ? ['sprint', 'marge', 'falke'][i] : rival));
      if (app.state.bots.includes(id)) app.openDuel(app.state.seed, FIRST_DUEL.bots, name);
    },
    exportLog() {
      const { log, hash } = app.state.duel;
      download(`botarena-seed-${log.seed}-${hash}.json`, exportDuelLogJson(log));
    },
    importLog() {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
      input.onchange = async () => { if (input.files[0]) app.readLog(await input.files[0].text()); };
      input.click();
    },
    /** Open a log from its JSON text. A log that fails a check still opens, with the failed check named. */
    async readLog(text) {
      try {
        let played = null;
        const playAgain = async (seed, bots) => {
          if (!bots.every(({ id }) => app.botChoices().some((bot) => bot.id === id))) return null;
          played = await line.run({ kind: 'duel', seed, bots: bots.map(({ id }) => app.botRef(id)) });
          return played.log;
        };
        const { log, hash, checks } = await importDuelLogJson(text, playAgain);
        const sound = checks.every((check) => check.ok); // only then do the engine's own "what ifs" belong to this log
        notice = '';
        app.setDuel({ log, hash, again: played?.hash, checks, why: sound ? played.why : null, turningPoint: sound ? played.turningPoint : null }, log.bots.map((bot) => bot.id));
      } catch (error) {
        notice = error.message;
      }
      return app.open('replay');
    },
    open(next) {
      line.stop();
      screen?.stop();
      name = Object.hasOwn(SCREENS, next) ? next : 'arena';
      main.onsubmit = main.oninput = main.onchange = main.onclick = null;
      document.body.dataset.screen = name;
      document.title = `${SCREENS[name][0]}, BotArena`;
      app.relabel();
      screen = SCREENS[name][1](main, app);
      writeAddress();
      return screen.ready;
    },
    /** The yellow label says exactly what was played: one duel's seed and hash, or the seeds of a whole table. */
    relabel() {
      paint(header, html`<div class="top"><a class="brand" href="#/arena"><img src="art/carton.webp" alt="">BotArena <span>${name === 'arena' ? 'Live duel' : SCREENS[name][0]}</span></a>
        <nav>${Object.entries(SCREENS).map(([id, [label]]) => html`<a href="#/${id}"${id === name ? html` aria-current="page"` : ''}>${label}</a>`)}</nav></div>
        <form class="label">${name === 'leaderboard' ? tableLabel(app.settings.league, 'Duels', pairsOf(app.leagueBots().length) * app.settings.league.count, true) : name === 'compare' ? tableLabel(app.settings.compare, 'Duels for each version', 3 * app.settings.compare.count) : app.state.duel && duelLabel(app.state.duel, name === 'replay')}</form>
        ${notice && html`<p class="notice" role="alert">${notice}</p>`}`);
    },
  };

  /** The address holds the seed, the bots and the order, so a link opens the same moment of the same duel. */
  function writeAddress() {
    const { seed, bots, step } = app.state;
    const query = new URLSearchParams({ seed, a: bots[0], b: bots[1], step: step + 1 });
    history.replaceState(null, '', name === 'arena' || name === 'replay' ? `#/${name}?${query}` : `#/${name}`);
  }

  async function readAddress() {
    const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
    const wanted = new URLSearchParams(query);
    const known = (id, fallback) => (app.botChoices().some((bot) => bot.id === id) ? id : fallback);
    const seed = readSeed(wanted.get('seed') ?? app.state.seed) ?? app.state.seed;
    const bots = [known(wanted.get('a'), app.state.bots[0]), known(wanted.get('b'), app.state.bots[1])];
    const step = Math.max(0, (Number.parseInt(wanted.get('step'), 10) || app.state.step + 1) - 1);
    if (app.state.duel && !query) return app.open(path);
    return app.openDuel(seed, bots, path || 'arena', step);
  }

  function readSeed(text) {
    try {
      return parseSeed(text);
    } catch (error) {
      notice = error.message;
      return null;
    }
  }

  header.onsubmit = (event) => event.preventDefault();
  header.onchange = ({ target }) => {
    notice = '';
    if (target.name === 'seed') {
      const seed = readSeed(target.value);
      if (seed !== null) { app.openDuel(seed, app.state.bots); return; }
    } else {
      const settings = name === 'compare' ? app.settings.compare : app.settings.league;
      if (target.name === 'first') settings.first = readSeed(target.value) ?? settings.first;
      else settings.count = Math.min(MOST_SEEDS[name === 'compare' ? 'compare' : 'league'], Math.max(1, Number.parseInt(target.value, 10) || settings.count));
      settings.duel = null;
      screen.draw();
    }
    header.__painted = null;
    app.relabel();
  };
  header.onclick = (event) => {
    if (event.target.closest('[data-random]')) app.openDuel(Math.floor(Math.random() * (SEED_MAX + 1)), app.state.bots);
  };
  const follow = () => readAddress().then(() => { document.body.dataset.ready = 'yes'; });
  window.addEventListener('hashchange', follow);
  window.addEventListener('keydown', (event) => {
    if (event.target.closest?.('input, textarea, select') || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === ' ' && event.target.closest?.('button, a')) return;
    const act = screen?.keys[event.key];
    if (act) { event.preventDefault(); act(); }
  });
  follow();
}

const pairsOf = (count) => (count * (count - 1)) / 2;

/** How many orders of the log keep every rule, worked out by code that did not play them. */
const byTheRules = (log) => {
  const broken = brokenOrders(log);
  return html`<p class="field rules ${broken.length > 0 && 'broken'}" title="${broken.length === 0 ? 'Each order was worked out again from the rules and the log' : `Step ${broken[0].step + 1}: ${broken[0].rule}`}"><span>Orders follow the rules ${icon(broken.length === 0 ? 'tick' : 'cross')}</span><b>${log.steps.length - broken.length} of ${log.steps.length}</b></p>`;
};

/** A duel's label. The duel was played twice from its seed: the replay shows the hash of both runs, the other screens how many of its orders keep the rules, where a long seed leaves room for it. */
const duelLabel = ({ log, hash, again, checks }, twice) => {
  const seed = html`<label class="field"><span>Seed</span><input name="seed" inputmode="numeric" maxlength="6" value="${log.seed}" size="${Math.max(3, String(log.seed).length)}" title="Type a seed and press Enter"></label>`;
  if (twice && again) return html`${seed}<p class="field"><span>${checks ? 'Imported log' : 'Log hash'}</span><b>${hash}</b></p>
    <p class="field again${again !== hash && ' broken'}"><span>Re-run from the seed ${icon(again === hash ? 'tick' : 'cross')}</span><b>${again}</b></p>`;
  return html`${seed}<button type="button" class="dice" data-random title="Play a random seed" aria-label="Play a random seed"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4"/><circle cx="7.8" cy="7.8" r="2"/><circle cx="16.2" cy="16.2" r="2"/><circle cx="12" cy="12" r="2"/></svg></button>
  <p class="field${!checks && again === hash && ' same'}"><span>${checks ? 'Hash of the imported log' : html`Log hash${again === hash && html` ${icon('tick')} same when re-run`}`}</span><b>${hash}</b></p>
  ${log.seed < 1000 && byTheRules(log)}`;
};

const tableLabel = ({ first, count }, what, duels, withOrders) => html`<label class="field"><span>First seed</span><input name="first" inputmode="numeric" maxlength="6" value="${first}" size="${Math.max(2, String(first).length)}"></label>
  <label class="field"><span>Seeds</span><input name="count" inputmode="numeric" maxlength="3" value="${count}" size="${String(count).length}"></label><p class="field"><span>${what}</span><b>${grouped(duels)}</b></p>${withOrders && html`<p class="field"><span>Orders</span><b>${grouped(duels * RULES.orders * 2)}</b></p>`}`;
