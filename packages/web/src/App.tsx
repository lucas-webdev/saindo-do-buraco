import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  applyAction, botAction, type BotLevel, classify, defaultConfig, isMandatory, isPerfeito, liquidarRule, newGame, nextRound, sizeBonus, teamCount, teamOf,
  TAX_PENALTY, TAX_THRESHOLD,
} from '@saindo/engine';
import type { Action, Card, Config, GameState, Meld } from '@saindo/engine';

const HUMAN = 0;
const SUIT_ORDER = { R: 0, D: 1, E: 2, L: 3, Y: 4 } as const;
const SUIT_NAME = { R: 'Real', D: 'Dólar', E: 'Euro', L: 'Libra', Y: 'Iene' } as const;
const img = (name: string) => `${import.meta.env.BASE_URL}cards/${name}.webp`;
const cardImg = (c: Card) => img(c.value === 'X' ? `X${c.suit}` : `${c.suit}${c.value}`);
const cardLabel = (c: Card) => `${c.value === 'X' ? 'Coringa' : c.value} ${SUIT_NAME[c.suit]}`;
const sortHand = (cards: Card[]) =>
  cards.slice().sort((a, b) => {
    if (a.suit !== b.suit) return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    const av = a.value === 'X' ? 99999 : a.value;
    const bv = b.value === 'X' ? 99999 : b.value;
    return av - bv;
  });

function playerName(cfg: Config, p: number) {
  return p === HUMAN ? 'Você' : `Bot ${p}`;
}
// cores por jogador (evitam confusão com as cores dos naipes)
const PLAYER_COLORS = [
  { name: 'branco', fill: '#f5f5f0', stroke: '#9a9a90', tint: '245,245,240' },
  { name: 'preto', fill: '#1d1d1f', stroke: '#8a8a8f', tint: '20,20,22' },
  { name: 'marrom', fill: '#8b5a2b', stroke: '#d2a679', tint: '139,90,43' },
  { name: 'cinza', fill: '#8e9399', stroke: '#d5d8dc', tint: '142,147,153' },
] as const;
const colorOfPlayer = (p: number) => PLAYER_COLORS[p % PLAYER_COLORS.length]!;
const colorOfTeam = (cfg: Config, t: number) =>
  colorOfPlayer(Array.from({ length: cfg.players }, (_, p) => p).find((p) => teamOf(cfg, p) === t) ?? 0);

function Meeple({ color, size = 18 }: { color: { fill: string; stroke: string; name: string }; size?: number }) {
  return (
    <svg className="meeple" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={`Cor ${color.name}`}>
      <title>{`Cor ${color.name}`}</title>
      <circle cx="12" cy="5.6" r="3.6" fill={color.fill} stroke={color.stroke} strokeWidth="1.2" />
      <path d="M12 10C9 10 7.5 10.8 5 11 2.8 11.2 2 12.2 2 13.3c0 1.2 1 1.9 2.8 2.5 1.5.5 2.5.9 2 2.2L5 21.5h5L12 19l2 2.5h5l-1.8-3.5c-.5-1.3.5-1.7 2-2.2 1.8-.6 2.8-1.3 2.8-2.5 0-1.1-.8-2.1-3-2.3C16.5 10.8 15 10 12 10z"
        fill={color.fill} stroke={color.stroke} strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

function teamName(cfg: Config, t: number) {
  const members = Array.from({ length: cfg.players }, (_, p) => p).filter((p) => teamOf(cfg, p) === t);
  return members.map((p) => playerName(cfg, p)).join(' + ');
}

function describe(a: Action, who: string): string {
  switch (a.type) {
    case 'drawDeck': return `${who} comprou do monte`;
    case 'takeTop': return `${who} lixou 1 do Mercado`;
    case 'takeAll': return `${who} lixou o Mercado inteiro`;
    case 'meld': return `${who} abriu um jogo`;
    case 'add': return `${who} adicionou a um jogo`;
    case 'discard': return `${who} descartou no Mercado`;
  }
}

function CardView({
  card, selected, onClick, small, hint,
}: { card: Card; selected?: boolean; onClick?: () => void; small?: boolean; hint?: boolean }) {
  return (
    <img
      className={`card${small ? ' small' : ''}${selected ? ' selected' : ''}${hint ? ' hint' : ''}${onClick ? ' clickable' : ''}`}
      src={cardImg(card)} alt={cardLabel(card)} title={cardLabel(card)} draggable={false} onClick={onClick}
    />
  );
}

const SUIT_SYM = { R: 'R$', D: '$', E: '€', L: '£', Y: '¥' } as const;

const MARKET_ROW_AT = 10; // acima disso o Mercado passa a ser mostrado em linhas
const MARKET_ROW_LEN = 10;

function BagIcon({ sym }: { sym: string }) {
  return (
    <svg className="bag" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.5 5.5c-.8-2 .3-3 1.7-2.6.8.2 1.2.8 1.8.8s1-.6 1.8-.8c1.4-.4 2.5.6 1.7 2.6z" fill="currentColor"/>
      <path d="M8 7.5C3.5 10.5 2.5 15 4.5 18.3c2 3 13 3 15 0 2-3.3 1-7.8-3.5-10.8z" fill="currentColor"/>
      <text x="12" y={sym.length > 1 ? 16.2 : 16.8} textAnchor="middle" fontSize={sym.length > 1 ? 8 : 10.5} fontWeight="800"
        fill="#fff" stroke="#0007" strokeWidth="1.1" paintOrder="stroke" fontFamily="inherit">{sym}</text>
    </svg>
  );
}

// carta compacta, padronizada: símbolo da moeda, valor e estrela (e o saco nos jogos)
function MiniCard({ card, variant, onClick, top }: { card: Card; variant: 'row' | 'stack'; onClick?: () => void; top?: boolean }) {
  const star = isMandatory(card);
  const sym = SUIT_SYM[card.suit];
  const val = card.value === 'X' ? 'X' : card.value;
  return (
    <div className={`mini ${variant} s-${card.suit}${top ? ' top' : ''}${onClick ? ' clickable' : ''}`}
      role="img" aria-label={cardLabel(card)} title={cardLabel(card)} onClick={onClick}>
      <BagIcon sym={sym} />
      <b className="mv">{val}</b>
      <i className="mst">{star ? '★' : ''}</i>
    </div>
  );
}

function MeldView({ meld, onClick, canAdd }: { meld: Meld; onClick?: () => void; canAdd: boolean }) {
  const kind = classify(meld.cards);
  const sorted = sortHand(meld.cards);
  return (
    <div className={`meld${canAdd ? ' droppable' : ''}`} onClick={onClick}>
      <div className="meld-tag">
        {SUIT_NAME[meld.suit]}
        {kind === 'completo' && <span className="badge gold">Completo +100</span>}
        {kind === 'fundo' && <span className="badge silver">Fundo +50</span>}
        {isPerfeito(meld.cards) && <span className="badge gold" title="Tem as 4 obrigatórias: libera o Liquidar">Perfeito</span>}
        {sizeBonus(meld.cards) > 0 && <span className="badge silver">+{sizeBonus(meld.cards)} tamanho</span>}
      </div>
      <div className="meld-cards">
        {sorted.map((c) => <MiniCard key={c.id} card={c} variant="stack" />)}
      </div>
    </div>
  );
}

function DividendView({ d, label }: { d: GameState['dividends'][number]; label: string }) {
  return (
    <div className={`dividend${d.taken ? ' taken' : ''}`}>
      <div className="pile-meta">Dividendo ({label})</div>
      {d.taken
        ? <div className="card empty">pego</div>
        : <div className="card back div"><span>Fechado</span><b>{d.cards.length}</b></div>}
    </div>
  );
}

const HUB_URL = '../';

function Setup({ onStart }: { onStart: (cfg: Config, level: BotLevel) => void }) {
  const [players, setPlayers] = useState<2 | 3 | 4>(2);
  const [level, setLevel] = useState<BotLevel>('medio');
  const [teams, setTeams] = useState(false);
  return (
    <div className="setup">
      <h1>Saindo do Buraco</h1>
      <p className="sub">Jogo de cartas inspirado em Buraco. Quatro rodadas para sair do buraco.</p>
      <div className="coins">
        {(['R', 'D', 'E', 'L'] as const).map((s) => <img key={s} src={img(`${s}100`)} alt={SUIT_NAME[s]} />)}
        <CardView card={{ id: 'Y100-0', suit: 'Y', value: 100 }} />
      </div>
      <h3>Jogadores</h3>
      <div className="choices">
        {([2, 3, 4] as const).map((n) => (
          <button key={n} className={players === n ? 'on' : ''} onClick={() => { setPlayers(n); if (n !== 4) setTeams(false); }}>
            {n} jogadores
          </button>
        ))}
      </div>
      {players === 4 && (
        <label className="check">
          <input type="checkbox" checked={teams} onChange={(e) => setTeams(e.target.checked)} />
          Em dupla (você e o Bot 2 contra Bot 1 e Bot 3)
        </label>
      )}
      <h3>Nível dos bots</h3>
      <div className="choices">
        {([['facil', 'Fácil'], ['medio', 'Médio']] as const).map(([k, label]) => (
          <button key={k} className={level === k ? 'on' : ''} onClick={() => setLevel(k)}>{label}</button>
        ))}
      </div>
      <button className="primary" onClick={() => onStart(defaultConfig(players, teams), level)}>Jogar contra bots</button>
      <details className="rules">
        <summary>Resumo das regras</summary>
        <ul>
          <li>Cada turno: comprar, jogar e descartar. Você pode comprar do monte, lixar 1 do Mercado (usar na hora) ou lixar a pilha toda.</li>
          <li>Abrir jogo: 3+ cartas da mesma moeda, valores diferentes. Na primeira vez de cada moeda, precisa de uma obrigatória (estrela) ou Coringa. O Coringa só vale na própria moeda.</li>
          <li>Investimento Completo: 7 cartas com 3+ obrigatórias (+100), com bônus de tamanho a partir de 8 cartas. Fundo Emergencial: 2 obrigatórias + Coringa (+50).</li>
          <li>Carteira secreta: você recebe uma moeda em segredo. Completo nela rende +50 e Fundo +25 no fim da rodada.</li>
          <li>Ficou sem cartas: pega o Dividendo (um monte fechado) e segue. Quando todos os Dividendos acabarem, liquida a rodada quem ficar sem cartas e cumprir o requisito do modo. 2 jogadores: Completo perfeito + 1 Completo. 3 jogadores: Completo perfeito + 1 Investimento. 4 individual: 1 Completo + 1 Investimento. 4 em dupla: Completo perfeito + 2 Investimentos.</li>
          <li>Fim de jogo: ao fim da rodada em que algum time chega a 1000 pontos (2 jogadores), 800 (3), 650 (4 individual) ou 1500 (4 em dupla), ou ao fim da 4ª rodada. Vence quem tiver mais pontos. A 1ª rodada começa com um jogador sorteado; as demais com quem estiver perdendo.</li>
          <li>Imposto: ficar com 14 ou mais cartas, ao lixar o Mercado inteiro ou ao terminar o turno, avança sua carta de Imposto (uma vez por turno).</li>
        </ul>
      </details>
    </div>
  );
}

/** Texto do requisito de Liquidar do modo, a partir da mesma regra que o motor usa. */
function liquidarText(cfg: Config): string {
  const r = liquidarRule(cfg);
  const first = r.perfeito ? '1 Completo perfeito' : '1 Completo';
  const moreCompletos = r.completos - 1;
  const moreOthers = r.investimentos - r.completos;
  const parts: string[] = [];
  if (moreCompletos > 0) parts.push(`${moreCompletos} Completo${moreCompletos > 1 ? 's' : ''}`);
  if (moreOthers > 0) parts.push(`${moreOthers} Investimento${moreOthers > 1 ? 's' : ''} (Completo ou Fundo)`);
  return parts.length ? `${first} e mais ${parts.join(' e ')}` : first;
}

function modeName(cfg: Config) {
  return cfg.players === 4 ? (cfg.teams ? '4 jogadores em dupla' : '4 jogadores individual') : `${cfg.players} jogadores`;
}

function HelpModal({ cfg, onClose }: { cfg: Config; onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal help" role="dialog" aria-modal="true" aria-label="Ajuda do jogo" onClick={(e) => e.stopPropagation()}>
        <button className="close" aria-label="Fechar ajuda" onClick={onClose}>×</button>
        <h2>Ajuda rápida</h2>

        <h3>Como acaba</h3>
        <ul className="plain">
          <li><b>Liquidar ({modeName(cfg)}):</b> com os Dividendos já usados, quem ficar sem cartas encerra a rodada se o time tiver {liquidarText(cfg)}. Vale +50.</li>
          <li><b>Monte acabou:</b> a rodada termina sem Liquidar.</li>
          <li><b>Fim de jogo:</b> ao fim da rodada em que algum time chega a {cfg.target} pontos ou mais ({modeName(cfg)}), ou ao fim da rodada {cfg.maxRounds}, o que vier primeiro. Vence quem tiver a maior pontuação. Empate no topo: joga mais uma rodada.</li>
        </ul>

        <h3>Quem começa a rodada</h3>
        <ul className="plain">
          <li>1ª rodada: um jogador sorteado.</li>
          <li>Demais rodadas: quem está perdendo. Em empate entre dois, começa quem não começou a anterior. Em empate triplo, o jogador à esquerda de quem começou a anterior. Em dupla, o parceiro do time perdedor mais à esquerda de quem começou.</li>
        </ul>

        <h3>Nomenclatura</h3>
        <dl>
          <dt>Moeda</dt><dd>O naipe da carta: Real, Dólar, Euro, Libra ou Iene.</dd>
          <dt>Obrigatórias</dt><dd>As cartas 5, 10, 20 e 50 (marcadas com estrela). Abrir uma moeda pela primeira vez exige uma delas ou um Coringa.</dd>
          <dt>Coringa</dt><dd>Vale só na própria moeda e no máximo 1 por jogo.</dd>
          <dt>Jogo</dt><dd>3 ou mais cartas da mesma moeda, sem valor repetido.</dd>
          <dt>Investimento Completo</dt><dd>Jogo de 7+ cartas com 3+ obrigatórias. Vale +100.</dd>
          <dt>Completo perfeito</dt><dd>Completo com as 4 obrigatórias naturais (5, 10, 20 e 50). O Coringa não conta.</dd>
          <dt>Fundo Emergencial</dt><dd>Jogo de 7+ cartas com exatamente 2 obrigatórias e o Coringa. Vale +50. Ao receber a obrigatória que falta, vira Completo.</dd>
          <dt>Bônus de tamanho</dt><dd>Só no Completo: 8 cartas +20, 9 +40, 10 +70, 11 +100.</dd>
          <dt>Carteira</dt><dd>Moeda secreta do seu time. No fim da rodada: Completo nela +50, só Fundo +25.</dd>
          <dt>Mercado</dt><dd>A pilha de descarte. <b>Lixar 1</b> pega o topo (precisa usar na hora). <b>Lixar tudo</b> pega a pilha inteira.</dd>
          <dt>Dividendo</dt><dd>Monte fechado de 10 cartas. Quem fica sem cartas <b>Capitaliza</b>: pega um Dividendo e segue jogando. Sem Dividendo: −25.</dd>
          <dt>Imposto</dt><dd>Ficar com {TAX_THRESHOLD} ou mais cartas, ao lixar tudo ou ao terminar o turno, avança sua carta (0, −5, −15, −30, −50, −75).</dd>
        </dl>

        <h3>Pontuação da rodada</h3>
        <p className="sub">Completo +100 · Fundo +50 · carta na mesa +5 · bônus de tamanho · Carteira · Liquidar +50 · carta na mão −5 · sem Dividendo −25 · Imposto.</p>
      </div>
    </div>
  );
}

function RoundSummary({ s, onNext, onQuit, onClose }: { s: GameState; onNext: () => void; onQuit: () => void; onClose: () => void }) {
  const r = s.roundResult!;
  const cfg = s.config;
  const over = s.phase === 'gameOver';
  return (
    <div className="overlay">
      <div className="modal">
        {over && <button className="close" aria-label="Fechar placar" title="Fechar para ver a mesa" onClick={onClose}>×</button>}
        <h2>{over ? (s.winner === null ? 'Empate' : `Fim de jogo: ${teamName(cfg, s.winner)} venceu`) : 'Fim da rodada'}</h2>
        <p className="sub">
          {r.reason === 'liquidar' ? `${teamName(cfg, r.liquidatedBy!)} liquidou a rodada.` : 'O monte acabou.'}
        </p>
        <table>
          <thead>
            <tr><th></th>{r.teams.map((_, t) => <th key={t}>{teamName(cfg, t)}</th>)}</tr>
          </thead>
          <tbody>
            {([
              ['Investimentos', (x: typeof r.teams[number]) => x.investimentos],
              ['Cartas na mesa', (x: typeof r.teams[number]) => x.tableCardsPoints],
              ['Bônus de tamanho', (x: typeof r.teams[number]) => x.sizeBonus],
              ['Carteira', (x: typeof r.teams[number]) => `${x.carteira} (${SUIT_NAME[x.carteiraSuit]})`],
              ['Liquidar', (x: typeof r.teams[number]) => x.liquidar],
              ['Sem Dividendo', (x: typeof r.teams[number]) => x.noDividend],
              ['Cartas na mão', (x: typeof r.teams[number]) => x.handPenalty],
              ['Imposto', (x: typeof r.teams[number]) => x.tax],
              ['Total da rodada', (x: typeof r.teams[number]) => x.total],
            ] as const).map(([label, f]) => (
              <tr key={label} className={label === 'Total da rodada' ? 'total' : ''}>
                <td>{label}</td>{r.teams.map((x, t) => <td key={t}>{f(x)}</td>)}
              </tr>
            ))}
            <tr className="total"><td>Placar geral</td>{s.scores.map((v, t) => <td key={t}>{v}</td>)}</tr>
          </tbody>
        </table>
        <div className="row">
          {!over && <button className="primary" onClick={onNext}>Próxima rodada</button>}
          <button onClick={onQuit}>{over ? 'Novo jogo' : 'Abandonar'}</button>
          {over && <a className="btn" href={HUB_URL}>Sair</a>}
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [botLevel, setBotLevel] = useState<BotLevel>('medio');
  const [state, setState] = useState<GameState | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [drawn, setDrawn] = useState<string[]>([]); // cartas que vieram da compra deste turno

  const start = (c: Config, level: BotLevel) => {
    setCfg(c);
    setBotLevel(level);
    setState(newGame(c, Math.floor(Math.random() * 1e9)));
    setSelected([]); setLog([]); setMsg(''); setError(''); setSummaryOpen(true);
  };

  const run = useCallback((a: Action) => {
    setState((cur) => {
      if (!cur) return cur;
      const who = playerName(cur.config, cur.current);
      const r = applyAction(cur, a);
      if (!r.ok) {
        if (cur.current === HUMAN) setError(r.error);
        else console.error('Ação de bot inválida', a, r.error);
        return cur;
      }
      setError('');
      setLog((l) => [describe(a, who), ...l].slice(0, 6));
      if (cur.current === HUMAN && (a.type === 'drawDeck' || a.type === 'takeAll' || a.type === 'takeTop')) {
        const before = new Set(cur.hands[HUMAN]!.map((c) => c.id));
        setDrawn(r.state.hands[HUMAN]!.filter((c) => !before.has(c.id)).map((c) => c.id));
      }
      return r.state;
    });
  }, []);

  // turno dos bots
  useEffect(() => {
    if (!state || state.current === HUMAN) return;
    if (state.phase !== 'draw' && state.phase !== 'play') return;
    const t = setTimeout(() => run(botAction(state, botLevel)), 650);
    return () => clearTimeout(t);
  }, [state, run, botLevel]);

  const handView = useMemo(() => (state ? sortHand(state.hands[HUMAN]!) : []), [state]);

  // o destaque das cartas compradas vale só durante o turno do jogador
  useEffect(() => {
    if (state && (state.current !== HUMAN || state.phase === 'draw')) setDrawn((d) => (d.length ? [] : d));
  }, [state]);

  // limpa seleção de cartas que saíram da mão
  useEffect(() => {
    if (!state) return;
    const ids = new Set(state.hands[HUMAN]!.map((c) => c.id));
    setSelected((sel) => (sel.every((id) => ids.has(id)) ? sel : sel.filter((id) => ids.has(id))));
  }, [state]);

  if (!cfg || !state) return <Setup onStart={start} />;

  const s = state;
  const myTurn = s.current === HUMAN && (s.phase === 'draw' || s.phase === 'play');
  const myTeam = teamOf(s.config, HUMAN);
  const nTeams = teamCount(s.config);
  const toggle = (id: string) => setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  const hintText = !myTurn
    ? 'Aguarde a jogada.'
    : s.phase === 'draw'
      ? 'Compre do monte, lixe 1 carta ou lixe o Mercado inteiro.'
      : s.mustUse
        ? 'Use a carta destacada (do Mercado) na sua primeira jogada.'
        : 'Selecione cartas para abrir um jogo ou adicionar a um jogo seu. Depois descarte 1 carta.';
  const handCount = s.hands[HUMAN]!.length;
  // só os jogos que aceitam a seleção atual ficam destacados
  const accepting = new Set<number>();
  if (myTurn && s.phase === 'play' && selected.length > 0) {
    for (const m of s.melds) {
      if (m.team === myTeam && applyAction(s, { type: 'add', meldId: m.id, cardIds: selected }).ok) accepting.add(m.id);
    }
  }

  const discard = () => {
    if (selected.length !== 1) { setError('Selecione exatamente 1 carta para descartar'); return; }
    run({ type: 'discard', cardId: selected[0]! });
  };

  return (
    <div className="table">
      <header className="bar">
        <strong>Saindo do Buraco</strong>
        <span>Rodada {s.round + 1}/{s.config.maxRounds}</span>
        <div className="scores">
          {s.scores.map((v, t) => (
            <span key={t} className={t === myTeam ? 'me' : ''}><Meeple color={colorOfTeam(s.config, t)} size={14} /> {teamName(s.config, t)}: <b>{v}</b></span>
          ))}
          <span className="goal">meta {s.config.target}</span>
        </div>
        <button className="help-btn" aria-label="Abrir ajuda" title="Ajuda: nomenclatura e fim de jogo" onClick={() => setHelpOpen(true)}>?</button>
        {s.phase === 'gameOver'
          ? <a className="btn ghost" href={HUB_URL}>Página inicial</a>
          : <button className="ghost" onClick={() => { if (confirm('Abandonar a partida?')) { setCfg(null); setState(null); } }}>Sair</button>}
      </header>

      <section className={`turn-banner${myTurn ? ' mine' : ''}`} style={{ ['--pc' as string]: colorOfPlayer(s.current).tint }}>
        <Meeple color={colorOfPlayer(s.current)} size={26} />
        <div className="tb-text">
          <b>{myTurn ? 'Sua vez' : `Vez de ${playerName(s.config, s.current)}`}</b>
          <span>{hintText}</span>
          {error && <span className="error">{error}</span>}
          {msg && <span>{msg}</span>}
        </div>
      </section>

      <section className="opponents">
        {Array.from({ length: s.config.players }, (_, p) => p).filter((p) => p !== HUMAN).map((p) => (
          <div key={p} className={`opp${s.current === p ? ' active' : ''}`}>
            <div className="name"><Meeple color={colorOfPlayer(p)} size={18} /> {playerName(s.config, p)}{teamCount(s.config) < s.config.players && teamOf(s.config, p) === myTeam ? ' (parceiro)' : ''}</div>
            <div>{s.hands[p]!.length} cartas</div>
            <div className="mini">
              <img src={img(`tax${s.tax[p]}`)} alt="Imposto" title={`Imposto: ${TAX_PENALTY[s.tax[p]!]}`} />
              <span>{s.capitalized[teamOf(s.config, p)] ? 'Capitalizou' : ''}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="center">
        <div className="pile">
          <div className={`card back${myTurn && s.phase === 'draw' ? ' clickable' : ''}`}
            onClick={() => myTurn && s.phase === 'draw' && run({ type: 'drawDeck' })}>
            <span>Monte</span><b>{s.deck.length}</b>
          </div>
        </div>
        <div className={`pile market${s.market.length > MARKET_ROW_AT ? ' wide' : ''}`}>
          {s.market.length > MARKET_ROW_AT
            ? (
              // muitas cartas: linhas laterais como nos jogos, na ordem em que foram jogadas; o topo é a última carta
              <div className="mrows">
                {Array.from({ length: Math.ceil(s.market.length / MARKET_ROW_LEN) }, (_, r) => (
                  <div className="mrow" key={r}>
                    {s.market.slice(r * MARKET_ROW_LEN, (r + 1) * MARKET_ROW_LEN).map((c) => {
                      const top = c.id === s.market[s.market.length - 1]!.id;
                      return (
                        <MiniCard key={c.id} card={c} variant="stack" top={top}
                          onClick={top && myTurn && s.phase === 'draw' ? () => run({ type: 'takeTop' }) : undefined} />
                      );
                    })}
                  </div>
                ))}
              </div>
            )
            : s.market.length > 0
            ? (
              // poucas cartas: pilha vertical, e a última (o topo) aparece inteira
              <div className="mstack" >
                {s.market.map((c, i) => {
                  const top = i === s.market.length - 1;
                  return top
                    ? <CardView key={c.id} card={c} small
                        onClick={myTurn && s.phase === 'draw' ? () => run({ type: 'takeTop' }) : undefined} />
                    : <MiniCard key={c.id} card={c} variant="row" />;
                })}
              </div>
            )
            : <div className="card empty">vazio</div>}
          <div className="pile-meta">Mercado ({s.market.length})</div>
          {myTurn && s.phase === 'draw' && s.market.length > 0 && (
            <button className="tiny" onClick={() => run({ type: 'takeAll' })}
              title={s.hands[HUMAN]!.length + s.market.length >= TAX_THRESHOLD ? 'Sua mão ficaria com o limite de Imposto estourado' : undefined}>
              Lixar tudo{s.hands[HUMAN]!.length + s.market.length >= TAX_THRESHOLD ? ' (Imposto)' : ''}
            </button>
          )}
          {myTurn && s.phase === 'play' && !s.mustUse && (
            <button className="tiny" onClick={() => discard()}>Descartar aqui</button>
          )}
        </div>
        {s.dividends.map((d, i) => (
          <DividendView key={i} d={d}
            label={d.owner === null ? 'compartilhado' : teamName(s.config, d.owner)} />
        ))}
      </section>

      {s.phase === 'gameOver' && !summaryOpen && (
        <section className="endbar">
          <strong>{s.winner === null ? 'Empate' : `Fim de jogo: ${teamName(s.config, s.winner)} venceu`}</strong>
          <button onClick={() => setSummaryOpen(true)}>Ver placar</button>
          <button onClick={() => { setCfg(null); setState(null); }}>Novo jogo</button>
          <a className="btn primary" href={HUB_URL}>Voltar à página inicial</a>
        </section>
      )}

      <section className="melds">
        {Array.from({ length: nTeams }, (_, t) => t).map((t) => (
          <div key={t} className={`team-melds${s.current !== undefined && teamOf(s.config, s.current) === t ? ' turn' : ''}`}
            style={{ ['--pc' as string]: colorOfTeam(s.config, t).tint, ['--pcs' as string]: colorOfTeam(s.config, t).stroke }}>
            <h4><Meeple color={colorOfTeam(s.config, t)} size={20} />{t === myTeam ? 'Seus jogos' : `Jogos de ${teamName(s.config, t)}`}</h4>
            {s.melds.filter((m) => m.team === t).length === 0 && <div className="none">nenhum jogo</div>}
            <div className="meld-list">
              {s.melds.filter((m) => m.team === t).map((m) => (
                <MeldView key={m.id} meld={m} canAdd={accepting.has(m.id)}
                  onClick={accepting.has(m.id) ? () => run({ type: 'add', meldId: m.id, cardIds: selected }) : undefined} />
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="status">
        <div className="log">{log.map((l, i) => <div key={i}>{l}</div>)}</div>
      </section>

      <section className="hand-area">
        <div className="hand-info">
          <div className="hand-texts">
            <span>Sua mão: {handCount} cartas</span>
            <span className="carteira">Carteira secreta: <b>{SUIT_NAME[s.carteira[myTeam]!]}</b> (Completo +50, Fundo +25)</span>
            {handCount >= TAX_THRESHOLD && <span className="warn">{TAX_THRESHOLD}+ cartas avança o Imposto</span>}
          </div>
          <div className={`tax-box${handCount >= TAX_THRESHOLD ? ' warn' : ''}`}>
            <img src={img(`tax${s.tax[HUMAN]}`)} alt={`Imposto: ${TAX_PENALTY[s.tax[HUMAN]!]}`} title={`Imposto: ${TAX_PENALTY[s.tax[HUMAN]!]}`} className="taxbig" />
            <span>Imposto</span>
          </div>
        </div>
        <div className="hand">
          {handView.map((c) => (
            <CardView key={c.id} card={c} selected={selected.includes(c.id)} hint={s.mustUse === c.id || drawn.includes(c.id)}
              onClick={myTurn && s.phase === 'play' ? () => toggle(c.id) : undefined} />
          ))}
        </div>
        <div className="actions">
          <button className="primary" disabled={!myTurn || s.phase !== 'play' || selected.length < 3}
            onClick={() => run({ type: 'meld', cardIds: selected })}>
            Abrir jogo ({selected.length})
          </button>
          <button disabled={selected.length === 0} onClick={() => setSelected([])}>Limpar seleção</button>
        </div>
      </section>

      {helpOpen && <HelpModal cfg={s.config} onClose={() => setHelpOpen(false)} />}

      {(s.phase === 'roundOver' || (s.phase === 'gameOver' && summaryOpen)) && s.roundResult && (
        <RoundSummary s={s}
          onNext={() => { setState(nextRound(s)); setSelected([]); setLog([]); setSummaryOpen(true); }}
          onQuit={() => { setCfg(null); setState(null); }}
          onClose={() => setSummaryOpen(false)} />
      )}
    </div>
  );
}
