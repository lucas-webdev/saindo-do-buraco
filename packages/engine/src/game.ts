import type {
  Action, Card, Config, Dividend, GameState, Result, RoundResult, Suit, TeamRoundScore,
} from './types';
import { TAX_PENALTY, TAX_THRESHOLD, createDeck, isCoringa, mulberry32, shuffle } from './deck';
import { checkCards, classify, hasMandatoryOrCoringa } from './meld';

export const defaultConfig = (players: 2 | 3 | 4, teams = false): Config => ({
  players,
  teams: players === 4 && teams,
  target: 600,
  handSize: 8,
});

export const teamOf = (cfg: Config, player: number): number => (cfg.teams ? player % 2 : player);
export const teamCount = (cfg: Config): number => (cfg.teams ? 2 : cfg.players);
const membersOf = (cfg: Config, team: number): number[] =>
  Array.from({ length: cfg.players }, (_, p) => p).filter((p) => teamOf(cfg, p) === team);

function dealRound(
  cfg: Config, seed: number, round: number, scores: number[],
): GameState {
  const rng = mulberry32(seed + round * 7919);
  const deck = shuffle(createDeck(), rng);
  const hands: Card[][] = Array.from({ length: cfg.players }, () => deck.splice(0, cfg.handSize));
  const owners: (number | null)[] =
    cfg.players === 2 ? [0, 1] : cfg.teams ? [0, 1] : [null, null];
  const dividends: Dividend[] = owners.map((owner) => ({ owner, cards: deck.splice(0, cfg.handSize), taken: false }));
  return {
    config: cfg, seed, round, deck, markets: [[], []], hands, melds: [], dividends,
    capitalized: Array(teamCount(cfg)).fill(false), opened: [],
    tax: Array(cfg.players).fill(0),
    current: round % cfg.players, phase: 'draw', mustUse: null, forcedMarket: null,
    nextMeldId: 1, scores, roundResult: null, winner: null,
  };
}

export function newGame(cfg: Config, seed: number): GameState {
  return dealRound(cfg, seed, 0, Array(teamCount(cfg)).fill(0));
}

export function nextRound(state: GameState): GameState {
  if (state.phase !== 'roundOver') throw new Error('A rodada ainda não terminou');
  return dealRound(state.config, state.seed, state.round + 1, state.scores.slice());
}

/* ---------- consultas ---------- */

const openKey = (team: number, suit: Suit) => `${team}:${suit}`;

export function teamMelds(s: GameState, team: number) {
  return s.melds.filter((m) => m.team === team);
}

export function meetsLiquidar(s: GameState, team: number): boolean {
  const kinds = teamMelds(s, team).map((m) => classify(m.cards));
  const completos = kinds.filter((k) => k === 'completo').length;
  const invest = kinds.filter((k) => k !== 'none').length;
  const needsExtra = !(s.config.players === 4 && !s.config.teams);
  return completos >= 1 && (!needsExtra || invest >= 2);
}

/** A carta pode ser usada agora (abrir moeda ou adicionar a jogo do time)? */
export function canUseCard(s: GameState, player: number, card: Card): boolean {
  const team = teamOf(s.config, player);
  const hand = s.hands[player]!;
  for (const m of teamMelds(s, team)) {
    if (isCoringa(card)) {
      if (m.suit === card.suit && !m.cards.some(isCoringa)) return true;
    } else if (m.suit === card.suit && !m.cards.some((c) => c.value === card.value)) return true;
  }
  const first = (suit: Suit) => !s.opened.includes(openKey(team, suit));
  const tryOpen = (suit: Suit, base: Card[]): boolean => {
    const seen = new Set<unknown>(base.filter((c) => !isCoringa(c)).map((c) => c.value));
    const pool: Card[] = [];
    for (const c of hand) {
      if (isCoringa(c)) continue;
      if (c.suit === suit && !seen.has(c.value)) { seen.add(c.value); pool.push(c); }
    }
    const x = base.some(isCoringa) ? undefined : hand.find((c) => isCoringa(c) && c.suit === suit);
    const all = [...base, ...pool, ...(x ? [x] : [])];
    if (all.length < 3) return false;
    return !first(suit) || hasMandatoryOrCoringa(all);
  };
  return tryOpen(card.suit, [card]); // o Coringa só abre jogo na própria moeda
}

/**
 * Procura uma jogada legal (adicionar ou abrir jogo) que use a carta indicada.
 * Estado deve estar na fase 'play' com a carta na mão do jogador atual.
 */
export function findPlayUsing(s: GameState, cardId: string): Action | null {
  const p = s.current;
  const hand = s.hands[p]!;
  const card = hand.find((c) => c.id === cardId);
  if (!card) return null;
  const team = teamOf(s.config, p);
  const legal = (a: Action) => applyAction(s, a).ok;
  for (const m of teamMelds(s, team)) {
    const a: Action = { type: 'add', meldId: m.id, cardIds: [cardId] };
    if (legal(a)) return a;
  }
  const suits: Suit[] = [card.suit];
  for (const suit of suits) {
    const seen = new Set<unknown>(isCoringa(card) ? [] : [card.value]);
    const pool: Card[] = [];
    for (const c of hand) {
      if (c.id === cardId || isCoringa(c)) continue;
      if (c.suit === suit && !seen.has(c.value)) { seen.add(c.value); pool.push(c); }
    }
    const x = isCoringa(card) ? undefined : hand.find((c) => isCoringa(c) && c.suit === suit);
    const extra = x ? [...pool, x] : pool;
    const n = extra.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      const pick = extra.filter((_, i) => mask & (1 << i));
      const cards = [card, ...pick];
      if (cards.length < 3) continue;
      const a: Action = { type: 'meld', cardIds: cards.map((c) => c.id) };
      if (legal(a)) return a;
    }
  }
  return null;
}

/* ---------- pontuação ---------- */

function scoreRound(s: GameState, liquidatedBy: number | null): RoundResult {
  const cfg = s.config;
  const teams: TeamRoundScore[] = [];
  for (let t = 0; t < teamCount(cfg); t++) {
    const melds = teamMelds(s, t);
    const kinds = melds.map((m) => classify(m.cards));
    const completos = kinds.filter((k) => k === 'completo').length;
    const fundos = kinds.filter((k) => k === 'fundo').length;
    const tableCards = melds.reduce((n, m) => n + m.cards.length, 0);
    const members = membersOf(cfg, t);
    const handCards = members.reduce((n, p) => n + s.hands[p]!.length, 0);
    const tax = members.reduce((n, p) => n + TAX_PENALTY[s.tax[p]!]!, 0);
    const r: TeamRoundScore = {
      completos, fundos, investimentos: completos * 100 + fundos * 50,
      tableCards, tableCardsPoints: tableCards * 5,
      liquidar: liquidatedBy === t ? 50 : 0,
      noDividend: s.capitalized[t] ? 0 : -25,
      handCards, handPenalty: -5 * handCards, tax, total: 0,
    };
    r.total = r.investimentos + r.tableCardsPoints + r.liquidar + r.noDividend + r.handPenalty + r.tax;
    teams.push(r);
  }
  return { liquidatedBy, reason: liquidatedBy === null ? 'monteEsgotado' : 'liquidar', teams };
}

function finishRound(s: GameState, liquidatedBy: number | null): void {
  const result = scoreRound(s, liquidatedBy);
  s.roundResult = result;
  s.scores = s.scores.map((v, t) => v + result.teams[t]!.total);
  const best = Math.max(...s.scores);
  if (best >= s.config.target) {
    s.phase = 'gameOver';
    const leaders = s.scores.map((v, t) => (v === best ? t : -1)).filter((t) => t >= 0);
    s.winner = leaders.length === 1 ? leaders[0]! : null; // null = empate, joguem outra rodada
    if (s.winner === null) s.phase = 'roundOver';
  } else {
    s.phase = 'roundOver';
  }
}

/* ---------- reducer ---------- */

const fail = (error: string): Result => ({ ok: false, error });

function pickCards(hand: Card[], ids: string[]): Card[] | string {
  if (ids.length === 0) return 'Selecione ao menos 1 carta';
  if (new Set(ids).size !== ids.length) return 'Carta repetida na seleção';
  const out: Card[] = [];
  for (const id of ids) {
    const c = hand.find((h) => h.id === id);
    if (!c) return 'Carta não está na sua mão';
    out.push(c);
  }
  return out;
}

function removeFromHand(s: GameState, p: number, cards: Card[]) {
  const ids = new Set(cards.map((c) => c.id));
  s.hands[p] = s.hands[p]!.filter((c) => !ids.has(c.id));
}

/** Trata mão vazia após jogar: Capitalizar, Liquidar ou recusa. */
function handleEmptyHand(s: GameState, p: number): string | null {
  if (s.hands[p]!.length > 0) return null;
  const team = teamOf(s.config, p);
  const idx = s.capitalized[team]
    ? -1
    : s.dividends.findIndex((d) => !d.taken && d.owner === team) >= 0
      ? s.dividends.findIndex((d) => !d.taken && d.owner === team)
      : s.dividends.findIndex((d) => !d.taken && d.owner === null);
  if (idx >= 0) {
    const d = s.dividends[idx]!;
    d.taken = true;
    s.hands[p] = d.cards;
    d.cards = [];
    s.capitalized[team] = true;
    return null;
  }
  if (s.dividends.every((d) => d.taken)) {
    if (!meetsLiquidar(s, team)) return 'Condição mínima para Liquidar não atendida';
    finishRound(s, team);
    return null;
  }
  return 'Você não pode ficar sem cartas agora (não há Dividendo disponível para você)';
}

/** A rodada (ou a partida) já foi encerrada por este estado? */
const roundEnded = (s: GameState): boolean => s.phase === 'roundOver' || s.phase === 'gameOver';

function endTurn(s: GameState): void {
  s.current = (s.current + 1) % s.config.players;
  s.phase = 'draw';
  s.forcedMarket = null;
  // Monte esgotado: a rodada termina sem Liquidar
  if (s.deck.length === 0) finishRound(s, null);
}

export function applyAction(state: GameState, action: Action): Result {
  if (state.phase === 'roundOver' || state.phase === 'gameOver') return fail('A rodada terminou');
  const s = structuredClone(state);
  const p = s.current;
  const team = teamOf(s.config, p);
  const hand = s.hands[p]!;

  switch (action.type) {
    case 'drawDeck': {
      if (s.phase !== 'draw') return fail('Você já comprou neste turno');
      const c = s.deck.pop();
      if (!c) return fail('O monte está vazio');
      hand.push(c);
      s.phase = 'play';
      return { ok: true, state: s };
    }
    case 'takeTop': {
      if (s.phase !== 'draw') return fail('Você já comprou neste turno');
      const pile = s.markets[action.market];
      const top = pile[pile.length - 1];
      if (!top) return fail('Mercado vazio');
      if (!canUseCard(s, p, top)) return fail('Não dá para usar a carta do Mercado agora');
      pile.pop();
      hand.push(top);
      s.mustUse = top.id;
      s.phase = 'play';
      if (!findPlayUsing(s, top.id)) return fail('Não dá para usar a carta do Mercado agora');
      return { ok: true, state: s };
    }
    case 'takeAll': {
      if (s.phase !== 'draw') return fail('Você já comprou neste turno');
      const pile = s.markets[action.market];
      if (pile.length === 0) return fail('Mercado vazio');
      hand.push(...pile.splice(0, pile.length));
      s.forcedMarket = action.market;
      s.phase = 'play';
      return { ok: true, state: s };
    }
    case 'meld':
    case 'add': {
      if (s.phase !== 'play') return fail('Compre uma carta primeiro');
      const picked = pickCards(hand, action.cardIds);
      if (typeof picked === 'string') return fail(picked);
      if (s.mustUse && !action.cardIds.includes(s.mustUse)) {
        return fail('A carta do Mercado precisa ser usada na primeira jogada');
      }
      if (action.type === 'meld') {
        const chk = checkCards(picked);
        if (!chk.ok) return fail(chk.error);
        if (picked.length < 3) return fail('Um jogo novo precisa de no mínimo 3 cartas');
        const key = openKey(team, chk.suit);
        const isFirst = !s.opened.includes(key);
        if (isFirst && !hasMandatoryOrCoringa(picked)) {
          return fail('Para abrir a moeda é preciso ao menos 1 obrigatória ou Coringa');
        }
        if (isFirst) s.opened.push(key);
        s.melds.push({ id: s.nextMeldId++, team, suit: chk.suit, cards: picked });
      } else {
        const meld = s.melds.find((m) => m.id === action.meldId);
        if (!meld) return fail('Jogo não encontrado');
        if (meld.team !== team) return fail('Esse jogo pertence a outro time');
        const merged = [...meld.cards, ...picked];
        const chk = checkCards(merged);
        if (!chk.ok) return fail(chk.error);
        if (chk.suit !== meld.suit) return fail('Naipe diferente do jogo');
        meld.cards = merged;
      }
      removeFromHand(s, p, picked);
      s.mustUse = null;
      const err = handleEmptyHand(s, p);
      if (err) return fail(err);
      return { ok: true, state: s };
    }
    case 'discard': {
      if (s.phase !== 'play') return fail('Compre uma carta primeiro');
      if (s.mustUse) return fail('Use a carta do Mercado antes de descartar');
      if (s.forcedMarket !== null && action.market !== s.forcedMarket) {
        return fail('Após pegar a pilha inteira, o descarte é na mesma pilha');
      }
      const card = hand.find((c) => c.id === action.cardId);
      if (!card) return fail('Carta não está na sua mão');
      removeFromHand(s, p, [card]);
      s.markets[action.market].push(card);
      if (s.hands[p]!.length >= TAX_THRESHOLD) s.tax[p] = Math.min(5, s.tax[p]! + 1);
      // Descartar a última carta também é ficar sem cartas: Capitalizar ou Liquidar.
      // Aqui o descarte é obrigatório, então se nenhuma das duas for possível a mão fica vazia
      // e o jogador compra normalmente na próxima vez.
      if (s.hands[p]!.length === 0) {
        handleEmptyHand(s, p);
        if (roundEnded(s)) return { ok: true, state: s };
      }
      endTurn(s);
      return { ok: true, state: s };
    }
  }
}

/** Visão de um jogador: esconde mãos alheias, monte e Dividendos. */
export function publicView(s: GameState, viewer: number) {
  return {
    config: s.config, round: s.round, current: s.current, phase: s.phase,
    hand: s.hands[viewer]!, handSizes: s.hands.map((h) => h.length),
    deckCount: s.deck.length, markets: s.markets, melds: s.melds,
    // Dividendos ficam com as cartas à vista até serem pegos
    dividends: s.dividends.map((d) => ({ owner: d.owner, taken: d.taken, count: d.cards.length, cards: d.cards })),
    capitalized: s.capitalized, tax: s.tax, scores: s.scores,
    mustUse: s.mustUse, forcedMarket: s.forcedMarket,
    roundResult: s.roundResult, winner: s.winner,
  };
}
