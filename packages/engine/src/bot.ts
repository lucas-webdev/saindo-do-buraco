import type { Action, Card, GameState, Suit } from './types';
import { isCoringa, isMandatory } from './deck';
import { applyAction, canUseCard, findPlayUsing, teamMelds, teamOf } from './game';

const ok = (s: GameState, a: Action) => applyAction(s, a).ok;

/** Bot guloso e determinístico. Serve para simular partidas e testar balanceamento. */
export function botAction(s: GameState): Action {
  const p = s.current;
  const hand = s.hands[p]!;
  const team = teamOf(s.config, p);

  if (s.phase === 'draw') {
    for (const m of [0, 1] as const) {
      const top = s.markets[m][s.markets[m].length - 1];
      if (top && canUseCard(s, p, top) && ok(s, { type: 'takeTop', market: m })) return { type: 'takeTop', market: m };
    }
    if (s.deck.length > 0) return { type: 'drawDeck' };
    const m = s.markets[0].length >= s.markets[1].length ? 0 : 1;
    return { type: 'takeAll', market: m };
  }

  const candidates: Action[] = [];
  const pref = (c: Card) => (c.id === s.mustUse ? 0 : 1);
  const ordHand = hand.slice().sort((a, b) => pref(a) - pref(b));
  // 1) adicionar a jogos existentes
  for (const meld of teamMelds(s, team)) {
    for (const c of hand) {
      if (isCoringa(c) ? meld.cards.some(isCoringa) : c.suit !== meld.suit || meld.cards.some((x) => x.value === c.value)) continue;
      candidates.push({ type: 'add', meldId: meld.id, cardIds: [c.id] });
    }
  }
  // 2) abrir jogos novos por naipe
  const suits: Suit[] = ['R', 'D', 'E', 'L'];
  for (const su of suits) {
    const bySuit = new Map<unknown, Card>();
    for (const c of ordHand) if (c.suit === su && !isCoringa(c) && !bySuit.has(c.value)) bySuit.set(c.value, c);
    const naturals = [...bySuit.values()];
    const x = ordHand.find(isCoringa);
    if (naturals.length >= 3) candidates.push({ type: 'meld', cardIds: naturals.map((c) => c.id) });
    if (naturals.length >= 2 && x) {
      candidates.push({ type: 'meld', cardIds: [...naturals, x].map((c) => c.id) });
    }
  }
  const must = s.mustUse;
  const ordered = must
    ? candidates.filter((a) => (a.type === 'meld' || a.type === 'add') && a.cardIds.includes(must))
    : candidates;
  for (const a of ordered) if (ok(s, a)) return a;
  if (must) {
    const forced = findPlayUsing(s, must);
    if (forced) return forced;
  }

  // 3) descartar: duplicatas e cartas soltas de menor valor primeiro
  const counts = new Map<string, number>();
  for (const c of hand) counts.set(`${c.suit}${c.value}`, (counts.get(`${c.suit}${c.value}`) ?? 0) + 1);
  const suitCount = new Map<Suit, number>();
  for (const c of hand) suitCount.set(c.suit, (suitCount.get(c.suit) ?? 0) + 1);
  const score = (c: Card) => {
    if (isCoringa(c)) return 1000;
    const dup = counts.get(`${c.suit}${c.value}`)! > 1 ? -50 : 0;
    return dup + (suitCount.get(c.suit) ?? 0) * 10 + (isMandatory(c) ? 5 : 0);
  };
  const sorted = hand.slice().sort((a, b) => score(a) - score(b));
  const market: 0 | 1 = s.forcedMarket ?? (s.markets[0].length <= s.markets[1].length ? 0 : 1);
  return { type: 'discard', cardId: sorted[0]!.id, market };
}
