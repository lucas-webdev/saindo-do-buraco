export type Suit = 'R' | 'D' | 'E' | 'L' | 'Y'; // Real, Dólar, Euro, Libra, Iene
export type Value = 1 | 2 | 5 | 10 | 20 | 50 | 100 | 200 | 500 | 1000;
export type CardValue = Value | 'X'; // X = Coringa

export interface Card {
  id: string;
  suit: Suit;
  value: CardValue;
}

export interface Config {
  players: 2 | 3 | 4;
  /** Só vale com 4 jogadores: jogadores 0 e 2 contra 1 e 3. */
  teams: boolean;
  /** pontos que encerram o jogo ao fim de uma rodada (varia por modo) */
  target: number;
  /** número máximo de rodadas: ao fim da última, vence quem tiver mais pontos */
  maxRounds: number;
  handSize: number;
}

export interface Meld {
  id: number;
  team: number;
  suit: Suit;
  cards: Card[];
}

export interface Dividend {
  /** null = compartilhado (o primeiro que Capitalizar pega). */
  owner: number | null;
  cards: Card[];
  taken: boolean;
}

export type Phase = 'draw' | 'play' | 'roundOver' | 'gameOver';

export interface TeamRoundScore {
  completos: number;
  fundos: number;
  investimentos: number;
  tableCards: number;
  tableCardsPoints: number;
  /** bônus por Completos com 8 ou mais cartas */
  sizeBonus: number;
  /** moeda da Carteira secreta do time e o bônus que ela rendeu */
  carteiraSuit: Suit;
  carteira: number;
  liquidar: number;
  noDividend: number;
  handCards: number;
  handPenalty: number;
  tax: number;
  total: number;
}

export interface RoundResult {
  liquidatedBy: number | null;
  reason: 'liquidar' | 'monteEsgotado';
  teams: TeamRoundScore[];
}

export interface GameState {
  config: Config;
  seed: number;
  round: number;
  /** jogador que começou esta rodada */
  starter: number;
  deck: Card[];
  /** o único Mercado (pilha de descarte) */
  market: Card[];
  /** Carteira secreta por time: moeda que rende bônus se virar Investimento */
  carteira: Suit[];
  hands: Card[][];
  melds: Meld[];
  dividends: Dividend[];
  /** por time: já Capitalizou nesta rodada */
  capitalized: boolean[];
  /** chaves "time:naipe" já abertas */
  opened: string[];
  /** nível da carta de Imposto por jogador (0 a 5) */
  tax: number[];
  current: number;
  phase: Phase;
  /** carta tirada do topo do Mercado que precisa ser usada na primeira jogada */
  mustUse: string | null;
  /** o Imposto já avançou neste turno (na pegada do Mercado): não avança de novo no descarte */
  taxedThisTurn: boolean;
  nextMeldId: number;
  /** pontuação acumulada por time */
  scores: number[];
  roundResult: RoundResult | null;
  winner: number | null;
}

export type Action =
  | { type: 'drawDeck' }
  | { type: 'takeTop' }
  | { type: 'takeAll' }
  | { type: 'meld'; cardIds: string[] }
  | { type: 'add'; meldId: number; cardIds: string[] }
  | { type: 'discard'; cardId: string };

export type Result = { ok: true; state: GameState } | { ok: false; error: string };
