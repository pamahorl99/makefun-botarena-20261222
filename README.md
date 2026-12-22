# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/pamahorl99/makefun-botarena-20261222/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/pamahorl99/makefun-botarena-20261222/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entry for the make.fun bounty [Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/c/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

Two bot strategies bid on delivery orders in sealed-bid duels. Watch a duel
live, replay a loss order by order, run a round-robin leaderboard, and compare
two versions of your own bot on identical opponents and seeds. Everything is
deterministic: the same seed and the same two bots always produce exactly the
same duel log, identified by the short hash shown on the Arena and Replay
screens.

## Open the app

No build step, no network requests, no dependencies. Serve the `game/` folder
with any static HTTP server (ES modules do not load from a double-clicked
file), for example from this repository root:

```sh
node serve.ts
# then open http://localhost:8080
```

Or: `python3 -m http.server -d game 8080`. Works in desktop Chrome.

## The duel rules (exactly as implemented)

- A duel has exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and pays at most a **ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their own
  remaining capacity, and submit one hidden integer bid, or pass.
- A bid is valid only if it is **above the bot's cost (3 points per capacity
  unit)**, **not above the ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**; on equal bids **Seat A has priority** (fixed,
  and shown in the app). If no valid bid is made, the order goes to nobody.
- The winner spends the capacity and earns **its own bid minus its cost**.
- Every order sequence is **played twice with the seats swapped** (capacity
  resets to 24 for the second playing). The higher total score wins the duel;
  equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward and back through all 60 orders (30 × 2 legs) with both bids, the
   winner, capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through every
   order (slider, buttons, or click a log row); each order explains why it was
   won or lost. Seed and duel-log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each ordered pair plays
   a full duel with seats swapped inside), with wins, draws, losses, league
   points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run bot version X and version Y against the same
   three opponents on the same seeds; see the score difference and the list of
   orders where the bid or the result changed.
5. **Developer page** — the bot interface, an add-a-bot form, and JSON export /
   import of a full duel log with hash verification (imported logs open in
   Replay).

## Built-in bots (deterministic)

- **Sprint** — bids just above cost to win volume.
- **Marge** — bids for margin, about 80% of the ceiling.
- **Taktik v1 / Taktik v2** — adapt to remaining capacity and orders left;
  v2 protects capacity early and spends it late (the default comparison pair).
- **Zufall-fix** — seeded pseudo-random bids; same seed, same bids.
- **Prudence** — only takes orders with at least 4 points of headroom.

## The bot interface

A bot is a JavaScript object whose `bid(state)` returns an integer bid or
`null` to pass:

```js
export const myBot = {
  id: 'my-bot',
  name: 'MyBot',
  bid(state) {
    // state = { seed, playing, seat, orderIndex, ordersLeft,
    //           order: { size, ceiling }, cost, capacity, score, random }
    // random is deterministic in [0, 1) for this seed + bot + order.
    if (state.capacity < state.order.size) return null;
    return Math.min(state.order.ceiling, state.cost + 2);
  },
};
```

A bid only counts when it is an integer above `cost`, at or below
`order.ceiling`, and `capacity` covers `order.size`; anything else is treated
as a pass with the reason shown in the log.

## Add a bot

- In code: add your bot to `game/src/bots.js` and to the `BUILTIN_BOTS` list —
  it then appears in the Arena, Replay, Leaderboard and version comparison
  automatically.
- In the app: use the Developer page's add-a-bot form (name, margin, reserve
  capacity) — no code execution, works immediately.

## Duel-log JSON

Export from the Developer page (copy or download). A log contains the format
tag, seed, tie priority, both bots, all 30 orders, both playings with every
bid/validation/winner/reason, totals, winner and the log hash. Import verifies
the structure and recomputes the hash, so a tampered log is detected.

## Layout

- `game/index.html` — the app shell and styles (no external fonts/scripts).
- `game/src/engine.js` — deterministic duel engine, leaderboard, comparison.
- `game/src/bots.js` — bot interface and built-in bots.
- `game/src/exportImportLog.js` — duel-log JSON export/import + hash check.
- `game/src/app.js` — the five screens, all driven by the real engine.
- `main.ts` — Node 22 entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via the vendored make.fun library in
  `vendor/makefun-game.ts` (make.fun's own library, unchanged).
- `serve.ts` — tiny static server for local use. `shots.json` — screenshot
  states. `screenshots/` — real captures of the running app.

## License

MIT — see [LICENSE](LICENSE). No third-party libraries are used; the only
vendored file is make.fun's `vendor/makefun-game.ts` from the competition kit.
