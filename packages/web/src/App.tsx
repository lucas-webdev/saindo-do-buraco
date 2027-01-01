import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import NumberFlow from '@number-flow/react';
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
  { name: 'cinza', fill: '#5f646c', stroke: '#c3c8ce', tint: '95,100,108' },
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

const cx = (...p: Array<string | false | null | undefined>) => p.filter(Boolean).join(' ');

// variantes de botão (o estilo base de <button> fica no styles.css)
const BTN_PRIMARY = 'bg-gold text-[#2a2200] border-gold font-bold enabled:hover:bg-[#ffd36e]';
const BTN_GHOST = 'bg-transparent enabled:hover:bg-[#ffffff26]';
const BTN_TINY = 'px-2 py-[3px] text-[12px]';
const LINK_BASE = 'inline-flex items-center rounded-lg border px-[14px] py-2 no-underline';
const LINK_BTN = cx(LINK_BASE, 'border-[#ffffff33] bg-[#ffffff14] text-ink hover:bg-[#ffffff26]');
const LINK_GHOST = cx(LINK_BASE, 'border-[#ffffff33] bg-transparent text-ink hover:bg-[#ffffff26]');
const LINK_PRIMARY = cx(LINK_BASE, 'border-gold bg-gold font-bold text-[#2a2200] hover:bg-[#ffd36e]');

const MODAL = 'modal relative max-h-[90dvh] w-full max-w-[560px] overflow-auto rounded-[14px] border border-[#ffffff33] bg-[#12251e] p-5';
const CLOSE_BTN = 'absolute right-2 top-2 size-[34px] rounded-full !p-0 text-[22px] leading-none';
const TOTAL_ROW = 'font-extrabold text-gold';

const BADGE = 'rounded-full px-1.5 py-px text-[10px] font-bold';
const BADGE_GOLD = 'bg-gold text-[#2a2200]';
const BADGE_SILVER = 'bg-[#cfd8dc] text-[#1c2a30]';

const PILE = 'pile flex flex-col items-center gap-1 rounded-[10px] p-1.5';
// mão: uma linha com rolagem no desktop, várias linhas sem rolagem no celular
const HAND = 'hand flex min-h-[140px] gap-1.5 overflow-x-auto px-1 pb-1.5 pt-[18px] [&_.card]:flex-none '
  + 'max-[640px]:grid max-[640px]:min-h-0 max-[640px]:grid-cols-[repeat(auto-fill,minmax(54px,1fr))] max-[640px]:gap-x-1.5 max-[640px]:gap-y-5 '
  + 'max-[640px]:overflow-x-visible max-[640px]:px-0.5 max-[640px]:pb-1.5 max-[640px]:pt-5 '
  + 'max-[640px]:[&_.card]:w-full';

const NO_GROUPING = { useGrouping: false } as const;

/** Número que anima de um valor para outro (ex.: placar ao fim da rodada). */
function Points({ value }: { value: number }) {
  return <NumberFlow value={value} format={NO_GROUPING} />;
}

/** Mostra o placar anterior e, logo depois, o novo, para o jogador ver quanto a rodada rendeu. */
function PointsFrom({ from, to }: { from: number; to: number }) {
  const [v, setV] = useState(from);
  useEffect(() => { const t = setTimeout(() => setV(to), 350); return () => clearTimeout(t); }, [to]);
  return <Points value={v} />;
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
    <m.div className={`mini ${variant} s-${card.suit}${top ? ' top' : ''}${onClick ? ' clickable' : ''}`}
      initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.18, ease: 'easeOut' }}
      role="img" aria-label={cardLabel(card)} title={cardLabel(card)} onClick={onClick}>
      <BagIcon sym={sym} />
      <b className="mv">{val}</b>
      <i className="mst">{star ? '★' : ''}</i>
    </m.div>
  );
}

function MeldView({ meld, onClick, canAdd }: { meld: Meld; onClick?: () => void; canAdd: boolean }) {
  const kind = classify(meld.cards);
  const sorted = sortHand(meld.cards);
  return (
    <div className={cx('rounded-lg border px-1.5 pb-1.5 pt-1', canAdd ? 'cursor-pointer border-gold bg-[#f2c14e22]' : 'border-transparent')} onClick={onClick}>
      <div className="mb-[3px] flex items-center gap-1.5 text-[11px]">
        {SUIT_NAME[meld.suit]}
        {kind === 'completo' && <span className={cx(BADGE, BADGE_GOLD)}>Completo +100</span>}
        {kind === 'fundo' && <span className={cx(BADGE, BADGE_SILVER)}>Fundo +50</span>}
        {isPerfeito(meld.cards) && <span className={cx(BADGE, BADGE_GOLD)} title="Tem as 4 obrigatórias: libera o Liquidar">Perfeito</span>}
        {sizeBonus(meld.cards) > 0 && <span className={cx(BADGE, BADGE_SILVER)}>+{sizeBonus(meld.cards)} tamanho</span>}
      </div>
      <div className="flex">
        {sorted.map((c) => <MiniCard key={c.id} card={c} variant="stack" />)}
      </div>
    </div>
  );
}

function DividendView({ d, label }: { d: GameState['dividends'][number]; label: string }) {
  return (
    <div className={cx('dividend flex flex-col items-center gap-1 rounded-[10px] p-1.5', d.taken && 'opacity-[.55]')}>
      <div className="text-[12px] opacity-[.85]">Dividendo ({label})</div>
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
  const [rulesOpen, setRulesOpen] = useState(false);
  return (
    <div className="mx-auto flex max-w-[520px] flex-col items-center gap-[14px] px-4 py-8 text-center">
      <h1 className="m-0">
        <img src={`${import.meta.env.BASE_URL}logo/logo.svg`} alt="Saindo do Buraco" width={1100} height={360} className="h-auto w-[min(420px,88vw)]" />
      </h1>
      <p className="m-0 opacity-80">Jogo de cartas inspirado em Buraco. Diversifique seus investimentos, evite os impostos e saia do buraco.</p>
      {/* as cinco moedas em leque: ocupam pouco espaço e cabem em qualquer tela */}
      <div className="flex h-[128px] items-end justify-center pt-3 [&_img]:w-16 [&_img]:rounded-md [&_img]:shadow-[0_3px_8px_#0006]" aria-hidden="true">
        {(['R', 'D', 'E', 'L', 'Y'] as const).map((suit, i) => (
          <div key={suit} className="origin-bottom" style={{ transform: `rotate(${(i - 2) * 9}deg) translateY(${Math.abs(i - 2) * 4}px)`, marginLeft: i === 0 ? 0 : -30 }}>
            {suit === 'Y'
              ? <CardView card={{ id: 'Y100-0', suit: 'Y', value: 100 }} />
              : <img src={img(`${suit}100`)} alt={SUIT_NAME[suit]} />}
          </div>
        ))}
      </div>
      <h3>Jogadores</h3>
      <div className="flex flex-wrap justify-center gap-2">
        {([2, 3, 4] as const).map((n) => (
          <button key={n} className={players === n ? BTN_PRIMARY : ''} onClick={() => { setPlayers(n); if (n !== 4) setTeams(false); }}>
            {n} jogadores
          </button>
        ))}
      </div>
      {players === 4 && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={teams} onChange={(e) => setTeams(e.target.checked)} />
          Em dupla (você e o Bot 2 contra Bot 1 e Bot 3)
        </label>
      )}
      <h3>Nível dos bots</h3>
      <div className="flex flex-wrap justify-center gap-2">
        {([['facil', 'Fácil'], ['medio', 'Médio']] as const).map(([k, label]) => (
          <button key={k} className={level === k ? BTN_PRIMARY : ''} onClick={() => setLevel(k)}>{label}</button>
        ))}
      </div>
      <button className={BTN_PRIMARY} onClick={() => onStart(defaultConfig(players, teams), level)}>Jogar contra bots</button>
      <button onClick={() => setRulesOpen(true)}>Regras do jogo</button>
      {rulesOpen && <RulesModal onClose={() => setRulesOpen(false)} />}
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

type HelpTab = 'turno' | 'pontos' | 'fim';
const HELP_TABS: [HelpTab, string][] = [['turno', 'Turno'], ['pontos', 'Pontuação'], ['fim', 'Fim']];

function HStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[30px_1fr] items-start gap-3">
      <span className="grid size-[30px] place-items-center rounded-full bg-gold text-[15px] font-extrabold text-[#2a2200]">{n}</span>
      <div className="leading-[1.45]"><b className="block text-[16px]">{title}</b><span className="text-[14px] opacity-85">{children}</span></div>
    </li>
  );
}

function HCard({ name, tag, children }: { name: string; tag?: string; children: ReactNode }) {
  return (
    <div className="rounded-[10px] border border-[#ffffff1f] bg-[#ffffff0d] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <b className="text-[15px]">{name}</b>
        {tag && <span className="rounded-full bg-[#f2c14e26] px-2 py-0.5 text-[12px] font-bold text-gold">{tag}</span>}
      </div>
      <p className="m-0 mt-1 text-[14px] leading-[1.45] opacity-85">{children}</p>
    </div>
  );
}

function HRow({ label, value, note }: { label: string; value: string; note?: string }) {
  const neg = value.startsWith('−');
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-[#ffffff14] py-2 text-[14px] last:border-b-0">
      <span>{label}{note && <small className="block text-[12px] opacity-65">{note}</small>}</span>
      <b className={cx('flex-none text-right', neg ? 'text-[#ff8a80]' : 'text-gold')}>{value}</b>
    </li>
  );
}

type RulesTab = 'objetivo' | 'preparo' | 'turno' | 'jogos' | 'pontos' | 'fim';
const RULES_TABS: [RulesTab, string][] = [['objetivo', 'Objetivo'], ['preparo', 'Preparo'], ['turno', 'Turno'], ['jogos', 'Jogos'], ['pontos', 'Pontos'], ['fim', 'Fim']];
const MODES: Config[] = [defaultConfig(2), defaultConfig(3), defaultConfig(4), defaultConfig(4, true)];

function RulesModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<RulesTab>('objetivo');
  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-[#000a] px-3 py-[max(1.5rem,env(safe-area-inset-top))] text-left" onClick={onClose}>
      <div className={cx(MODAL, 'help flex flex-col !overflow-hidden !max-h-[min(90dvh,calc(100dvh-3rem))] !max-w-[560px]')} role="dialog" aria-modal="true" aria-label="Regras do jogo" onClick={(e) => e.stopPropagation()}>
        <button className={CLOSE_BTN} aria-label="Fechar regras" onClick={onClose}>×</button>
        <h2>Regras do jogo</h2>

        <div className="my-3 grid grid-cols-3 gap-1.5" role="tablist">
          {RULES_TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id}
              className={cx('rounded-full px-1 py-1.5 text-[14px]', tab === id ? 'border-gold bg-gold font-bold text-[#2a2200]' : 'border-[#ffffff33] bg-transparent')}
              onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        <div key={tab} className="-mr-2 min-h-0 flex-1 overflow-y-auto pb-2 pr-2">
        {tab === 'objetivo' && (
          <div className="grid gap-2">
            <HCard name="A ideia">Forme jogos com as moedas, some pontos a cada rodada e chegue primeiro à meta. Cartas paradas na mão e impostos tiram pontos.</HCard>
            <HCard name="Como pontuar">Investimentos (jogos de 7+ cartas), cartas baixadas, bônus de tamanho, Carteira secreta e Liquidar a rodada.</HCard>
            <HCard name="Como perder pontos">Cartas que sobram na mão, Imposto e ficar sem Dividendo.</HCard>
            <HCard name="O baralho" tag="110 cartas">5 moedas: Real, Dólar, Euro, Libra e Iene. Cada moeda tem os valores 1, 2, 5, 10, 20, 50, 100, 200, 500 e 1000, mais um Coringa, em 2 cópias.</HCard>
            <HCard name="Obrigatórias" tag="★">As cartas 5, 10, 20 e 50 de cada moeda. Elas definem os Investimentos e liberam o Liquidar.</HCard>
            <HCard name="Jogadores">De 2 a 4 jogadores. Com 4, dá para jogar individual ou em duplas.</HCard>
          </div>
        )}

        {tab === 'preparo' && (
          <div className="grid gap-2">
            <HCard name="Mão" tag="10 cartas">Cada jogador começa com 10 cartas.</HCard>
            <HCard name="Dividendos" tag="2 montes">Dois montes fechados de 10 cartas. Com 2 jogadores, ou em dupla, cada jogador ou time tem o seu. Com 3 jogadores, ou 4 individual, os dois são compartilhados: quem precisar primeiro leva.</HCard>
            <HCard name="Mercado">Uma única pilha de descarte, no centro da mesa. O monte de compra é o resto do baralho.</HCard>
            <HCard name="Carteira secreta">Cada jogador ou time recebe uma moeda em segredo, sempre diferente entre si. Só você vê a sua.</HCard>
            <HCard name="Quem começa">Na 1ª rodada, um jogador sorteado. Nas outras, quem está perdendo. Se empatar entre dois, começa quem não começou a anterior. Empate entre três: o jogador à esquerda de quem começou a anterior. Em dupla: o parceiro do time perdedor mais à esquerda de quem começou.</HCard>
          </div>
        )}

        {tab === 'turno' && (
          <div className="grid gap-4">
            <ol className="m-0 grid list-none gap-3.5 p-0">
              <HStep n={1} title="Compre">Do monte, ou do Mercado: <b>Lixar 1</b> pega a carta do topo e você precisa usá-la já na primeira jogada. <b>Lixar tudo</b> pega a pilha inteira.</HStep>
              <HStep n={2} title="Jogue">Abra jogos de 3+ cartas da mesma moeda, sem valor repetido, ou acrescente cartas aos jogos do seu time. Em dupla, os jogos são do time.</HStep>
              <HStep n={3} title="Descarte">Baixe 1 carta no Mercado. O turno acaba.</HStep>
            </ol>
            <div className="grid gap-2">
              <HCard name="Primeiro jogo de cada moeda">Precisa de uma obrigatória (★ 5, 10, 20 ou 50) ou de um Coringa.</HCard>
              <HCard name="Coringa">Vale só na própria moeda. No máximo 1 por jogo.</HCard>
              <HCard name="Capitalizar" tag="Dividendo">Ficou sem cartas? Pegue um Dividendo e siga jogando. Cada jogador ou time capitaliza uma vez por rodada.</HCard>
              <HCard name="Mão vazia bloqueada">Você não pode baixar ou descartar até ficar sem cartas se não puder Capitalizar nem Liquidar. O jogo recusa essa jogada.</HCard>
              <HCard name="Imposto" tag={`${TAX_THRESHOLD}+ cartas`}>Ao Lixar tudo ou ao fim do turno com {TAX_THRESHOLD} ou mais cartas, sua carta de Imposto avança uma casa. Só 1 vez por turno. Valores: 0, −5, −15, −30, −50, −75.</HCard>
            </div>
          </div>
        )}

        {tab === 'jogos' && (
          <div className="grid gap-2">
            <HCard name="Jogo">3 ou mais cartas da mesma moeda, sem valor repetido.</HCard>
            <HCard name="Investimento Completo" tag="+100">Jogo de 7+ cartas com 3 ou mais obrigatórias.</HCard>
            <HCard name="Completo perfeito">Completo com as 4 obrigatórias naturais (5, 10, 20 e 50). O Coringa não conta.</HCard>
            <HCard name="Fundo Emergencial" tag="+50">Jogo de 7+ cartas com exatamente 2 obrigatórias e o Coringa. Ao receber a obrigatória que falta, vira Completo.</HCard>
            <HCard name="Bônus de tamanho">Só no Completo: 8 cartas +20, 9 cartas +40, 10 cartas +70, 11 cartas +100.</HCard>
            <HCard name="Carteira">No fim da rodada: Completo na sua moeda secreta +50, só Fundo +25.</HCard>
          </div>
        )}

        {tab === 'pontos' && (
          <>
          <h3 className="!mt-0">Pontuação da rodada</h3>
          <ul className="m-0 list-none p-0">
            <HRow label="Investimento Completo" value="+100" />
            <HRow label="Fundo Emergencial" value="+50" />
            <HRow label="Cada carta na mesa" value="+5" />
            <HRow label="Bônus de tamanho" value="+20 a +100" note="Só no Completo: 8 cartas +20, 9 +40, 10 +70, 11 +100" />
            <HRow label="Carteira" value="+50 ou +25" note="Completo ou Fundo na moeda secreta" />
            <HRow label="Liquidar a rodada" value="+50" />
            <HRow label="Cada carta na mão" value="−5" />
            <HRow label="Sem Dividendo" value="−25" />
            <HRow label="Imposto" value="0 a −75" note="0, −5, −15, −30, −50, −75" />
          </ul>
          </>
        )}

        {tab === 'fim' && (
          <div className="grid gap-5">
            <section>
              <h3 className="!mt-0">Fim da rodada</h3>
              <div className="grid gap-2">
                <HCard name="Liquidar (Dividendos já usados)" tag="+50">Quem ficar sem cartas encerra a rodada se o time cumprir o requisito do modo:</HCard>
                {MODES.map((c) => <HCard key={modeName(c)} name={modeName(c)}>{liquidarText(c)}.</HCard>)}
                <HCard name="Monte acabou">A rodada termina sem Liquidar.</HCard>
              </div>
            </section>
            <section>
              <h3 className="!mt-0">Fim do jogo</h3>
              <div className="grid gap-2">
                <HCard name="Quando acaba">Ao fim da rodada em que algum time chega à meta do modo, ou ao fim da rodada {MODES[0]!.maxRounds}, o que vier primeiro.</HCard>
                {MODES.map((c) => <HCard key={modeName(c)} name={modeName(c)} tag={`${c.target} pontos`}>Meta do modo.</HCard>)}
                <HCard name="Vencedor">Vence a maior pontuação. Empate no topo: joga mais uma rodada.</HCard>
              </div>
            </section>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

function HelpModal({ cfg, onClose }: { cfg: Config; onClose: () => void }) {
  const [tab, setTab] = useState<HelpTab>('turno');
  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-[#000a] px-3 py-[max(1.5rem,env(safe-area-inset-top))]" onClick={onClose}>
      <div className={cx(MODAL, 'help flex flex-col !overflow-hidden !max-h-[min(90dvh,calc(100dvh-3rem))] !max-w-[560px]')} role="dialog" aria-modal="true" aria-label="Ajuda do jogo" onClick={(e) => e.stopPropagation()}>
        <button className={CLOSE_BTN} aria-label="Fechar ajuda" onClick={onClose}>×</button>
        <h2>Lembrete rápido</h2>

        <div className="my-3 grid grid-cols-3 gap-1.5" role="tablist">
          {HELP_TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id}
              className={cx('rounded-full px-1 py-1.5 text-[14px]', tab === id ? 'border-gold bg-gold font-bold text-[#2a2200]' : 'border-[#ffffff33] bg-transparent')}
              onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        <div key={tab} className="-mr-2 min-h-0 flex-1 overflow-y-auto pb-2 pr-2">
        {tab === 'turno' && (
          <div className="grid gap-4">
            <ol className="m-0 grid list-none gap-3.5 p-0">
              <HStep n={1} title="Compre">Do monte, ou do Mercado: <b>Lixar 1</b> pega o topo e você usa na hora. <b>Lixar tudo</b> pega a pilha inteira.</HStep>
              <HStep n={2} title="Jogue">Abra jogos de 3+ cartas da mesma moeda, com valores diferentes, ou acrescente aos seus.</HStep>
              <HStep n={3} title="Descarte">Baixe 1 carta no Mercado. O turno acaba.</HStep>
            </ol>
            <div className="grid gap-2">
              <HCard name="Primeiro jogo de cada moeda">Precisa de uma obrigatória (★ 5, 10, 20 ou 50) ou de um Coringa.</HCard>
              <HCard name="Coringa">Vale só na própria moeda. No máximo 1 por jogo.</HCard>
              <HCard name="Ficou sem cartas?" tag="Capitalizar">Pegue um Dividendo (10 cartas) e siga. Sem Dividendo: −25. Você não pode ficar sem cartas se não conseguir Capitalizar nem Liquidar.</HCard>
              <HCard name="Imposto" tag={`${TAX_THRESHOLD}+ cartas`}>Ao Lixar tudo ou ao fim do turno com {TAX_THRESHOLD} ou mais cartas, sua carta de Imposto avança. Só 1 vez por turno.</HCard>
            </div>
          </div>
        )}

        {tab === 'pontos' && (
          <>
          <h3 className="!mt-0">Pontuação da rodada</h3>
          <ul className="m-0 list-none p-0">
            <HRow label="Investimento Completo" value="+100" />
            <HRow label="Fundo Emergencial" value="+50" />
            <HRow label="Cada carta na mesa" value="+5" />
            <HRow label="Bônus de tamanho" value="+20 a +100" note="Só no Completo: 8 cartas +20, 9 +40, 10 +70, 11 +100" />
            <HRow label="Carteira" value="+50 ou +25" note="Completo ou Fundo na moeda secreta" />
            <HRow label="Liquidar a rodada" value="+50" />
            <HRow label="Cada carta na mão" value="−5" />
            <HRow label="Sem Dividendo" value="−25" />
            <HRow label="Imposto" value="0 a −75" note="0, −5, −15, −30, −50, −75" />
          </ul>
          </>
        )}

        {tab === 'fim' && (
          <div className="grid gap-5">
            <section>
              <h3 className="!mt-0">Fim da rodada</h3>
              <div className="grid gap-2">
                <HCard name="Liquidar (Dividendos já usados)" tag="+50"><b>{modeName(cfg)}:</b> {liquidarText(cfg)}.</HCard>
                <HCard name="Monte acabou">A rodada termina sem Liquidar.</HCard>
                <HCard name="Quem começa a próxima">Quem está perdendo. Se empatar, começa quem não começou a anterior.</HCard>
              </div>
            </section>
            <section>
              <h3 className="!mt-0">Fim do jogo</h3>
              <div className="grid gap-2">
                <HCard name="Meta" tag={`${cfg.target} pontos`}>Termina ao fim da rodada em que alguém chega à meta, ou na rodada {cfg.maxRounds}. Vence a maior pontuação. Empate no topo: mais uma rodada.</HCard>
              </div>
            </section>
          </div>
        )}

        <details className="mt-4 rounded-[10px] border border-[#ffffff1f] bg-[#ffffff08] p-3">
          <summary className="cursor-pointer text-[15px] font-bold text-gold">Nomenclatura</summary>
          <div className="mt-3 grid gap-2">
            <HCard name="Investimento Completo" tag="+100">7+ cartas com 3 ou mais obrigatórias.</HCard>
            <HCard name="Completo perfeito">Completo com as 4 obrigatórias naturais (5, 10, 20 e 50). O Coringa não conta.</HCard>
            <HCard name="Fundo Emergencial" tag="+50">7+ cartas com 2 obrigatórias e o Coringa. Vira Completo quando você recebe a que falta.</HCard>
            <HCard name="Carteira">Moeda secreta do seu time. No fim da rodada: Completo nela +50, só Fundo +25.</HCard>
            <HCard name="Mercado">A pilha de descarte. Lixar 1 pega o topo, Lixar tudo pega a pilha.</HCard>
            <HCard name="Dividendo">Monte fechado de 10 cartas. Quem fica sem cartas pega um (Capitalizar).</HCard>
          </div>
        </details>
        </div>
      </div>
    </div>
  );
}

function RoundSummary({ s, onNext, onQuit, onClose }: { s: GameState; onNext: () => void; onQuit: () => void; onClose: () => void }) {
  const r = s.roundResult!;
  const cfg = s.config;
  const over = s.phase === 'gameOver';
  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-[#000a] p-3">
      <m.div className={MODAL} initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
        {over && <button className={CLOSE_BTN} aria-label="Fechar placar" title="Fechar para ver a mesa" onClick={onClose}>×</button>}
        <h2>{over ? (s.winner === null ? 'Empate' : `Fim de jogo: ${teamName(cfg, s.winner)} venceu`) : 'Fim da rodada'}</h2>
        <p className="m-0 opacity-80">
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
              <tr key={label} className={label === 'Total da rodada' ? TOTAL_ROW : ''}>
                <td>{label}</td>{r.teams.map((x, t) => <td key={t}>{f(x)}</td>)}
              </tr>
            ))}
            <tr className={TOTAL_ROW}><td>Placar geral</td>{s.scores.map((v, t) => <td key={t}><PointsFrom from={v - r.teams[t]!.total} to={v} /></td>)}</tr>
          </tbody>
        </table>
        <div className="flex flex-wrap justify-end gap-2">
          {!over && <button className={BTN_PRIMARY} onClick={onNext}>Próxima rodada</button>}
          <button onClick={onQuit}>{over ? 'Novo jogo' : 'Abandonar'}</button>
          {over && <a className={LINK_BTN} href={HUB_URL}>Sair</a>}
        </div>
      </m.div>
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
  // o destaque das cartas compradas some na primeira interação com a mão, para não se confundir com a seleção
  const toggle = (id: string) => {
    setDrawn([]);
    setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  };
  const ended = s.phase === 'roundOver' || s.phase === 'gameOver';
  const turnTitle = s.phase === 'gameOver' ? 'Fim de jogo' : s.phase === 'roundOver' ? 'Rodada encerrada' : myTurn ? 'Sua vez' : `Vez de ${playerName(s.config, s.current)}`;
  const hintText = ended
    ? (s.phase === 'gameOver' ? 'Veja o placar final.' : 'Confira o resumo e siga para a próxima rodada.')
    : !myTurn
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
    <div className="mx-auto flex min-h-full max-w-[1100px] flex-col gap-2.5 px-2.5 pb-4 pt-2">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-[#ffffff22] px-1 py-1.5">
        <strong>Saindo do Buraco</strong>
        <span>Rodada {s.round + 1}/{s.config.maxRounds}</span>
        <div className="flex flex-1 flex-wrap gap-x-3.5 gap-y-1 [&_span]:whitespace-nowrap">
          {s.scores.map((v, t) => (
            <span key={t} className={t === myTeam ? 'text-gold' : ''}><Meeple color={colorOfTeam(s.config, t)} size={14} /> {teamName(s.config, t)}: <b><Points value={v} /></b></span>
          ))}
          <span className="opacity-60">meta {s.config.target}</span>
        </div>
        <button className="size-[34px] flex-none rounded-full border-2 border-gold bg-transparent p-0 text-[18px] font-extrabold leading-none text-gold hover:bg-[#ffffff18]" aria-label="Abrir ajuda" title="Ajuda: nomenclatura e fim de jogo" onClick={() => setHelpOpen(true)}>?</button>
        {s.phase === 'gameOver'
          ? <a className={LINK_GHOST} href={HUB_URL}>Página inicial</a>
          : <button className={BTN_GHOST} onClick={() => { if (confirm('Abandonar a partida?')) { setCfg(null); setState(null); } }}>Sair</button>}
      </header>

      <section className={cx('sticky top-0 z-[5] flex items-center gap-2.5 rounded-[10px] border-2 bg-[#0b2a20ee] px-3 py-2 backdrop-blur', myTurn ? 'border-gold shadow-[0_0_0_2px_#f2c14e55]' : 'border-[rgba(var(--pc),.7)]')} style={{ ['--pc' as string]: colorOfPlayer(s.current).tint }}>
        <Meeple color={colorOfPlayer(s.current)} size={26} />
        <m.div key={s.current + ':' + s.phase + ':' + s.round} className="flex min-w-0 flex-col gap-0.5 text-[14px]"
          initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
          <b className={cx('text-[15px]', myTurn && !ended && 'text-gold')}>{turnTitle}</b>
          <span>{hintText}</span>
          {error && <span className="font-semibold text-danger">{error}</span>}
          {msg && <span>{msg}</span>}
        </m.div>
      </section>

      <section className="flex flex-wrap justify-center gap-2.5">
        {Array.from({ length: s.config.players }, (_, p) => p).filter((p) => p !== HUMAN).map((p) => (
          <div key={p} className={cx('min-w-[130px] rounded-[10px] border bg-black/20 px-3.5 py-2 text-center text-[14px]', s.current === p ? 'border-gold shadow-[0_0_0_2px_#f2c14e55]' : 'border-[#ffffff1a]')}>
            <div className="flex items-center justify-center gap-1 font-bold"><Meeple color={colorOfPlayer(p)} size={18} /> {playerName(s.config, p)}{teamCount(s.config) < s.config.players && teamOf(s.config, p) === myTeam ? ' (parceiro)' : ''}</div>
            <div>{s.hands[p]!.length} cartas</div>
            <div className="flex min-h-9 items-center justify-center gap-1.5 text-[12px] [&_img]:w-[26px] [&_img]:rounded-[3px]">
              <img src={img(`tax${s.tax[p]}`)} alt="Imposto" title={`Imposto: ${TAX_PENALTY[s.tax[p]!]}`} />
              <span>{s.capitalized[teamOf(s.config, p)] ? 'Capitalizou' : ''}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="flex flex-wrap items-start justify-center gap-3.5 py-1">
        <div className={PILE}>
          <div className={`card back${myTurn && s.phase === 'draw' ? ' clickable' : ''}`}
            onClick={() => myTurn && s.phase === 'draw' && run({ type: 'drawDeck' })}>
            <span>Monte</span><b>{s.deck.length}</b>
          </div>
        </div>
        <div className={cx(PILE, 'market', s.market.length > MARKET_ROW_AT && 'wide')}>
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
          <div className="text-[12px] opacity-[.85]">Mercado ({s.market.length})</div>
          {myTurn && s.phase === 'draw' && s.market.length > 0 && (
            <button className={BTN_TINY} onClick={() => run({ type: 'takeAll' })}
              title={s.hands[HUMAN]!.length + s.market.length >= TAX_THRESHOLD ? 'Sua mão ficaria com o limite de Imposto estourado' : undefined}>
              Lixar tudo{s.hands[HUMAN]!.length + s.market.length >= TAX_THRESHOLD ? ' (Imposto)' : ''}
            </button>
          )}
          {myTurn && s.phase === 'play' && !s.mustUse && (
            <button className={BTN_TINY} onClick={() => discard()}>Descartar aqui</button>
          )}
        </div>
        {s.dividends.map((d, i) => (
          <DividendView key={i} d={d}
            label={d.owner === null ? 'compartilhado' : teamName(s.config, d.owner)} />
        ))}
      </section>

      {s.phase === 'gameOver' && !summaryOpen && (
        <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] border border-gold bg-black/20 px-3 py-2.5">
          <strong className="flex-[1_1_200px] text-gold">{s.winner === null ? 'Empate' : `Fim de jogo: ${teamName(s.config, s.winner)} venceu`}</strong>
          <button onClick={() => setSummaryOpen(true)}>Ver placar</button>
          <button onClick={() => { setCfg(null); setState(null); }}>Novo jogo</button>
          <a className={LINK_PRIMARY} href={HUB_URL}>Voltar à página inicial</a>
        </section>
      )}

      <section className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-2.5">
        {Array.from({ length: nTeams }, (_, t) => t).map((t) => (
          <div key={t} className={cx('min-h-[90px] rounded-[10px] border-2 border-l-[6px] border-[rgba(var(--pc,255,255,255),.55)] bg-[rgba(var(--pc,0,0,0),.22)] px-2.5 py-2', teamOf(s.config, s.current) === t && 'shadow-[0_0_0_2px_#f2c14e88]')}
            style={{ ['--pc' as string]: colorOfTeam(s.config, t).tint, ['--pcs' as string]: colorOfTeam(s.config, t).stroke }}>
            <h4 className="mb-1.5 mt-0 flex items-center gap-1.5 text-[14px] opacity-90"><Meeple color={colorOfTeam(s.config, t)} size={20} />{t === myTeam ? 'Seus jogos' : `Jogos de ${teamName(s.config, t)}`}</h4>
            {s.melds.filter((m) => m.team === t).length === 0 && <div className="text-[13px] opacity-50">nenhum jogo</div>}
            <div className="flex flex-wrap gap-2.5">
              {s.melds.filter((m) => m.team === t).map((m) => (
                <MeldView key={m.id} meld={m} canAdd={accepting.has(m.id)}
                  onClick={accepting.has(m.id) ? () => run({ type: 'add', meldId: m.id, cardIds: selected }) : undefined} />
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-1 text-[14px]">
        <div className="flex flex-wrap gap-x-3.5 gap-y-0.5 text-[12px] opacity-60">{log.map((l, i) => <div key={i}>{l}</div>)}</div>
      </section>

      <section className="mt-auto rounded-xl bg-black/25 px-2.5 pb-3 pt-2">
        <div className="mb-2 flex items-start justify-between gap-3 text-[13px]">
          <div className="flex min-w-0 flex-col gap-1">
            <span>Sua mão: {handCount} cartas</span>
            <span>Carteira secreta: <b className="text-gold">{SUIT_NAME[s.carteira[myTeam]!]}</b> (Completo +50, Fundo +25)</span>
            {handCount >= TAX_THRESHOLD && <span className="font-bold text-danger">{TAX_THRESHOLD}+ cartas avança o Imposto</span>}
          </div>
          <div className={cx('flex flex-none flex-col items-center gap-[3px] text-[12px] font-bold', handCount >= TAX_THRESHOLD && 'text-danger')}>
            <img src={img(`tax${s.tax[HUMAN]}`)} alt={`Imposto: ${TAX_PENALTY[s.tax[HUMAN]!]}`} title={`Imposto: ${TAX_PENALTY[s.tax[HUMAN]!]}`} className={cx('block aspect-[211/328] w-[calc(var(--card-w)*0.92)] rounded-lg shadow-[0_2px_6px_#0006]', handCount >= TAX_THRESHOLD && 'outline outline-2 outline-offset-1 outline-danger')} />
            <span>Imposto</span>
          </div>
        </div>
        <div className={HAND}>
          {handView.map((c) => (
            <m.div key={c.id} className="flex-none max-[640px]:w-full max-[640px]:max-w-[74px] max-[640px]:justify-self-center"
              initial={{ opacity: 0, y: -28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }}>
              <CardView card={c} selected={selected.includes(c.id)} hint={s.mustUse === c.id || drawn.includes(c.id)}
                onClick={myTurn && s.phase === 'play' ? () => toggle(c.id) : undefined} />
            </m.div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-2">
          <button className={BTN_PRIMARY} disabled={!myTurn || s.phase !== 'play' || selected.length < 3}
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
