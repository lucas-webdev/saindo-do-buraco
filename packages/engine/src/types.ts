export type Suit = 'R' | 'D' | 'E' | 'L'; // Real, Dólar, Euro, Libra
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
  target: number;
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
  deck: Card[];
  markets: [Card[], Card[]];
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
  /** Mercado em que o descarte é obrigatório (após Lixar tudo) */
  forcedMarket: 0 | 1 | null;
  nextMeldId: number;
  /** pontuação acumulada por time */
  scores: number[];
  roundResult: RoundResult | null;
  winner: number | null;
}

export type Action =
  | { type: 'drawDeck' }
  | { type: 'takeTop'; market: 0 | 1 }
  | { type: 'takeAll'; market: 0 | 1 }
  | { type: 'meld'; cardIds: string[] }
  | { type: 'add'; meldId: number; cardIds: string[] }
  | { type: 'discard'; cardId: string; market: 0 | 1 };

export type Result = { ok: true; state: GameState } | { ok: false; error: string };
