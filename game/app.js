// Starts the page. The modules load in reading order: the rules, the engine, the bots, the log, then what is built on them.
import './lowest-valid-bid-wins.js';
import './thirty-orders-played-twice.js';
import './bot-interface.js';
import './ten-built-in-bots.js';
import './same-duel-same-log-hash.js';
import './export-import-duel-log-json.js';
import './why-an-order-was-won-or-lost.js';
import './round-robin-leaderboard.js';
import './two-versions-on-the-same-seeds.js';
import './save-versions-of-your-own-bot.js';
import './typed-bots-run-in-a-sandbox.js';
import { startApp } from './arena-app.js';

startApp(document.querySelector('main'), document.querySelector('header'));
