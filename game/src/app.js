// BotArena screens, all driven by the real engine in engine.js:
// Arena (live duel), Replay (step a finished duel), Leaderboard
// (round-robin), Version comparison, Developer (bot interface, log JSON).
import { runDuel, runLeaderboard, compareVersions, allEvents, START_CAPACITY } from './engine.js';
import { BUILTIN_BOTS, makeCustomBot } from './bots.js';
import { exportDuelLogJSON, downloadDuelLogJSON, importDuelLogJSON } from './exportImportLog.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let bots = [...BUILTIN_BOTS];
const botById = (id) => bots.find((b) => b.id === id) || bots[0];

function fillSelects() {
  const opts = bots.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('');
  for (const id of ['arenaA', 'arenaB', 'replayA', 'replayB', 'cmpX', 'cmpY', 'cmpO1', 'cmpO2', 'cmpO3']) {
    const keep = $(id).value; $(id).innerHTML = opts; if (keep) $(id).value = keep;
  }
  $('botList').innerHTML = bots.map((b) => `<p><b>${esc(b.name)}</b> — ${esc(b.blurb)}</p>`).join('');
}

// ---- shared duel rendering -------------------------------------------------
function duelCards(log, step) {
  const events = allEvents(log);
  const ev = events[Math.min(step, events.length - 1)];
  const done = step >= events.length;
  // Running totals per bot up to and including the current event.
  const totals = { [log.bots.A.id]: 0, [log.bots.B.id]: 0 };
  const caps = {};
  for (let i = 0; i <= Math.min(step, events.length - 1); i++) {
    const e = events[i];
    if (e.winnerBotId) totals[e.winnerBotId] += e.profit;
  }
  const playing = log.playings[ev.playing - 1];
  caps[playing.seatA.botId] = ev.capacityAfter.A;
  caps[playing.seatB.botId] = ev.capacityAfter.B;
  const card = (seat) => {
    const info = seat === 'A' ? playing.seatA : playing.seatB;
    const bid = ev.bids.find((b) => b.seat === seat);
    const won = ev.winnerSeat === seat;
    return `<div class="card ${won ? 'win' : ''}"><div class="seat">Seat ${seat}${seat === 'A' ? ' · tie priority' : ''}</div>
      <h3>${esc(info.botName)}</h3><div class="score">${totals[info.botId]}</div>
      <div>points so far (both legs)</div>
      <div class="capbar"><div class="capfill" style="width:${(caps[info.botId] / START_CAPACITY) * 100}%"></div></div>
      <div>Capacity left this leg: <b>${caps[info.botId]} / ${START_CAPACITY}</b></div>
      <div class="bid">${bid.bid === null ? 'PASS' : 'Bid ' + bid.bid}</div>
      <div>${bid.valid ? (won ? '🏆 wins +' + ev.profit : 'valid, but beaten') : esc(bid.reason)}</div></div>`;
  };
  return `${card('A')}
    <div class="card order"><div class="seat">Playing ${ev.playing} of 2 · seats ${ev.playing === 1 ? 'as chosen' : 'swapped'}</div>
      <div class="big">Order ${ev.orderIndex} / 30</div>
      <p>Needs <b>${ev.size} capacity</b> · ceiling <b>${ev.ceiling} pts</b> · cost <b>${ev.cost} pts</b> (3/unit)</p>
      <p class="pill">Step ${Math.min(step + 1, 60)} of 60 orders</p>
      <div class="why">${esc(ev.why)}${done ? `<br><b>Final: ${esc(log.bots.A.name)} ${log.totals.A} — ${log.totals.B} ${esc(log.bots.B.name)} · ${log.winnerName === 'Draw' ? 'Draw' : esc(log.winnerName) + ' wins the duel'}</b>` : ''}</div></div>
    ${card('B')}`;
}

function logTable(log, step, clickable) {
  const rows = allEvents(log).map((e, i) => {
    if (!clickable && i > step) return '';
    const b = (seat) => { const x = e.bids.find((v) => v.seat === seat); return x.bid === null ? 'pass' : x.bid; };
    return `<tr class="${i === step ? 'cur' : ''}" ${clickable ? `data-step="${i}" style="cursor:pointer"` : ''}>
      <td>${e.playing}.${e.orderIndex}</td><td class="num">${e.size}</td><td class="num">${e.ceiling}</td><td class="num">${e.cost}</td>
      <td class="num">${b('A')}</td><td class="num">${b('B')}</td>
      <td>${e.winnerName ? esc(e.winnerName) + ' +' + e.profit : 'nobody'}</td><td>${esc(e.why)}</td></tr>`;
  }).join('');
  return `<table><tr><th>Leg.order</th><th class="num">Size</th><th class="num">Ceiling</th><th class="num">Cost</th>
    <th class="num">Seat A bid</th><th class="num">Seat B bid</th><th>Winner</th><th>Why</th></tr>${rows}</table>`;
}

// ---- Arena -----------------------------------------------------------------
let arenaLog = null, arenaStep = 0, arenaTimer = null;
function renderArena() {
  $('arenaSeedBig').innerHTML = 'Seed <b>' + esc(arenaLog.seed) + '</b>';
  $('arenaHash').textContent = '#' + arenaLog.hash;
  $('arenaProg').style.width = ((arenaStep + 1) / 60 * 100) + '%';
  $('arenaStatus').textContent = arenaStep >= 59
    ? `Final: ${arenaLog.bots.A.name} ${arenaLog.totals.A} — ${arenaLog.totals.B} ${arenaLog.bots.B.name} · ${arenaLog.winnerName === 'Draw' ? 'Draw' : arenaLog.winnerName + ' wins'}`
    : `Live: order ${arenaStep + 1} of 60 · same seed + bots = same log, every time`;
  $('arenaDuel').innerHTML = duelCards(arenaLog, arenaStep);
  const events = allEvents(arenaLog);
  const from = Math.max(0, arenaStep - 7);
  const slice = { ...arenaLog, playings: arenaLog.playings };
  $('arenaLog').innerHTML = logTable(slice, arenaStep, false).replace(/<tr[^>]*>/g, (m, off) => m);
  // Trim to the most recent rows for a readable live view.
  const rows = $('arenaLog').querySelectorAll('tr');
  rows.forEach((r, i) => { if (i > 0 && i - 1 < from) r.style.display = 'none'; });
  void events;
}
function newArena(step = 0) {
  arenaLog = runDuel(botById($('arenaA').value), botById($('arenaB').value), $('arenaSeed').value || '42');
  arenaStep = step; stopArena(); renderArena();
}
function stopArena() { if (arenaTimer) clearInterval(arenaTimer); arenaTimer = null; $('arenaPlay').textContent = '▶ Play'; }
$('arenaNew').onclick = () => newArena(0);
$('arenaFwd').onclick = () => { arenaStep = Math.min(59, arenaStep + 1); renderArena(); };
$('arenaBack').onclick = () => { arenaStep = Math.max(0, arenaStep - 1); renderArena(); };
$('arenaPlay').onclick = () => {
  if (arenaTimer) { stopArena(); return; }
  if (arenaStep >= 59) arenaStep = 0;
  $('arenaPlay').textContent = '⏸ Pause';
  arenaTimer = setInterval(() => {
    arenaStep = Math.min(59, arenaStep + 1); renderArena();
    if (arenaStep >= 59) stopArena();
  }, Number($('arenaSpeed').value));
};

// ---- Replay ----------------------------------------------------------------
let replayLog = null, replayStep = 0;
function renderReplay() {
  $('replaySeedBig').innerHTML = 'Seed <b>' + esc(replayLog.seed) + '</b>';
  $('replayHash').textContent = '#' + replayLog.hash;
  $('replaySlider').value = replayStep;
  $('replayStatus').textContent = `Final ${replayLog.bots.A.name} ${replayLog.totals.A} — ${replayLog.totals.B} ${replayLog.bots.B.name} · ${replayLog.winnerName === 'Draw' ? 'Draw' : replayLog.winnerName + ' won'} · deterministic: re-enter this seed, get this hash`;
  $('replayDuel').innerHTML = duelCards(replayLog, replayStep);
  $('replayLog').innerHTML = logTable(replayLog, replayStep, true);
  $('replayLog').querySelectorAll('tr[data-step]').forEach((r) => {
    r.onclick = () => { replayStep = Number(r.dataset.step); renderReplay(); };
  });
}
function loadReplay(step = 0) {
  replayLog = runDuel(botById($('replayA').value), botById($('replayB').value), $('replaySeed').value || '42');
  replayStep = step; renderReplay();
}
$('replayLoad').onclick = () => loadReplay(0);
$('replayNext').onclick = () => { replayStep = Math.min(59, replayStep + 1); renderReplay(); };
$('replayPrev').onclick = () => { replayStep = Math.max(0, replayStep - 1); renderReplay(); };
$('replaySlider').oninput = (e) => { replayStep = Number(e.target.value); renderReplay(); };

// ---- Leaderboard -----------------------------------------------------------
function runBoard() {
  const { table, fixtures } = runLeaderboard(bots, $('boardSeed').value || '1000');
  $('boardTable').innerHTML = `<table><tr><th>#</th><th>Bot</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>
    <th class="num">League pts</th><th class="num">Avg score</th><th class="num">Orders won</th></tr>` +
    table.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.name)}</b></td><td class="num">${r.played}</td><td class="num">${r.wins}</td>
      <td class="num">${r.draws}</td><td class="num">${r.losses}</td><td class="num"><b>${r.leaguePoints}</b></td>
      <td class="num">${r.averageScore.toFixed(1)}</td><td class="num">${r.ordersWon}</td></tr>`).join('') + '</table>';
  $('boardNote').textContent = `${fixtures.length} duels (${bots.length} bots, every ordered pair, both seat orders inside each duel). Same base seed = same league, every time.`;
  $('boardFixtures').innerHTML = '<h2>Fixtures</h2><table><tr><th>Seed</th><th>Duel</th><th class="num">Score</th><th>Winner</th><th>Log hash</th></tr>' +
    fixtures.slice(0, 12).map((f) => `<tr><td>${esc(f.seed)}</td><td>${esc(f.a)} vs ${esc(f.b)}</td><td class="num">${f.totalA} — ${f.totalB}</td><td>${esc(f.winnerName)}</td><td>#${f.hash}</td></tr>`).join('') + '</table>';
}
$('boardRun').onclick = runBoard;

// ---- Version comparison ----------------------------------------------------
function runCompare() {
  const x = botById($('cmpX').value), y = botById($('cmpY').value);
  const opps = [botById($('cmpO1').value), botById($('cmpO2').value), botById($('cmpO3').value)];
  const seeds = $('cmpSeeds').value.split(',').map((s) => s.trim()).filter(Boolean);
  const r = compareVersions(x, y, opps, seeds.length ? seeds : ['7', '8', '9']);
  $('cmpSummary').innerHTML = `<div class="banner"><div><span class="lbl">${esc(x.name)} total</span><span class="seed">${r.xScore}</span></div>
    <div><span class="lbl">${esc(y.name)} total</span><span class="seed"><b>${r.yScore}</b></span></div>
    <div><span class="lbl">Difference (Y − X)</span><span class="hash">${r.diff >= 0 ? '+' : ''}${r.diff}</span></div>
    <div class="pill">Identical opponents and seeds — only the bot version changed</div></div>`;
  $('cmpTable').innerHTML = `<table><tr><th>Opponent</th><th>Seed</th><th class="num">${esc(x.name)}</th><th>Result</th>
    <th class="num">${esc(y.name)}</th><th>Result</th><th class="num">Diff</th></tr>` +
    r.perOpponent.map((p) => `<tr><td>${esc(p.opponent)}</td><td>${esc(p.seed)}</td><td class="num">${p.xTotal} — ${p.xOpponentTotal}</td><td>${p.xOutcome}</td>
      <td class="num">${p.yTotal} — ${p.yOpponentTotal}</td><td>${p.yOutcome}</td><td class="num"><b>${p.diff >= 0 ? '+' : ''}${p.diff}</b></td></tr>`).join('') + '</table>';
  $('cmpChanged').innerHTML = r.changedOrders.length
    ? `<table><tr><th>Opponent</th><th>Leg.order</th><th class="num">Size</th><th class="num">Ceiling</th>
       <th class="num">${esc(x.name)} bid</th><th class="num">${esc(y.name)} bid</th><th>Order went to (X → Y)</th></tr>` +
      r.changedOrders.slice(0, 16).map((c) => `<tr><td>${esc(c.opponent)}</td><td>${c.playing}.${c.orderIndex}</td><td class="num">${c.size}</td>
        <td class="num">${c.ceiling}</td><td class="num">${c.xBid ?? 'pass'}</td><td class="num">${c.yBid ?? 'pass'}</td>
        <td>${c.xResult} → <b>${c.yResult}</b></td></tr>`).join('') + '</table>' +
      `<p class="note">${r.changedOrders.length} orders changed bid or winner between the two versions.</p>`
    : '<p class="note">No order changed between these versions on these seeds.</p>';
}
$('cmpRun').onclick = runCompare;

// ---- Developer -------------------------------------------------------------
$('customAdd').onclick = () => {
  const bot = makeCustomBot({ name: $('customName').value, marginPercent: $('customMargin').value, reserveCapacity: $('customReserve').value });
  bots = bots.filter((b) => b.id !== bot.id); bots.push(bot); fillSelects();
  $('customStatus').textContent = `${bot.name} added — pick it in Arena, Replay, Leaderboard or comparison. ${bot.blurb}`;
};
$('exportBtn').onclick = () => { $('logText').value = exportDuelLogJSON(arenaLog); $('importStatus').textContent = `Exported seed ${arenaLog.seed}, hash #${arenaLog.hash}`; };
$('downloadBtn').onclick = () => downloadDuelLogJSON(arenaLog);
function doImport(text) {
  try {
    const { log, hashMatches, recomputedHash } = importDuelLogJSON(text);
    replayLog = log; replayStep = 0; renderReplay();
    $('importStatus').textContent = hashMatches
      ? `Imported seed ${log.seed}: hash verified #${log.hash} — open the Replay tab`
      : `Hash mismatch: log says #${log.hash}, recomputed #${recomputedHash}`;
  } catch (err) { $('importStatus').textContent = 'Import failed: ' + err.message; }
}
$('importBtn').onclick = () => doImport($('logText').value);
$('importFile').onchange = async (e) => { const f = e.target.files[0]; if (f) doImport(await f.text()); };

// ---- Tabs + init + screenshot states ---------------------------------------
function showTab(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('main section').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + name));
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });

fillSelects();
$('arenaA').value = 'taktik-v2'; $('arenaB').value = 'sprint';
$('replayA').value = 'taktik-v2'; $('replayB').value = 'sprint';
$('cmpX').value = 'taktik-v1'; $('cmpY').value = 'taktik-v2';
$('cmpO1').value = 'sprint'; $('cmpO2').value = 'marge'; $('cmpO3').value = 'zufall-fix';
const q = new URLSearchParams(location.search);
const seed = q.get('seed') || '42';
$('arenaSeed').value = seed; $('replaySeed').value = seed;
newArena(0); loadReplay(0); runBoard(); runCompare();
const shot = q.get('shot');
if (shot === 'arena') { showTab('arena'); arenaStep = 37; renderArena(); }
if (shot === 'replay') { showTab('replay'); replayStep = 41; renderReplay(); }
if (shot === 'board') showTab('board');
if (shot === 'compare') showTab('compare');
if (shot === 'dev') showTab('dev');
