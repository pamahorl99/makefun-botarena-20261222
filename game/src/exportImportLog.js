// JSON export and import of a full duel log, with hash verification.
import { hashLog } from './engine.js';

export function exportDuelLogJSON(log) {
  return JSON.stringify(log, null, 2);
}

export function downloadDuelLogJSON(log) {
  const blob = new Blob([exportDuelLogJSON(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `botarena-duel-seed-${log.seed}-${log.hash}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function importDuelLogJSON(text) {
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('That is not valid JSON.'); }
  if (!log || log.format !== 'botarena-duel-log/1') throw new Error('Missing format "botarena-duel-log/1".');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error('A duel log holds exactly 30 orders.');
  if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error('A duel log holds two playings (seats swapped).');
  for (const p of log.playings) {
    if (!Array.isArray(p.events) || p.events.length !== 30) throw new Error('Each playing holds 30 order events.');
  }
  if (typeof log.seed !== 'string' || typeof log.hash !== 'string') throw new Error('Log needs a seed and a hash.');
  const { hash, ...rest } = log;
  const recomputed = hashLog(rest);
  return { log, hashMatches: recomputed === hash, recomputedHash: recomputed };
}
