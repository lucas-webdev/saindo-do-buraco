import type { Action, Card, GameState, Meld, Suit } from './types';
import { SUITS, TAX_THRESHOLD, isCoringa, isMandatory } from './deck';
import { applyAction, canUseCard, findPlayUsing, teamMelds, teamOf } from './game';
import { isPerfeito } from './meld';

const ok = (s: GameState, a: Action) => applyAction(s, a).ok;

/** Nível Fácil: guloso, sem leitura da mesa. */
function facilAction(s: GameState): Action {
  const p = s.current;
  const hand = s.hands[p]!;
  const team = teamOf(s.config, p);

  if (s.phase === 'draw') {
    const top = s.market[s.market.length - 1];
    if (top && canUseCard(s, p, top) && ok(s, { type: 'takeTop' })) return { type: 'takeTop' };
    if (s.deck.length > 0) return { type: 'drawDeck' };
    return { type: 'takeAll' };
  }

  const candidates: Action[] = [];
  const pref = (c: Card) => (c.id === s.mustUse ? 0 : 1);
  const ordHand = hand.slice().sort((a, b) => pref(a) - pref(b));
  // 1) adicionar a jogos existentes
  for (const meld of teamMelds(s, team)) {
    for (const c of hand) {
      if (isCoringa(c) ? c.suit !== meld.suit || meld.cards.some(isCoringa) : c.suit !== meld.suit || meld.cards.some((x) => x.value === c.value)) continue;
      candidates.push({ type: 'add', meldId: meld.id, cardIds: [c.id] });
    }
  }
  // 2) abrir jogos novos por naipe
  for (const su of SUITS) {
    const bySuit = new Map<unknown, Card>();
    for (const c of ordHand) if (c.suit === su && !isCoringa(c) && !bySuit.has(c.value)) bySuit.set(c.value, c);
    const naturals = [...bySuit.values()];
    const x = ordHand.find((c) => isCoringa(c) && c.suit === su);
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
  return { type: 'discard', cardId: sorted[0]!.id };
}

export type BotLevel = 'facil' | 'medio';

export function botAction(s: GameState, level: BotLevel = 'facil'): Action {
  return level === 'medio' ? medioAction(s) : facilAction(s);
}

/* ---------- Nível Médio ---------- */

const natural = (c: Card) => !isCoringa(c);
const distinctByValue = (cards: Card[]) => {
  const m = new Map<unknown, Card>();
  for (const c of cards) if (natural(c) && !m.has(c.value)) m.set(c.value, c);
  return [...m.values()];
};
const fitsMeld = (c: Card, m: Meld) =>
  c.suit === m.suit && (isCoringa(c) ? !m.cards.some(isCoringa) : !m.cards.some((x) => x.value === c.value));

/** Cartas que ajudam os times adversários (descartá-las entrega pontos de graça). */
function feedsOpponent(s: GameState, c: Card, myTeam: number): boolean {
  return s.melds.some((m) => m.team !== myTeam && fitsMeld(c, m));
}

function usefulness(s: GameState, p: number, c: Card, hand: Card[]): number {
  const team = teamOf(s.config, p);
  if (isCoringa(c)) return 4;
  if (teamMelds(s, team).some((m) => fitsMeld(c, m))) return 3;
  const sameSuit = distinctByValue(hand.filter((h) => h.suit === c.suit && h.value !== c.value));
  if (sameSuit.length >= 2) return 2;
  if (sameSuit.length === 1) return 1;
  return 0;
}

// agressividade ao lixar tudo: pilha máxima, valor mínimo seguro e valor mínimo aceitando Imposto leve
const PILE_MAX = 6, V_SAFE = 14, V_RISK = 20;

function medioAction(s: GameState): Action {
  const p = s.current;
  const hand = s.hands[p]!;
  const team = teamOf(s.config, p);
  const myMelds = teamMelds(s, team);

  if (s.phase === 'draw') {
    // 1) Lixar 1: só se a carta fecha, completa ou abre jogo
    const top = s.market[s.market.length - 1];
    let best: number | null = null;
    if (top && ok(s, { type: 'takeTop' })) best = usefulness(s, p, top, hand); // qualquer carta aproveitável na hora vale mais que o monte
    // 2) Lixar tudo: um jogador real fica agressivo quando a pilha tem o que ele precisa
    //    (obrigatória para o Completo perfeito, Coringa, cartas que fecham ou ampliam jogos).
    //    Aceita levar Imposto leve (nível 0 ou 1) se a pilha vale muito.
    const pile = s.market;
    let all: number | null = null;
    if (pile.length > 0 && pile.length <= PILE_MAX) {
      const hasPerf = myMelds.some((m) => isPerfeito(m.cards));
      const v = pile.reduce((n, c) => {
        let u = usefulness(s, p, c, hand);
        if (isCoringa(c) && (myMelds.some((m) => m.suit === c.suit) || hand.some((h) => h.suit === c.suit && !isCoringa(h)))) u += 3;
        if (!hasPerf && isMandatory(c) && (myMelds.some((m) => m.suit === c.suit) || hand.some((h) => h.suit === c.suit))) u += 3;
        if (c.suit === s.carteira[team]) u += 1;
        return n + u;
      }, 0);
      const afterTurn = hand.length + pile.length - 1;
      const safe = afterTurn < TAX_THRESHOLD;
      const lightTax = s.tax[p]! <= 1;
      if (v >= (safe ? V_SAFE : V_RISK) && (safe || lightTax)) all = v;
    }
    if (all !== null && all >= (best !== null ? best + 8 : 9)) return { type: 'takeAll' };
    if (best !== null) return { type: 'takeTop' };
    if (s.deck.length > 0) return { type: 'drawDeck' };
    return { type: 'takeAll' };
  }

  const must = s.mustUse;
  const bigHand = hand.length >= s.config.handSize + 4;
  const candidates: Action[] = [];

  // 1) Adicionar a jogos existentes, priorizando o que está mais perto de ser Investimento
  const order = myMelds.slice().sort((a, b) => b.cards.length - a.cards.length);
  for (const meld of order) {
    const obrig = meld.cards.filter(isMandatory).length;
    const addables = distinctByValue(hand).filter((c) => fitsMeld(c, meld));
    // obrigatórias primeiro: o Completo perfeito (5, 10, 20, 50 naturais) é o que libera o Liquidar
    addables.sort((a, b) => Number(isMandatory(b)) - Number(isMandatory(a)));
    for (const c of addables) candidates.push({ type: 'add', meldId: meld.id, cardIds: [c.id] });
    const x = hand.find((c) => isCoringa(c) && c.suit === meld.suit);
    // Coringa só entra para fechar um Fundo (2 obrigatórias, 6 naturais) ou com a mão pesada
    if (x && fitsMeld(x, meld) && ((obrig === 2 && meld.cards.length >= 6) || (bigHand && meld.cards.length >= 4) || (obrig >= 4 && meld.cards.length >= 10))) {
      candidates.push({ type: 'add', meldId: meld.id, cardIds: [x.id] });
    }
  }

  // 2) Abrir jogos: um jogo grande por moeda; um segundo só se sobrar muita carta
  // a moeda da Carteira secreta vem primeiro
  // depois, a moeda com mais obrigatórias naturais em mãos (caminho do Completo perfeito)
  const mandN = (su: Suit) => distinctByValue(hand.filter((c) => c.suit === su)).filter(isMandatory).length;
  const hasPerfeito = myMelds.some((m) => isPerfeito(m.cards));
  const suitOrder = [...SUITS].sort((a, b) =>
    Number(b === s.carteira[team]) - Number(a === s.carteira[team]) || (hasPerfeito ? 0 : mandN(b) - mandN(a)));
  for (const su of suitOrder) {
    const naturals = distinctByValue(hand.filter((c) => c.suit === su));
    const alreadyHas = myMelds.some((m) => m.suit === su);
    const addable = alreadyHas ? naturals.filter((c) => !myMelds.some((m) => m.suit === su && fitsMeld(c, m))) : naturals;
    if (addable.length >= 3) {
      candidates.push({ type: 'meld', cardIds: addable.map((c) => c.id) });
    }
    const x = hand.find((c) => isCoringa(c) && c.suit === su);
    const obrigN = addable.filter(isMandatory).length;
    if (!alreadyHas && x && addable.length >= 2 && (obrigN >= 1 || bigHand)) {
      candidates.push({ type: 'meld', cardIds: [...addable, x].map((c) => c.id) });
    }
  }
  const ordered = must
    ? candidates.filter((a) => (a.type === 'meld' || a.type === 'add') && a.cardIds.includes(must))
    : candidates;
  for (const a of ordered) if (ok(s, a)) return a;
  if (must) {
    const forced = findPlayUsing(s, must);
    if (forced) return forced;
  }

  // 3) Descartar a carta menos valiosa, sem alimentar adversários
  const keep = (c: Card): number => {
    if (isCoringa(c)) return 10000;
    const sameSuit = distinctByValue(hand.filter((h) => h.suit === c.suit));
    let v = sameSuit.length * 12 + (isMandatory(c) ? 8 : 0);
    if (hand.some((h) => h.id !== c.id && h.suit === c.suit && h.value === c.value)) v -= 45; // duplicata
    const mine = myMelds.filter((m) => m.suit === c.suit);
    if (mine.length > 0 && mine.every((m) => m.cards.some((x) => x.value === c.value))) v -= 30; // carta morta
    if (feedsOpponent(s, c, team)) v += 40;
    if (c.suit === s.carteira[team]) v += 6; // segura as cartas da Carteira
    if (!hasPerfeito && isMandatory(c)) v += 6; // sem perfeito ainda, obrigatórias valem mais
    return v;
  };
  const sorted = hand.slice().sort((a, b) => keep(a) - keep(b));
  return { type: 'discard', cardId: sorted[0]!.id };
}
