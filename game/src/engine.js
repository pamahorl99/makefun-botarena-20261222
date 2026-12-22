// BotArena duel engine: sealed-bid delivery orders, deterministic from a seed.
// Rules: 30 orders (size 1-5, ceiling 8-28), each bot starts each playing with
// 24 capacity, cost is 3 points per capacity unit, a valid bid is an integer
// above cost and at or below the ceiling from a bot with enough capacity.
// Lowest valid bid wins and earns bid - cost. Equal bids: Seat A has priority
// (fixed, and shown in the app). No valid bid: the order goes to nobody.
// Every order sequence is played twice with the seats swapped; higher total
// score wins the duel, equal totals are a draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY = 'Seat A wins equal bids';

export function seedToInt(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(a) {
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rng = mulberry32(seedToInt('orders:' + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

function botRandom(seed, botId, playing, orderIndex) {
  const rng = mulberry32(seedToInt(`${seed}|${botId}|${playing}|${orderIndex}`));
  return rng();
}

export function validateBid(bid, order, capacity) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'bid is not an integer' };
  if (capacity < order.size) return { valid: false, reason: `only ${capacity} capacity left, order needs ${order.size}` };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: 'valid bid' };
}

function askBot(bot, state) {
  try {
    return bot.bid(state);
  } catch (err) {
    return null;
  }
}

export function playPlaying({ seed, orders, seatA, seatB, playing }) {
  const seats = [
    { seat: 'A', bot: seatA, capacity: START_CAPACITY, score: 0, ordersWon: 0 },
    { seat: 'B', bot: seatB, capacity: START_CAPACITY, score: 0, ordersWon: 0 },
  ];
  const events = [];
  for (const order of orders) {
    const bids = seats.map((s) => {
      const state = {
        seed, playing, seat: s.seat,
        orderIndex: order.index, ordersLeft: ORDERS_PER_DUEL - order.index,
        order: { size: order.size, ceiling: order.ceiling },
        cost: order.cost, capacity: s.capacity, score: s.score,
        random: botRandom(seed, s.bot.id, playing, order.index),
      };
      const bid = askBot(s.bot, state);
      const check = validateBid(bid, order, s.capacity);
      return { seat: s.seat, botId: s.bot.id, botName: s.bot.name, bid: bid ?? null, ...check };
    });
    const valid = bids.filter((b) => b.valid);
    let winner = null;
    let why;
    if (valid.length === 0) {
      why = 'No valid bid, so this order goes to nobody.';
    } else if (valid.length === 1) {
      winner = valid[0];
      const other = bids.find((b) => b !== winner);
      why = `${winner.botName} wins: the only valid bid (${other.botName} ${other.reason}).`;
    } else if (bids[0].bid === bids[1].bid) {
      winner = bids[0];
      why = `Equal bids at ${bids[0].bid}: ${TIE_PRIORITY}, so ${winner.botName} (Seat A) wins.`;
    } else {
      winner = bids[0].bid < bids[1].bid ? bids[0] : bids[1];
      const loser = bids.find((b) => b !== winner);
      why = `${winner.botName} wins with the lower bid ${winner.bid} against ${loser.bid}.`;
    }
    let profit = 0;
    if (winner) {
      const s = seats.find((x) => x.seat === winner.seat);
      profit = winner.bid - order.cost;
      s.capacity -= order.size;
      s.score += profit;
      s.ordersWon += 1;
    }
    events.push({
      playing, orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids, winnerSeat: winner ? winner.seat : null, winnerBotId: winner ? winner.botId : null,
      winnerName: winner ? winner.botName : null, winningBid: winner ? winner.bid : null,
      profit, why,
      capacityAfter: { A: seats[0].capacity, B: seats[1].capacity },
      scoreAfter: { A: seats[0].score, B: seats[1].score },
    });
  }
  return {
    playing,
    seatA: { botId: seatA.id, botName: seatA.name },
    seatB: { botId: seatB.id, botName: seatB.name },
    events,
    scoreA: seats[0].score, scoreB: seats[1].score,
    capacityLeftA: seats[0].capacity, capacityLeftB: seats[1].capacity,
    ordersWonA: seats[0].ordersWon, ordersWonB: seats[1].ordersWon,
  };
}

export function hashLog(logWithoutHash) {
  const text = JSON.stringify(logWithoutHash);
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const first = playPlaying({ seed, orders, seatA: botA, seatB: botB, playing: 1 });
  const second = playPlaying({ seed, orders, seatA: botB, seatB: botA, playing: 2 });
  const totalA = first.scoreA + second.scoreB;
  const totalB = first.scoreB + second.scoreA;
  const log = {
    format: 'botarena-duel-log/1',
    seed: String(seed),
    tiePriority: TIE_PRIORITY,
    bots: { A: { id: botA.id, name: botA.name }, B: { id: botB.id, name: botB.name } },
    orders,
    playings: [first, second],
    totals: { A: totalA, B: totalB },
    winnerBotId: totalA === totalB ? null : (totalA > totalB ? botA.id : botB.id),
    winnerName: totalA === totalB ? 'Draw' : (totalA > totalB ? botA.name : botB.name),
  };
  log.hash = hashLog(log);
  return log;
}

export function allEvents(log) {
  return log.playings.flatMap((p) => p.events);
}

export function runLeaderboard(bots, baseSeed) {
  const rows = new Map(bots.map((b) => [b.id, {
    botId: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0, ordersWon: 0,
  }]));
  const fixtures = [];
  let n = 0;
  for (const a of bots) {
    for (const b of bots) {
      if (a.id === b.id) continue;
      const seed = `${baseSeed}-${n++}`;
      const log = runDuel(a, b, seed);
      fixtures.push({ seed, a: a.name, b: b.name, totalA: log.totals.A, totalB: log.totals.B, winnerName: log.winnerName, hash: log.hash });
      const ra = rows.get(a.id); const rb = rows.get(b.id);
      ra.played++; rb.played++;
      ra.totalScore += log.totals.A; rb.totalScore += log.totals.B;
      ra.ordersWon += log.playings[0].ordersWonA + log.playings[1].ordersWonB;
      rb.ordersWon += log.playings[0].ordersWonB + log.playings[1].ordersWonA;
      if (log.totals.A === log.totals.B) {
        ra.draws++; rb.draws++; ra.leaguePoints += 1; rb.leaguePoints += 1;
      } else if (log.totals.A > log.totals.B) {
        ra.wins++; rb.losses++; ra.leaguePoints += 3;
      } else {
        rb.wins++; ra.losses++; rb.leaguePoints += 3;
      }
    }
  }
  const table = [...rows.values()].map((r) => ({ ...r, averageScore: r.played ? r.totalScore / r.played : 0 }));
  table.sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore || x.name.localeCompare(y.name));
  return { table, fixtures };
}

export function compareVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  let xWins = 0, yWins = 0, draws = 0, xScore = 0, yScore = 0;
  opponents.forEach((opp, oi) => {
    const seed = seeds[oi % seeds.length];
    const logX = runDuel(botX, opp, seed);
    const logY = runDuel(botY, opp, seed);
    xScore += logX.totals.A; yScore += logY.totals.A;
    const outcome = (log) => log.totals.A > log.totals.B ? 'win' : log.totals.A < log.totals.B ? 'loss' : 'draw';
    if (outcome(logX) === 'win') xWins++; else if (outcome(logX) === 'draw') draws++;
    if (outcome(logY) === 'win') yWins++;
    perOpponent.push({
      opponent: opp.name, seed,
      xTotal: logX.totals.A, xOpponentTotal: logX.totals.B, xOutcome: outcome(logX),
      yTotal: logY.totals.A, yOpponentTotal: logY.totals.B, yOutcome: outcome(logY),
      diff: logY.totals.A - logX.totals.A,
    });
    const ex = allEvents(logX); const ey = allEvents(logY);
    for (let i = 0; i < ex.length; i++) {
      const role = (e, id) => e.winnerBotId === id ? 'candidate' : e.winnerBotId ? 'opponent' : 'nobody';
      const rx = role(ex[i], botX.id); const ry = role(ey[i], botY.id);
      const bidX = ex[i].bids.find((b) => b.botId === botX.id)?.bid ?? null;
      const bidY = ey[i].bids.find((b) => b.botId === botY.id)?.bid ?? null;
      if (rx !== ry || bidX !== bidY) {
        changedOrders.push({
          opponent: opp.name, seed, playing: ex[i].playing, orderIndex: ex[i].orderIndex,
          size: ex[i].size, ceiling: ex[i].ceiling,
          xBid: bidX, yBid: bidY, xResult: rx, yResult: ry,
        });
      }
    }
  });
  return { perOpponent, changedOrders, xWins, yWins, draws, xScore, yScore, diff: yScore - xScore };
}
