import type { Card, Suit, Value } from './types';

export const SUITS: Suit[] = ['R', 'D', 'E', 'L', 'Y'];
export const VALUES: Value[] = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
export const MANDATORY: ReadonlySet<number> = new Set([5, 10, 20, 50]);
export const TAX_PENALTY = [0, -5, -15, -30, -50, -75] as const;
export const TAX_THRESHOLD = 14;
/** Bônus por tamanho de um Completo (número de cartas). O máximo é 11: 10 valores e o Coringa. */
export const SIZE_BONUS: Readonly<Record<number, number>> = { 8: 20, 9: 40, 10: 70, 11: 100 };
/** Carteira secreta: bônus se o time tiver Completo (ou só Fundo) na moeda sorteada. */
export const CARTEIRA_COMPLETO = 50;
export const CARTEIRA_FUNDO = 25;

/** 5 moedas x (10 valores + Coringa) x 2 cópias = 110 cartas. */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  for (const suit of SUITS) {
    for (let copy = 0; copy < 2; copy++) {
      for (const value of VALUES) cards.push({ id: `${suit}${value}-${copy}`, suit, value });
      cards.push({ id: `${suit}X-${copy}`, suit, value: 'X' });
    }
  }
  return cards;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const isCoringa = (c: Card): boolean => c.value === 'X';
export const isMandatory = (c: Card): boolean => typeof c.value === 'number' && MANDATORY.has(c.value);
