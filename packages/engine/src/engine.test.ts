import { describe, expect, it } from 'vitest';
import {
  applyAction, botAction, canUseCard, nextRound, nextStarter, targetFor, classify, createDeck, defaultConfig, isPerfeito, meetsLiquidar, newGame as sortedNewGame, publicView, sizeBonus,
} from './index';
import type { Card, GameState } from './index';
import { simulate } from './sim';

// nos testes de regra, o jogador 0 começa; o sorteio do 1º jogador é testado à parte (sortedNewGame)
const newGame = (cfg: Parameters<typeof sortedNewGame>[0], seed: number): GameState => ({ ...sortedNewGame(cfg, seed), current: 0, starter: 0 });

const c = (suit: Card['suit'], value: Card['value'], copy = 0): Card => ({ id: `${suit}${value}-${copy}`, suit, value });
const hand = (suit: Card['suit'], values: Card['value'][]) => values.map((v) => c(suit, v));

function withHand(s: GameState, cards: Card[], player = s.current): GameState {
  const n = structuredClone(s);
  n.hands[player] = cards;
  n.phase = 'play';
  return n;
}

describe('baralho e preparação', () => {
  it('tem 110 cartas: 5 moedas x 11 x 2', () => {
    const d = createDeck();
    expect(d).toHaveLength(110);
    expect(new Set(d.map((x) => x.id)).size).toBe(110);
    expect(d.filter((x) => x.value === 'X')).toHaveLength(10);
    expect(new Set(d.map((x) => x.suit)).size).toBe(5);
  });

  it.each([
    [2, false, 70, 2, [0, 1]],
    [3, false, 60, 2, [null, null]],
    [4, false, 50, 2, [null, null]],
    [4, true, 50, 2, [0, 1]],
  ] as const)('%i jogadores (dupla=%s): monte %i', (players, teams, deck, nDiv, owners) => {
    const s = newGame(defaultConfig(players, teams), 1);
    expect(s.deck).toHaveLength(deck);
    expect(s.dividends).toHaveLength(nDiv);
    expect(s.dividends.map((d) => d.owner)).toEqual(owners);
    expect(s.hands.every((h) => h.length === 10)).toBe(true);
    expect(s.dividends.every((d) => d.cards.length === 10)).toBe(true);
    expect(s.carteira).toHaveLength(s.capitalized.length);
    expect(new Set(s.carteira).size).toBe(s.carteira.length);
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
    const r = applyAction(base(), { type: 'discard', cardId: base().hands[0]![0]!.id });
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
    s.market = [c('R', 5)];
    s.hands[0] = [...hand('R', [10, 20]), ...hand('D', [1, 2, 100])];
    const r = applyAction(s, { type: 'takeTop' });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.mustUse).toBe('R5-0');
    expect(applyAction(t, { type: 'discard', cardId: 'D1-0' }).ok).toBe(false);
    expect(applyAction(t, { type: 'meld', cardIds: ['R10-0', 'R20-0', 'R5-0'] }).ok).toBe(true);
  });

  it('Lixar 1 é recusado se a carta não puder ser usada', () => {
    const s = base();
    s.market = [c('E', 1000)];
    s.hands[0] = hand('R', [1, 2]);
    expect(canUseCard(s, 0, c('E', 1000))).toBe(false);
    expect(applyAction(s, { type: 'takeTop' }).ok).toBe(false);
  });

  it('Lixar tudo leva a pilha do único Mercado e o descarte volta para ele', () => {
    const s = base();
    s.market = [c('R', 1), c('R', 2)];
    const r = applyAction(s, { type: 'takeAll' });
    expect(r.ok).toBe(true);
    const tt = (r as { state: GameState }).state;
    expect(tt.hands[0]).toHaveLength(12);
    expect(tt.market).toHaveLength(0);
    const id = tt.hands[0]![0]!.id;
    const u = (applyAction(tt, { type: 'discard', cardId: id }) as { state: GameState }).state;
    expect(u.market.map((x) => x.id)).toEqual([id]);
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
    expect(t.hands[0]).toHaveLength(10);
    expect(t.capitalized[0]).toBe(true);
    expect(t.dividends[0]!.taken).toBe(true);
    expect(t.phase).toBe('play');
  });

  it('descartar a última carta também Capitaliza e passa a vez', () => {
    const s = withHand(base(), hand('R', [5]));
    const r = applyAction(s, { type: 'discard', cardId: 'R5-0' });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.hands[0]).toHaveLength(10);
    expect(t.capitalized[0]).toBe(true);
    expect(t.dividends[0]!.taken).toBe(true);
    expect(t.current).toBe(1);
    expect(t.phase).toBe('draw');
  });

  it('descartar a última carta sem Dividendo e sem condição é recusado', () => {
    const s = withHand(base(), hand('R', [5]));
    s.capitalized[0] = true;
    s.dividends[0]!.taken = true;
    const r = applyAction(s, { type: 'discard', cardId: 'R5-0' });
    expect(r.ok).toBe(false);
  });

  it('abrir jogo que deixa 1 carta (só esvaziável) é recusado sem poder Capitalizar ou Liquidar', () => {
    const s = withHand(base(), [...hand('R', [5, 10, 20]), ...hand('D', [5])]);
    s.capitalized[0] = true;
    s.dividends.forEach((d) => (d.taken = true));
    const r = applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] });
    expect(r.ok).toBe(false);
  });

  it('abrir jogo que deixa 1 carta é permitido se ainda há Dividendo para Capitalizar', () => {
    const s = withHand(base(), [...hand('R', [5, 10, 20]), ...hand('D', [5])]);
    const r = applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] });
    expect(r.ok).toBe(true);
  });

  it('descartar a última carta com tudo usado e condição cumprida Liquida', () => {
    const s = withHand(base(), hand('R', [5]));
    s.dividends.forEach((d) => (d.taken = true));
    s.capitalized = [true, true];
    s.melds.push({ id: 90, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 50, 100, 200, 500]) });
    s.melds.push({ id: 91, team: 0, suit: 'E', cards: hand('E', [5, 10, 20, 50, 100, 200, 500]) });
    const t = (applyAction(s, { type: 'discard', cardId: 'R5-0' }) as { state: GameState }).state;
    expect(t.roundResult?.liquidatedBy).toBe(0);
    expect(['roundOver', 'gameOver']).toContain(t.phase);
  });

  it('ficar sem cartas sem Dividendo e sem poder liquidar é recusado', () => {
    const s = withHand(base(), hand('R', [5, 10, 20]));
    s.capitalized[0] = true;
    s.dividends[0]!.taken = true; // o do jogador 1 continua disponível
    expect(applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] }).ok).toBe(false);
  });

  it('Liquidar exige 1 Completo perfeito + outro Investimento (2 jogadores)', () => {
    const s = withHand(base(), hand('R', [5, 10, 20]));
    s.dividends.forEach((d) => (d.taken = true));
    s.capitalized = [true, true];
    s.melds.push({ id: 90, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 50, 100, 200, 500]) });
    expect(meetsLiquidar(s, 0)).toBe(false);
    expect(applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] }).ok).toBe(false);
    s.melds.push({
      id: 91, team: 0, suit: 'E',
      cards: [...hand('E', [5, 10, 100, 200, 500, 1000]), c('E', 'X')],
    });
    expect(meetsLiquidar(s, 0)).toBe(false); // em 2 jogadores o Fundo não basta, é preciso outro Completo
    s.melds.pop();
    s.melds.push({ id: 91, team: 0, suit: 'E', cards: hand('E', [5, 10, 20, 100, 200, 500, 1000]) });
    expect(meetsLiquidar(s, 0)).toBe(true);
    const r = applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] });
    expect(r.ok).toBe(true);
    const t = (r as { state: GameState }).state;
    expect(t.phase).toBe('roundOver');
    const team0 = t.roundResult!.teams[0]!;
    expect(team0.completos).toBe(2);
    expect(team0.fundos).toBe(0);
    expect(team0.liquidar).toBe(50);
    expect(team0.noDividend).toBe(0);
  });

  it('2 jogadores: perfeito + outro Completo libera; perfeito + Fundo ou jogo comum não', () => {
    const s = newGame(defaultConfig(2), 5);
    const completo = (id: number, suit: Card['suit']) => ({ id, team: 0, suit, cards: hand(suit, [5, 10, 20, 50, 100, 200, 500]) });
    s.melds.push(completo(1, 'D'));
    expect(meetsLiquidar(s, 0)).toBe(false);
    s.melds.push({ id: 2, team: 0, suit: 'E', cards: hand('E', [5, 10, 20]) });
    expect(meetsLiquidar(s, 0)).toBe(false); // jogo comum não conta
    s.melds.push({ id: 3, team: 0, suit: 'L', cards: [...hand('L', [5, 10, 100, 200, 500, 1000]), c('L', 'X')] });
    expect(meetsLiquidar(s, 0)).toBe(false); // Fundo não basta em 2 jogadores
    s.melds.pop();
    s.melds.push(completo(4, 'R'));
    expect(meetsLiquidar(s, 0)).toBe(true);
  });

  it('3 jogadores: perfeito + Completo ou Fundo libera, jogo comum não', () => {
    const s = newGame(defaultConfig(3), 5);
    const completo = (id: number, suit: Card['suit']) => ({ id, team: 0, suit, cards: hand(suit, [5, 10, 20, 50, 100, 200, 500]) });
    s.melds.push(completo(1, 'D'));
    expect(meetsLiquidar(s, 0)).toBe(false);
    s.melds.push({ id: 2, team: 0, suit: 'E', cards: hand('E', [5, 10, 20]) });
    expect(meetsLiquidar(s, 0)).toBe(false);
    s.melds.push({ id: 3, team: 0, suit: 'L', cards: [...hand('L', [5, 10, 100, 200, 500, 1000]), c('L', 'X')] });
    expect(meetsLiquidar(s, 0)).toBe(true); // perfeito + Fundo
    s.melds.pop();
    s.melds.push(completo(4, 'R'));
    expect(meetsLiquidar(s, 0)).toBe(true); // perfeito + Completo
  });

  it('4 em dupla: Completo perfeito mais 2 Investimentos, somando a dupla', () => {
    const s = newGame(defaultConfig(4, true), 3);
    const completo = (id: number, suit: Card['suit']) => ({ id, team: 0, suit, cards: hand(suit, [5, 10, 20, 50, 100, 200, 500]) });
    s.melds.push(completo(1, 'D'));
    expect(meetsLiquidar(s, 0)).toBe(false); // só o perfeito
    s.melds.push(completo(2, 'E'));
    expect(meetsLiquidar(s, 0)).toBe(false); // perfeito + 1 Investimento ainda não basta
    s.melds.push({ id: 3, team: 0, suit: 'L', cards: [...hand('L', [5, 10, 100, 200, 500, 1000]), c('L', 'X')] });
    expect(meetsLiquidar(s, 0)).toBe(true); // perfeito + Completo + Fundo
    s.melds.pop();
    s.melds.push({ id: 4, team: 0, suit: 'L', cards: hand('L', [5, 10, 20]) });
    expect(meetsLiquidar(s, 0)).toBe(false); // jogo comum não conta
  });

  it('4 individual: 1 Completo (não precisa ser perfeito) + 1 Investimento', () => {
    const s = newGame(defaultConfig(4), 3);
    s.melds.push({ id: 1, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 50, 100, 200, 500]) });
    expect(meetsLiquidar(s, 0)).toBe(false); // sozinho não basta
    s.melds.push({ id: 2, team: 0, suit: 'L', cards: [...hand('L', [5, 10, 100, 200, 500, 1000]), c('L', 'X')] });
    expect(meetsLiquidar(s, 0)).toBe(true); // Completo + Fundo
    s.melds = [
      { id: 3, team: 0, suit: 'E', cards: hand('E', [5, 10, 20, 100, 200, 500, 1000]) }, // Completo sem o 50
      { id: 4, team: 0, suit: 'R', cards: hand('R', [5, 10, 20, 100, 200, 500, 1000]) },
    ];
    expect(meetsLiquidar(s, 0)).toBe(true); // não exige perfeito
  });

  it('Imposto avança ao terminar o turno com 14 ou mais cartas', () => {
    const s = withHand(base(), [...hand('R', [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]), ...hand('D', [1, 2, 5, 10, 20])]);
    expect(s.hands[0]).toHaveLength(15);
    const r = applyAction(s, { type: 'discard', cardId: 'R1-0' });
    expect((r as { state: GameState }).state.tax[0]).toBe(1);
  });

  it('Imposto não avança com 13 cartas ao fim do turno', () => {
    const s = withHand(base(), [...hand('R', [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]), ...hand('D', [1, 2, 5, 10])]);
    expect(s.hands[0]).toHaveLength(14);
    const r = applyAction(s, { type: 'discard', cardId: 'R1-0' });
    expect((r as { state: GameState }).state.tax[0]).toBe(0);
  });

  it('Imposto na pegada: lixar tudo e ficar com 14 ou mais já cobra, uma vez só no turno', () => {
    const s = withHand(base(), hand('R', [1, 2, 5, 10, 20, 50]));
    s.phase = 'draw';
    s.market = [...hand('D', [1, 2, 5, 10, 20, 50, 100, 200]), ...hand('E', [1, 2, 5, 10])];
    const t = applyAction(s, { type: 'takeAll' }) as { state: GameState };
    expect(t.state.hands[0]).toHaveLength(18);
    expect(t.state.tax[0]).toBe(1);
    const d = applyAction(t.state, { type: 'discard', cardId: 'R1-0' }) as { state: GameState };
    expect(d.state.hands[0]!.length).toBeGreaterThanOrEqual(14);
    expect(d.state.tax[0]).toBe(1); // o descarte não cobra de novo
  });

  it('Imposto na pegada não cobra abaixo do limite, e o turno seguinte volta a contar', () => {
    const s = withHand(base(), hand('R', [1, 2, 5, 10, 20, 50]));
    s.phase = 'draw';
    s.market = hand('D', [1, 2, 5, 10]);
    const t = applyAction(s, { type: 'takeAll' }) as { state: GameState };
    expect(t.state.tax[0]).toBe(0);
    expect(t.state.taxedThisTurn).toBe(false);
  });

  it('pontuação da rodada: Imposto, mão e não Capitalizar', () => {
    let s = withHand(base(), hand('R', [5, 10, 20]));
    s.dividends.forEach((d) => (d.taken = true));
    s.capitalized = [true, false];
    s.carteira = ['Y', 'Y'];
    s.tax = [0, 3];
    s.hands[1] = hand('D', [1, 2]);
    s.melds.push({ id: 90, team: 0, suit: 'D', cards: hand('D', [5, 10, 20, 50, 100, 200, 500]) });
    s.melds.push({ id: 91, team: 0, suit: 'E', cards: hand('E', [5, 10, 20, 50, 100, 200, 500]) });
    const r = applyAction(s, { type: 'meld', cardIds: ['R5-0', 'R10-0', 'R20-0'] });
    s = (r as { state: GameState }).state;
    const [a, b] = s.roundResult!.teams;
    expect(a!.total).toBe(200 + 17 * 5 + 50);
    expect(b!.total).toBe(-25 - 10 - 30);
  });
});

describe('Liquidar perfeito, tamanho e Carteira', () => {
  const base = () => newGame(defaultConfig(2), 9);
  const naoPerfeito = hand('D', [5, 10, 20, 100, 200, 500, 1000]);
  const perfeito = hand('E', [5, 10, 20, 50, 100, 200, 500]);

  it('Completo comum não libera o Liquidar, só o perfeito', () => {
    const s = base();
    s.melds.push({ id: 1, team: 0, suit: 'D', cards: naoPerfeito });
    s.melds.push({ id: 2, team: 0, suit: 'R', cards: hand('R', [5, 10, 20, 200, 500, 1000, 100]) });
    expect(meetsLiquidar(s, 0)).toBe(false);
    s.melds.push({ id: 3, team: 0, suit: 'E', cards: perfeito });
    expect(meetsLiquidar(s, 0)).toBe(true);
  });

  it('as 4 obrigatórias precisam ser naturais: Coringa não conta', () => {
    expect(isPerfeito([...hand('E', [5, 10, 20, 100, 200, 500]), c('E', 'X')])).toBe(false);
    expect(isPerfeito(perfeito)).toBe(true);
  });

  it('bônus por tamanho: 7 não rende, 8 a 11 sim, Fundo não', () => {
    expect(sizeBonus(perfeito)).toBe(0);
    expect(sizeBonus([...perfeito, c('E', 1000)])).toBe(20);
    expect(sizeBonus([...perfeito, c('E', 1000), c('E', 1)])).toBe(40);
    expect(sizeBonus([...perfeito, c('E', 1000), c('E', 1), c('E', 2)])).toBe(70);
    expect(sizeBonus([...perfeito, c('E', 1000), c('E', 1), c('E', 2), c('E', 'X')])).toBe(100);
    expect(sizeBonus([...hand('E', [5, 10, 100, 200, 500, 1000]), c('E', 'X'), c('E', 1)])).toBe(0);
  });

  const fim = (s: GameState) => {
    s.dividends.forEach((d) => (d.taken = true));
    s.capitalized = [true, true];
    s.hands[0] = hand('R', [5]);
    s.phase = 'play';
    return (applyAction(s, { type: 'discard', cardId: 'R5-0' }) as { state: GameState }).state.roundResult;
  };

  it('Carteira: Completo na moeda rende 50, só Fundo 25, nada 0; bônus de tamanho entra no total', () => {
    const s = base();
    s.carteira = ['E', 'R'];
    s.melds.push({ id: 1, team: 0, suit: 'E', cards: [...perfeito, c('E', 1000)] });
    s.melds.push({ id: 2, team: 0, suit: 'D', cards: naoPerfeito });
    const r = fim(s)!;
    expect(r.teams[0]!.carteira).toBe(50);
    expect(r.teams[0]!.sizeBonus).toBe(20);
    expect(r.teams[0]!.carteiraSuit).toBe('E');
    expect(r.teams[1]!.carteira).toBe(0);
    const s2 = base();
    s2.carteira = ['L', 'R'];
    s2.melds.push({ id: 1, team: 0, suit: 'L', cards: [...hand('L', [5, 10, 100, 200, 500, 1000]), c('L', 'X')] });
    s2.melds.push({ id: 2, team: 0, suit: 'E', cards: perfeito });
    s2.melds.push({ id: 3, team: 0, suit: 'R', cards: hand('R', [5, 10, 20, 100, 200, 500, 1000]) }); // 2 jogadores exige 2 Completos
    expect(fim(s2)!.teams[0]!.carteira).toBe(25);
  });

  it('a Carteira do adversário não aparece na visão pública', () => {
    const s = base();
    s.carteira = ['E', 'R'];
    expect(publicView(s, 0).carteira).toBe('E');
    expect(publicView(s, 1).carteira).toBe('R');
    expect(Array.isArray(publicView(s, 0).carteira)).toBe(false); // só a do próprio time, nunca a lista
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

describe('fim de jogo e quem começa', () => {
  it('pontos de fim de jogo por modo', () => {
    expect([2, 3, 4].map((n) => targetFor(n as 2 | 3 | 4, false))).toEqual([1000, 800, 650]);
    expect(targetFor(4, true)).toBe(1500);
    expect(defaultConfig(2).maxRounds).toBe(4);
  });

  it('a 1ª rodada começa com jogador sorteado, sempre dentro dos assentos', () => {
    const starters = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) starters.add(sortedNewGame(defaultConfig(3), seed).current);
    expect([...starters].sort()).toEqual([0, 1, 2]);
    const s = sortedNewGame(defaultConfig(4), 9);
    expect(s.current).toBe(s.starter);
  });

  it('próxima rodada: começa quem está perdendo', () => {
    expect(nextStarter(defaultConfig(3), [300, 100, 200], 0)).toBe(1);
    expect(nextStarter(defaultConfig(4), [300, 200, 100, 150], 0)).toBe(2);
  });

  it('empate entre dois: começa quem não começou a rodada anterior', () => {
    expect(nextStarter(defaultConfig(3), [100, 100, 300], 0)).toBe(1);
    expect(nextStarter(defaultConfig(3), [100, 100, 300], 1)).toBe(0);
    expect(nextStarter(defaultConfig(2), [200, 200], 0)).toBe(1);
  });

  it('empate triplo: o jogador à esquerda de quem começou a anterior', () => {
    expect(nextStarter(defaultConfig(4), [100, 100, 100, 400], 0)).toBe(1);
    expect(nextStarter(defaultConfig(4), [100, 100, 100, 400], 1)).toBe(2);
    expect(nextStarter(defaultConfig(4), [400, 100, 100, 100], 3)).toBe(1); // pula o líder
  });

  it('em dupla, começa o parceiro do time perdedor mais à esquerda de quem começou', () => {
    const cfg = defaultConfig(4, true);
    expect(nextStarter(cfg, [500, 100], 0)).toBe(1);
    expect(nextStarter(cfg, [500, 100], 1)).toBe(3);
    expect(nextStarter(cfg, [100, 500], 0)).toBe(2);
  });

  const jogar = (s: GameState): GameState => {
    let g = s;
    while (g.phase === 'draw' || g.phase === 'play') {
      const r = applyAction(g, botAction(g, 'medio'));
      if (!r.ok) throw new Error(r.error);
      g = r.state;
    }
    return g;
  };

  it('acaba ao atingir os pontos do modo, já na 1ª rodada se for o caso', () => {
    const s = jogar(sortedNewGame({ ...defaultConfig(2), target: 1 }, 4));
    expect(s.phase === 'gameOver' || s.scores[0] === s.scores[1]).toBe(true);
    expect(s.round).toBe(0);
  });

  it('acaba ao fim da 4ª rodada, vence quem tem mais pontos', () => {
    let s = sortedNewGame({ ...defaultConfig(3), target: 1e9 }, 7);
    for (let r = 0; r < 3; r++) {
      s = jogar(s);
      expect(s.phase).toBe('roundOver');
      s = nextRound(s);
    }
    s = jogar(s);
    expect(s.round).toBe(3);
    const best = Math.max(...s.scores);
    if (s.scores.filter((v) => v === best).length === 1) {
      expect(s.phase).toBe('gameOver');
      expect(s.scores[s.winner!]).toBe(best);
    } else {
      expect(s.phase).toBe('roundOver'); // empate no topo: mais uma rodada
    }
  });

  it('a rodada seguinte começa com o time que perdia', () => {
    let s = sortedNewGame({ ...defaultConfig(3), target: 1e9 }, 11);
    s = jogar(s);
    const min = Math.min(...s.scores);
    const n = nextRound(s);
    expect(n.scores).toEqual(s.scores);
    if (s.scores.filter((v) => v === min).length === 1) expect(n.starter).toBe(s.scores.indexOf(min));
  });
});
