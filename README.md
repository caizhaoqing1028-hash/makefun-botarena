# BotArena

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/competitions/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/caizhaoqing1028-hash/makefun-botarena/rank.svg)](https://make.fun/competitions/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/caizhaoqing1028-hash/makefun-botarena/reward.svg)](https://make.fun/competitions/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bots bid for the same 30 delivery orders, twice, with sealed bids. You watch the duel, open it again from its seed,
see which single bid would have turned it, and find every order that a new version of your bot changed.
Built for the [BotArena bounty on make.fun](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

![Taktik v2 and Marge bid on order 15](screenshots/1-arena.jpg)

## Open it

Double-click `game/index.html`. There is no build step, there are no packages, and the page asks no other computer for anything.
Any static web server will do as well, for instance the one in this repository, with Node 22 or later:

```
node tools/serve.mjs
```

A link holds the seed, both bots and the order, so it opens the same moment of the same duel again:
`#/replay?seed=943&a=taktik-2&b=marge&step=41`.

| Screen | What it is for |
| --- | --- |
| Arena | All the rules in the top line, then one order at a time: both bids sealed, then open. The two bots hold one board. On it stand their bids, each beside the four things it has to meet, ticked or crossed with its numbers; a ruler that adds the order up (cost, bids, ceiling, profit); who wins and why; and the bid that would have won it for the other bot. Each truck shows its bot's score, the units it has left and the crates it has loaded, the new ones ringed. Below stand the points of all 60 orders in the colour of who won them; a row adds up to its score. Under them stands the bot interface: what each value can be, and what both bots were given on this order and returned. |
| Replay | A finished duel, run a second time from its seed: both hashes stand side by side. Any order as the log has it, between the one before and the one after, with buttons to try another bid. The line shows who led after every order, and dashed how the duel would have gone on with the bid that would have won this one. |
| Leaderboard | Ten bots, every one against every other on the same 100 seeds: 4,500 duels. Wins, draws, losses, points and average score, and in the same row the duels won against each of the others, which add up to the wins. Below it, what a new version of a bot changed on the same 60 duels: the wins of both versions, for each rival the order that gained the most, and the order that lost the most. Each opens its replay. |
| Compare | Two versions of a bot against the same rivals and seeds: their score on every seed, every order whose result changed, and whether the new version chose that or an earlier choice led to it. |
| Developer | Write a bot, run it, open any of its 60 orders, save versions, move duel logs in and out as JSON. |

Space plays and pauses, the arrow keys step, Home and End jump to the first and last order.

## The rules it plays by

All of them are in [`game/lowest-valid-bid-wins.js`](game/lowest-valid-bid-wins.js).

- 30 orders, each 1 to 5 units with a ceiling of 8 to 28 points. Each bot starts with 24 units of capacity.
- A bid is a whole number above the cost (3 points a unit), not above the ceiling, for an order that still fits. A bid equal to the cost is not valid.
- The lowest valid bid wins. Equal bids go to seat 1. With no valid bid the order goes to nobody.
- The winner spends the units and earns its bid minus the cost.
- The same 30 orders are then played again with the seats swapped, and both bots start again at 24. The higher total wins the duel, equal totals are a draw.

## Write a bot

A bot is one function. It is asked once per order and returns a whole number, or `null` to pass:

```js
export default function bid(view, random) {
  const { size, ceiling, capacity, ordersLeft } = view;
  const cost = size * 3;
  if (size > capacity) return null;
  return Math.round(cost + (ceiling - cost) * 0.5);
}
```

| In `view` | |
| --- | --- |
| `size` | units the order needs, 1 to 5 |
| `ceiling` | the most it pays, 8 to 28 |
| `capacity` | units this bot has left in this round |
| `ordersLeft` | orders still to come after this one |

Nothing a bot is given tells it the rival's bid. The same view must always give the same answer, or the duel could not be replayed:
for luck, call `random()`, which repeats with the seed.

**On the page:** open Developer, paste the function, press Run a duel. Save version keeps it in your browser, and it then appears in every bot menu.
Typed code runs in a worker without network, clock or `Math.random`, is stopped after three seconds, and its mistakes are reported with their line.

**In the code:** add an entry to `BUILT_IN_BOTS` in [`game/ten-built-in-bots.js`](game/ten-built-in-bots.js) with an `id`, `name`, `version`, a line `about` it, and `bid`. It joins the leaderboard and every menu.
Then run `node tools/join-for-double-click.mjs`: Chrome loads no modules from a double-clicked page, so that case uses one joined copy of them,
and a test fails when the copy is out of date.

## Duel logs

Export writes the seed, both bots, the rules and all 60 settled orders as JSON, with a hash: the first eight digits of the SHA-256 of the log's
text with sorted keys. The same seed and bots always give the same hash. Import checks four things and names what fails:
the hash, that every result follows from the bids, that the orders are the ones the seed gives, and that the bots, asked again, bid the same.
The label beside the hash counts the orders that follow the rules. [`game/check-every-order-by-the-rules.js`](game/check-every-order-by-the-rules.js)
works each of them out again from the log, without the code that played them; a log changed by hand shows which order breaks which rule.

## Tests and screenshots

```
node --test tests/*.test.mjs
node tools/take-screenshots.mjs
```

`rules.test.mjs` covers the rules, determinism, logs, replays, the league and the comparison. The other three drive the real page in
Chrome (set `CHROME` if it is not in the usual place): every number and crate on 180 orders is compared with the engine, typed bots
crash, loop and cheat, logs go out, come back and get tampered with. The second command takes the pictures in `screenshots/` from the
running page.

The trucks, the crates, the rule and the bots' faces are our own models: `blender -b -P art/render.py` builds them from code and renders `game/art/`.

`main.ts` copies `game/` and `screenshots/` to the output folder and writes `dossier.json` with make.fun's own library,
[`vendor/makefun-game.ts`](vendor/makefun-game.ts), which is unchanged. No other library is used.

## License

[MIT](LICENSE)
