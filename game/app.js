// Starts the page. The modules load in reading order: the rules, the engine, the bots, the log, then what is built on them.
import './sealed-bid-rules.js';
import './duel-engine.js';
import './bot-interface.js';
import './built-in-bots.js';
import './duel-log-hash.js';
import './duel-log-export-import.js';
import './why-lost.js';
import './round-robin-leaderboard.js';
import './version-comparison.js';
import { startApp } from './arena-app.js';

startApp(document.querySelector('main'), document.querySelector('header'));
