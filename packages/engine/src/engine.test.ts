import { describe, expect, it } from 'vitest';
import {
  applyAction, canUseCard, classify, createDeck, defaultConfig, meetsLiquidar, newGame, publicView,
} from './index';
import type { Card, GameState } from './index';
import { simulate } from './sim';

const c = (suit: Card['suit'], value: Card['value'], copy = 0): Card => ({ id: `${suit}${value}-${copy}`, suit, value });
const hand = (suit: Card['suit'], values: Card['value'][]) => values.map((v) => c(suit, v));

function withHand(s: GameState, cards: Card[], player = s.current): GameState {
  const n = structuredClone(s);
  n.hands[player] = cards;
  n.phase = 'play';
  return n;
}

describe('baralho e preparação', () => {
  it('tem 88 cartas: 4 moedas x 11 x 2', () => {
    const d = createDeck();
    expect(d).toHaveLength(88);
    expect(new Set(d.map((x) => x.id)).size).toBe(88);
    expect(d.filter((x) => x.value === 'X')).toHaveLength(8);
  });

  it.each([
    [2, false, 56, 2, [0, 1]],
    [3, false, 48, 2, [null, null]],
    [4, false, 40, 2, [null, null]],
    [4, true, 40, 2, [0, 1]],
  ] as const)('%i jogadores (dupla=%s): monte %i', (players, teams, deck, nDiv, owners) => {
    const s = newGame(defaultConfig(players, teams), 1);
    expect(s.deck).toHaveLength(deck);
    expect(s.dividends).toHaveLength(nDiv);
    expect(s.dividends.map((d) => d.owner)).toEqual(owners);
    expect(s.hands.every((h) => h.length === 8)).toBe(true);
    expect(s.dividends.every((d) => d.cards.length === 8)).toBe(true);
  });
});

describe('classificação de jogos', () => {
  it('Completo: 7 cartas e 3 obrigatórias', () => {
    expect(classify(hand('R', [5, 10, 20, 100, 200, 500, 1000]))).toBe('completo');
  });
  it('Completo com 4 obrigatórias', () => {
    expect(classify(hand('R', [5, 10, 20, 50, 100, 200, 500]))).toBe('completo');
  });
  it('Fundo: 2 obrigatórias + Coringa', () => {
    expect(classify([...hand('R', [5, 10, 100, 200, 500, 1000]), c('D', 'X')])).toBe('fundo');
  });
  it('Fundo vira Completo ao receber a obrigatória que faltava', () => {
    const cards = [...hand('R', [5, 10, 100, 200, 500, 1000]), c('D', 'X')];
    expect(classify([...cards, c('R', 20)])).toBe('completo');
  });
  it('menos de 7 cartas não é investimento', () => {
    expect(classify(hand('R', [5, 10, 20, 100, 200, 500]))).toBe('none');
  });
});

describe('turno', () => {
  const base = () => newGame(defaultConfig(2), 7);

  it('exige comprar antes de jogar', () => {
    const r = applyAction(base(), { type: 'discard', cardId: base().hands[0]![0]!.id, market: 0 });
    expect(r.ok).toBe(false);
  });

  it('abrir moeda exige 3 cartas e obrigatória ou Coringa', () => {
    const s = withHand(base(), [...hand('R', [1, 2, 100]), ...hand('D', [5, 10, 20, 50, 1000])]);
    const bad = applyAction(s, { type: 'meld', cardIds: ['R1-0', 'R2-0', 'R100-0'] });
    expect(bad.ok).toBe(false);
    const good = applyAction(s, { type: 'meld', cardIds: ['D5-0', 'D10-0', 'D1000-0'] });
    expect(good.ok).toBe(true);
  });

  it('não repete valor no mesmo jogo', () => {
    const s = withHand(base(), [c('R', 5, 0), c('R', 5, 1), c('R', 10), c('R', 20)]);
    expect(applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R5-1', 'R10-0'] }).ok).toBe(false);
  });

  it('Lixar 1: a carta precisa ser usada na primeira jogada', () => {
    let s = base();
    s.markets[0] = [c('R', 5)];
    s.hands[0] = [...hand('R', [10, 20]), ...hand('D', [1, 2, 100])];
    const r = applyAction(s, { type: 'takeTop', market: 0 });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.mustUse).toBe('R5-0');
    expect(applyAction(t, { type: 'discard', cardId: 'D1-0', market: 1 }).ok).toBe(false);
    expect(applyAction(t, { type: 'meld', cardIds: ['R10-0', 'R20-0', 'R5-0'] }).ok).toBe(true);
  });

  it('Lixar 1 é recusado se a carta não puder ser usada', () => {
    const s = base();
    s.markets[0] = [c('E', 1000)];
    s.hands[0] = hand('R', [1, 2]);
    expect(canUseCard(s, 0, c('E', 1000))).toBe(false);
    expect(applyAction(s, { type: 'takeTop', market: 0 }).ok).toBe(false);
  });

  it('Lixar tudo: descarte obrigatório na mesma pilha', () => {
    const s = base();
    s.markets[1] = [c('R', 1), c('R', 2)];
    const r = applyAction(s, { type: 'takeAll', market: 1 });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.hands[0]).toHaveLength(10);
    const id = t.hands[0]![0]!.id;
    expect(applyAction(t, { type: 'discard', cardId: id, market: 0 }).ok).toBe(false);
    expect(applyAction(t, { type: 'discard', cardId: id, market: 1 }).ok).toBe(true);
  });
});

describe('Coringa só na própria moeda', () => {
  const base = () => newGame(defaultConfig(2), 9);

  it('não entra em jogo de outra moeda, nem ao abrir nem ao adicionar', () => {
    const s = withHand(base(), [...hand('D', [5, 10]), c('R', 'X')]);
    expect(applyAction(s, { type: 'meld', cardIds: ['D5-0', 'D10-0', 'RX-0'] }).ok).toBe(false);
    s.melds.push({ id: 1, team: 0, suit: 'D', cards: hand('D', [5, 10, 20]) });
    s.opened.push('0:D');
    expect(applyAction(s, { type: 'add', meldId: 1, cardIds: ['RX-0'] }).ok).toBe(false);
    expect(canUseCard(s, 0, c('R', 'X'))).toBe(false);
  });

  it('entra no jogo da própria moeda', () => {
    const s = withHand(base(), [...hand('R', [5, 10]), c('R', 'X'), ...hand('D', [1, 2, 20, 50])]);
    expect(applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'RX-0'] }).ok).toBe(true);
    expect(canUseCard(s, 0, c('R', 'X'))).toBe(true);
  });
});

describe('Capitalizar, Liquidar e Imposto', () => {
  const base = () => newGame(defaultConfig(2), 9);

  it('ficar sem cartas pega o Dividendo e continua', () => {
    const s = withHand(base(), hand('R', [5, 10, 20]));
    const r = applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.hands[0]).toHaveLength(8);
    expect(t.capitalized[0]).toBe(true);
    expect(t.dividends[0]!.taken).toBe(true);
    expect(t.phase).toBe('play');
  });

  it('descartar a última carta também Capitaliza e passa a vez', () => {
    const s = withHand(base(), hand('R', [5]));
    const r = applyAction(s, { type: 'discard', cardId: 'R5-0', market: 0 });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.hands[0]).toHaveLength(8);
    expect(t.capitalized[0]).toBe(true);
    expect(t.dividends[0]!.taken).toBe(true);
    expect(t.current).toBe(1);
    expect(t.phase).toBe('draw');
  });

  it('descartar a última carta sem Dividendo e sem condição deixa a mão vazia', () => {
    const s = withHand(base(), hand('R', [5]));
    s.capitalized[0] = true;
    s.dividends[0]!.taken = true;
    const t = (applyAction(s, { type: 'discard', cardId: 'R5-0', market: 0 }) as { state: GameState }).state;
    expect(t.hands[0]).toHaveLength(0);
    expect(t.current).toBe(1);
  });

  it('descartar a última carta com tudo usado e condição cumprida Liquida', () => {
    const s = withHand(base(), hand('R', [5]));
    s.dividends.forEach((d) => (d.taken = true));
    s.capitalized = [true, true];
    s.melds.push({ id: 90, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 100, 200, 500, 1000]) });
    s.melds.push({ id: 91, team: 0, suit: 'E', cards: hand('E', [5, 10, 20, 100, 200, 500, 1000]) });
    const t = (applyAction(s, { type: 'discard', cardId: 'R5-0', market: 0 }) as { state: GameState }).state;
    expect(t.roundResult?.liquidatedBy).toBe(0);
    expect(['roundOver', 'gameOver']).toContain(t.phase);
  });

  it('ficar sem cartas sem Dividendo e sem poder liquidar é recusado', () => {
    const s = withHand(base(), hand('R', [5, 10, 20]));
    s.capitalized[0] = true;
    s.dividends[0]!.taken = true; // o do jogador 1 continua disponível
    expect(applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] }).ok).toBe(false);
  });

  it('Liquidar exige 1 Completo + 1 qualquer (2 jogadores)', () => {
    const s = withHand(base(), hand('R', [5, 10, 20]));
    s.dividends.forEach((d) => (d.taken = true));
    s.capitalized = [true, true];
    s.melds.push({ id: 90, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 100, 200, 500, 1000]) });
    expect(meetsLiquidar(s, 0)).toBe(false);
    expect(applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] }).ok).toBe(false);
    s.melds.push({
      id: 91, team: 0, suit: 'E',
      cards: [...hand('E', [5, 10, 100, 200, 500, 1000]), c('E', 'X')],
    });
    expect(meetsLiquidar(s, 0)).toBe(true);
    const r = applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.phase).toBe('roundOver');
    const team0 = t.roundResult!.teams[0]!;
    expect(team0.completos).toBe(1);
    expect(team0.fundos).toBe(1);
    expect(team0.liquidar).toBe(50);
    expect(team0.noDividend).toBe(0);
  });

  it.each([2, 3])('%i jogadores: Completo + Completo ou Fundo libera, Completo + jogo comum não', (players) => {
    const s = newGame(defaultConfig(players), 5);
    const completo = (id: number, suit: Card['suit']) => ({ id, team: 0, suit, cards: hand(suit, [5, 10, 20, 100, 200, 500, 1000]) });
    s.melds.push(completo(1, 'D'));
    expect(meetsLiquidar(s, 0)).toBe(false);
    s.melds.push({ id: 2, team: 0, suit: 'E', cards: hand('E', [5, 10, 20]) });
    expect(meetsLiquidar(s, 0)).toBe(false); // jogo comum não conta
    s.melds.push({ id: 3, team: 0, suit: 'L', cards: [...hand('L', [5, 10, 100, 200, 500, 1000]), c('L', 'X')] });
    expect(meetsLiquidar(s, 0)).toBe(true); // Completo + Fundo
    s.melds.pop();
    s.melds.push(completo(4, 'R'));
    expect(meetsLiquidar(s, 0)).toBe(true); // Completo + Completo
  });

  it('4 individual: basta 1 Completo', () => {
    const s = newGame(defaultConfig(4), 3);
    s.melds.push({ id: 1, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 100, 200, 500, 1000]) });
    expect(meetsLiquidar(s, 0)).toBe(true);
  });

  it('Imposto avança ao terminar o turno com 15 ou mais cartas', () => {
    const s = withHand(base(), [...hand('R', [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]), ...hand('D', [1, 2, 5, 10, 20, 50])]);
    expect(s.hands[0]).toHaveLength(16);
    const r = applyAction(s, { type: 'discard', cardId: 'R1-0', market: 0 });
    expect((r as { state: GameState }).state.tax[0]).toBe(1);
  });

  it('Imposto não avança com 14 cartas', () => {
    const s = withHand(base(), [...hand('R', [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]), ...hand('D', [1, 2, 5, 10, 20])]);
    const r = applyAction(s, { type: 'discard', cardId: 'R1-0', market: 0 });
    expect((r as { state: GameState }).state.tax[0]).toBe(0);
  });

  it('pontuação da rodada: Imposto, mão e não Capitalizar', () => {
    let s = withHand(base(), hand('R', [5, 10, 20]));
    s.dividends.forEach((d) => (d.taken = true));
    s.capitalized = [true, false];
    s.tax = [0, 3];
    s.hands[1] = hand('D', [1, 2]);
    s.melds.push({ id: 90, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 100, 200, 500, 1000]) });
    s.melds.push({ id: 91, team: 0, suit: 'E', cards: hand('E', [5, 10, 20, 100, 200, 500, 1000]) });
    const r = applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] });
    s = (r as { state: GameState }).state;
    const [a, b] = s.roundResult!.teams;
    expect(a!.total).toBe(200 + 17 * 5 + 50);
    expect(b!.total).toBe(-25 - 10 - 30);
  });
});

describe('visão pública', () => {
  it('não vaza mãos alheias nem o monte', () => {
    const s = newGame(defaultConfig(3), 2);
    const v = publicView(s, 1);
    expect(v.hand).toEqual(s.hands[1]);
    expect(JSON.stringify(v)).not.toContain(s.hands[0]![0]!.id + '"');
    expect('deck' in v).toBe(false);
  });
});

describe('simulação com bots', () => {
  it.each([
    ['2 jogadores', defaultConfig(2)],
    ['3 jogadores', defaultConfig(3)],
    ['4 individual', defaultConfig(4)],
    ['4 em dupla', defaultConfig(4, true)],
  ] as const)('%s: partidas terminam sem ação inválida', (_n, cfg) => {
    const r = simulate(cfg, 10);
    expect(r.rounds).toBeGreaterThan(0);
  });
});
