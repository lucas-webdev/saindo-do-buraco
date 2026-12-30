# Premissas e decisões em aberto

Pontos que as regras não definem por completo. O engine implementa o que está descrito aqui,
e cada item pode ser mudado depois de playtest.

| # | Premissa | Onde está no código |
|---|---|---|
| 1 | O Coringa só vale na própria moeda (o Coringa do Real só entra em jogos de Real). | `packages/engine/src/meld.ts` |
| 2 | Todo jogo novo exige 3 ou mais cartas e valores distintos. A exigência de obrigatória ou Coringa vale só na primeira abertura de cada moeda por jogador ou dupla. | `game.ts`, ação `meld` |
| 3 | "1 qualquer" na condição de Liquidar significa outro Investimento (Completo ou Fundo). | `meetsLiquidar` |
| 4 | Só conta como "ficar sem cartas" esvaziar a mão jogando. Esvaziar descartando não tem efeito. | `handleEmptyHand` |
| 5 | Quem já Capitalizou e esvazia a mão de novo, com Dividendos ainda disponíveis, tem a jogada recusada (precisa manter uma carta). | `handleEmptyHand` |
| 6 | Monte esgotado encerra a rodada sem Liquidar, e a pontuação é calculada normalmente. | `endTurn` |
| 7 | Empate no topo ao fim do jogo: joga-se mais uma rodada. | `finishRound` |
| 8 | Os Dividendos têm 10 cartas, o mesmo tamanho da mão inicial. | `dealRound` |
