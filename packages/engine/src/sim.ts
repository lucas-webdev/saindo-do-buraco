import { applyAction, botAction, defaultConfig, newGame, nextRound, teamOf } from './index';
import type { BotLevel, Config, GameState } from './index';

export interface RoundStats {
  turns: number;
  liquidated: boolean;
  taxHits: number;
  notCapitalized: number;
  completos: number;
  fundos: number;
}

export function playRound(start: GameState, maxTurns = 3000, levels: BotLevel[] = []): { state: GameState; stats: RoundStats } {
  let s = start;
  let actions = 0;
  let turns = 0;
  while (s.phase === 'draw' || s.phase === 'play') {
    if (++actions > maxTurns * 8) throw new Error('Rodada não terminou');
    const a = botAction(s, levels[s.current] ?? 'facil');
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(`Bot gerou ação inválida: ${JSON.stringify(a)} => ${r.error}`);
    if (a.type === 'discard') turns++;
    s = r.state;
  }
  const res = s.roundResult!;
  return {
    state: s,
    stats: {
      turns,
      liquidated: res.reason === 'liquidar',
      taxHits: s.tax.reduce((n, t) => n + (t > 0 ? 1 : 0), 0),
      notCapitalized: s.capitalized.filter((c) => !c).length,
      completos: res.teams.reduce((n, t) => n + t.completos, 0),
      fundos: res.teams.reduce((n, t) => n + t.fundos, 0),
    },
  };
}

/** Duelo de níveis: cada jogo alterna quem senta nos lugares pares. Retorna % de vitórias do Médio. */
export function headToHead(cfg: Config, games: number) {
  let medioWins = 0, ties = 0, medioPoints = 0, facilPoints = 0, decided = 0;
  for (let g = 0; g < games; g++) {
    const medioSeatParity = g % 2;
    const levels: BotLevel[] = Array.from({ length: cfg.players }, (_, p) =>
      teamOf(cfg, p) % 2 === medioSeatParity ? 'medio' : 'facil');
    let s = newGame(cfg, 5000 + g);
    for (let i = 0; i < 40; i++) {
      s = playRound(s, 3000, levels).state;
      if (s.phase === 'gameOver') break;
      s = nextRound(s);
    }
    if (s.phase !== 'gameOver') continue;
    decided++;
    if (s.winner === null) { ties++; continue; }
    const winnerLevel = levels.find((_, p) => teamOf(cfg, p) === s.winner)!;
    if (winnerLevel === 'medio') medioWins++;
    s.scores.forEach((v, t) => {
      const lvl = levels.find((_, p) => teamOf(cfg, p) === t)!;
      if (lvl === 'medio') medioPoints += v; else facilPoints += v;
    });
  }
  return { decided, medioWinPct: (100 * medioWins) / Math.max(1, decided - ties), ties, medioPoints: medioPoints / decided, facilPoints: facilPoints / decided };
}

export function simulate(cfg: Config, games: number) {
  const rounds: RoundStats[] = [];
  let gameRounds = 0;
  for (let g = 0; g < games; g++) {
    let s = newGame(cfg, 1000 + g);
    for (let i = 0; i < 40; i++) {
      const r = playRound(s);
      rounds.push(r.stats);
      s = r.state;
      gameRounds++;
      if (s.phase === 'gameOver') break;
      s = nextRound(s);
    }
  }
  const avg = (f: (r: RoundStats) => number) => rounds.reduce((n, r) => n + f(r), 0) / rounds.length;
  return {
    rounds: rounds.length,
    roundsPerGame: gameRounds / games,
    avgTurns: avg((r) => r.turns),
    liquidatedPct: (100 * avg((r) => (r.liquidated ? 1 : 0))),
    avgPlayersWithTax: avg((r) => r.taxHits),
    avgTeamsWithoutDividend: avg((r) => r.notCapitalized),
    avgCompletos: avg((r) => r.completos),
    avgFundos: avg((r) => r.fundos),
  };
}

const isMain = process.argv[1]?.endsWith('sim.ts');
if (isMain) {
  const modes: [string, Config][] = [
    ['2 jogadores', defaultConfig(2)],
    ['3 jogadores', defaultConfig(3)],
    ['4 individual', defaultConfig(4)],
    ['4 em dupla', defaultConfig(4, true)],
  ];
  for (const [name, cfg] of modes) console.log(name, simulate(cfg, 100));
  for (const [name, cfg] of modes) console.log('Médio vs Fácil,', name, headToHead(cfg, 100));
}
