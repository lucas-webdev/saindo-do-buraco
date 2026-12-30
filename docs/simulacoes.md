# Simulações com bots

Rode com `npm run sim` (100 partidas por modo). Os bots são simples, então os números
indicam tendências e não substituem playtest com pessoas.

## Rodadas (bot Fácil)

| Modo | Rodadas por partida | Turnos por rodada | Terminam em Liquidar |
|---|---|---|---|
| 2 jogadores | 3,3 | 36 | 63% |
| 3 jogadores | 3,6 | 37 | 64% |
| 4 individual | 4,1 | 22 | 99% |
| 4 em dupla | 2,1 | 15 | 100% |

## Observações

- O Imposto nunca disparou com o bot, porque ele descarta todo turno e a mão dele não chega a 15 cartas. A tabela de penalidades ainda precisa de playtest humano.
- Em 2 e 3 jogadores, cerca de 37% das rodadas acabam por monte esgotado.
- Em 3 jogadores, um jogador fica sem Dividendo em toda rodada (2 Dividendos para 3 jogadores).

## Bot Médio contra Fácil (em ajuste)

Porcentagem de partidas vencidas pelo Médio, com 100 partidas por modo:

| Modo | Vitórias do Médio |
|---|---|
| 2 jogadores | 76% |
| 3 jogadores | 63% |
| 4 individual | 42% |
| 4 em dupla | 43% |

Em 4 jogadores as rodadas são curtas e vence quem desce as cartas mais rápido, então o Médio
ainda precisa ficar mais agressivo antes de entrar no jogo.


## Pacote de regras com 5 moedas, mão de 10, Mercado único, Liquidar perfeito, Carteira e bônus de tamanho

Bot Médio, 200 rodadas por modo, turnos por jogador:

| Modo | Turnos/jogador | Liquidam |
|---|---|---|
| 2 jogadores | 25 | 68% |
| 3 jogadores | 19 | 52% |
| 4 individual | 12 | 68% |
| 4 em dupla | 6 | 100% |

Antes do pacote, 2 jogadores tinham 16 turnos e 82% de liquidações. Bônus de tamanho aparece em 45% dos times
em 2 jogadores e a Carteira rende pontos em 25%. 4 em dupla continua rápido demais e precisa de playtest.
O bot não foi otimizado para as regras novas.


## Imposto na pegada com limite 14 e bot Médio mais agressivo ao lixar

Bot Médio, 200 jogos de 3 rodadas por modo. Com a pegada agressiva (pilha de até 6 cartas, aceita Imposto leve):

| Modo | Pegadas da pilha por rodada | Imposto na pegada por rodada | Liquidam | Turnos/jogador |
|---|---|---|---|---|
| 2 jogadores | 1,75 | 0,17 | 76% | 24 |
| 3 jogadores | 2,47 | 0,14 | 70% | 17 |
| 4 individual | 2,70 | 0,11 | 83% | 12 |
| 4 em dupla | 1,67 | 0,12 | 100% | 6 |

Imposto no fim do turno: 0 em todos os modos. Com um bot muito guloso (pilha de até 9 cartas, qualquer pegada vale),
a rodada vira 7 a 10 pegadas e 98% de Liquidar, então a agressividade precisa de teto.

## Pontos de fim de jogo por modo (1000 jogos por modo, bot Médio)

Metas: no máximo 10% dos jogos terminam só pelo limite de 4 rodadas, e no máximo 50% atingem os pontos já na R4.

| Modo | Pontos | Fim na R1 / R2 / R3 | Fim por pontos na R4 | Só pelo limite |
|---|---|---|---|---|
| 2 jogadores | 1000 | 0% / 9% / 49% | 34% | 8% |
| 3 jogadores | 800 | 1% / 19% / 42% | 32% | 7% |
| 4 individual | 650 | 2% / 28% / 41% | 23% | 7% |
| 4 em dupla | 1500 | 0% / 2% / 66% | 32% | 1% |

Subir 2 e 3 jogadores em 50 pontos já passa de 10% só pelo limite (11%). No 4 individual, 700 dá 11%. Em dupla o teto é 1550 (41% na R4); 1600 passa de 50%.
