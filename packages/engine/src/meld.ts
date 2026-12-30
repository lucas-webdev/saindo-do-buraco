import type { Card, Suit } from './types';
import { SIZE_BONUS, isCoringa, isMandatory } from './deck';

export type CardsCheck = { ok: true; suit: Suit } | { ok: false; error: string };

/**
 * Um jogo: mesmo naipe, valores sem repetir, no máximo 1 Coringa.
 * O Coringa só vale na própria moeda: o Coringa do Real só entra em jogos de Real, e assim por diante.
 */
export function checkCards(cards: Card[]): CardsCheck {
  const naturals = cards.filter((c) => !isCoringa(c));
  if (cards.length - naturals.length > 1) return { ok: false, error: 'Só pode haver 1 Coringa por jogo' };
  if (naturals.length === 0) return { ok: false, error: 'Um jogo precisa de ao menos 1 carta natural' };
  const suit = naturals[0]!.suit;
  if (naturals.some((c) => c.suit !== suit)) return { ok: false, error: 'Todas as cartas devem ser do mesmo naipe' };
  if (cards.some((c) => isCoringa(c) && c.suit !== suit)) return { ok: false, error: 'O Coringa só pode ser usado na própria moeda' };
  const values = new Set(naturals.map((c) => c.value));
  if (values.size !== naturals.length) return { ok: false, error: 'Não pode repetir valor no mesmo jogo' };
  return { ok: true, suit };
}

export type MeldKind = 'completo' | 'fundo' | 'none';

/**
 * Completo: 7+ cartas e ao menos 3 obrigatórias naturais (Coringa pode ser carta livre).
 * Fundo Emergencial: 7+ cartas, exatamente 2 obrigatórias naturais e o Coringa no lugar da ausente.
 */
export function classify(cards: Card[]): MeldKind {
  if (cards.length < 7) return 'none';
  const obrig = cards.filter(isMandatory).length;
  const hasX = cards.some(isCoringa);
  if (obrig >= 3) return 'completo';
  if (obrig === 2 && hasX) return 'fundo';
  return 'none';
}

/** Completo perfeito: Completo com as 4 obrigatórias naturais (5, 10, 20 e 50). Libera o Liquidar. */
export function isPerfeito(cards: Card[]): boolean {
  return classify(cards) === 'completo' && cards.filter(isMandatory).length >= 4;
}

/** Bônus por tamanho: só Completos com 8 ou mais cartas. */
export function sizeBonus(cards: Card[]): number {
  if (classify(cards) !== 'completo') return 0;
  return SIZE_BONUS[Math.min(cards.length, 11)] ?? 0;
}

export function hasMandatoryOrCoringa(cards: Card[]): boolean {
  return cards.some((c) => isCoringa(c) || isMandatory(c));
}
