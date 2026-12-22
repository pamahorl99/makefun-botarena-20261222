// Bot interface and the built-in reference bots (all deterministic).
// A bot is an object { id, name, blurb, bid(state) } where bid returns an
// integer bid or null to pass. state = { seed, playing, seat, orderIndex,
// ordersLeft, order: { size, ceiling }, cost, capacity, score, random }.
// random is a deterministic value in [0,1) for this seed/bot/order, so even
// the "random" bot replays exactly. A bid only counts when it is an integer
// above cost, at or below the ceiling, and capacity covers the order size.

export const BOT_INTERFACE = 'bid(state) -> integer bid | null (pass)';

function clampBid(state, target) {
  if (state.capacity < state.order.size) return null;
  const bid = Math.min(state.order.ceiling, Math.round(target));
  return bid > state.cost ? bid : null;
}

export const sprintBot = {
  id: 'sprint', name: 'Sprint', blurb: 'Bids just above cost to win volume.',
  bid(state) { return clampBid(state, state.cost + 1 + (state.order.size >= 4 ? 1 : 0)); },
};

export const margeBot = {
  id: 'marge', name: 'Marge', blurb: 'Bids for margin: about 80% of the ceiling.',
  bid(state) { return clampBid(state, Math.max(state.cost + 2, state.order.ceiling * 0.8)); },
};

export const taktikV1Bot = {
  id: 'taktik-v1', name: 'Taktik v1', blurb: 'Adapts to capacity and orders left (first version).',
  bid(state) {
    const scarcity = state.capacity / Math.max(1, state.ordersLeft + 1);
    const markup = scarcity < 0.7 ? 4 : scarcity < 1.2 ? 2.5 : 1.5;
    return clampBid(state, state.cost + markup * state.order.size * 0.6);
  },
};

export const taktikV2Bot = {
  id: 'taktik-v2', name: 'Taktik v2', blurb: 'Taktik tuned: protects capacity early, spends it late.',
  bid(state) {
    const late = state.ordersLeft < 8;
    const perUnit = late ? 3.6 : state.capacity > 14 ? 4.6 : 5.4;
    const target = Math.min(state.order.ceiling - 1, state.order.size * perUnit);
    if (!late && state.order.ceiling - state.cost < 3) return null;
    return clampBid(state, Math.max(state.cost + 1, target));
  },
};

export const zufallFixBot = {
  id: 'zufall-fix', name: 'Zufall-fix', blurb: 'Seeded pseudo-random bids; same seed, same bids.',
  bid(state) {
    if (state.random < 0.12) return null;
    const span = state.order.ceiling - state.cost;
    if (span < 1) return null;
    return clampBid(state, state.cost + 1 + Math.floor(state.random * span));
  },
};

export const prudenceBot = {
  id: 'prudence', name: 'Prudence', blurb: 'Only takes orders with at least 4 points of headroom.',
  bid(state) {
    if (state.order.ceiling - state.cost < 4) return null;
    return clampBid(state, state.cost + Math.ceil((state.order.ceiling - state.cost) * 0.45));
  },
};

export const BUILTIN_BOTS = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, prudenceBot];

// Add-your-own bot without code execution: a named strategy from two knobs.
export function makeCustomBot({ name, marginPercent, reserveCapacity }) {
  const clean = String(name || 'Custom').trim().slice(0, 24) || 'Custom';
  const margin = Math.min(95, Math.max(1, Number(marginPercent) || 40)) / 100;
  const reserve = Math.min(20, Math.max(0, Number(reserveCapacity) || 0));
  return {
    id: 'custom-' + clean.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: clean,
    blurb: `Custom: bids cost + ${Math.round(margin * 100)}% of headroom, keeps ${reserve} capacity in reserve.`,
    bid(state) {
      if (state.ordersLeft > 5 && state.capacity - state.order.size < reserve) return null;
      return clampBid(state, state.cost + Math.max(1, Math.round((state.order.ceiling - state.cost) * margin)));
    },
  };
}
