# Saindo do Buraco

Jogo de cartas inspirado em Buraco, com tema de moedas (Real, Dólar, Euro e Libra).
Este repositório começa pelo **engine** de regras (TypeScript puro, sem UI nem rede).

## Estrutura

```
packages/engine   regras, bot guloso, simulação e testes (Vitest)
packages/web      React + Vite, jogo contra bots (artes do Drive em public/cards)
docs/             build publicado no GitHub Pages (gerado por npm run build:pages)
Manual/           infográfico de referência
```

Jogo online: https://lucas-webdev.github.io/saindo-do-buraco/

Próximo pacote: `server` (Node + WebSocket, salas por código, validação com o engine).

## Comandos

```
npm install
npm test        # testes do engine
npm run sim     # 100 partidas por modo com bots
npm run dev     # web em modo desenvolvimento
npm run build:pages  # gera docs/ para o GitHub Pages
```

## Regras implementadas

- 88 cartas: 4 moedas x (1, 2, 5*, 10*, 20*, 50*, 100, 200, 500, 1000, Coringa) x 2 cópias.
- Mão inicial de 8. Dividendos com 8 cartas. Dois Mercados (descarte) começam vazios.
- Dividendos: 2 jogadores, 1 para cada. 3 jogadores e 4 individual, 2 compartilhados.
  4 em dupla, 1 por dupla. Monte: 56, 48, 40 e 40 cartas.
- Turno: comprar (monte, Lixar 1 com uso imediato, Lixar tudo com devolução na mesma pilha),
  jogar (abrir jogo, adicionar a jogos) e descartar.
- Investimento Completo: 7+ cartas, 3+ obrigatórias naturais (+100).
  Fundo Emergencial: 7+ cartas, exatamente 2 obrigatórias e o Coringa (+50).
  Com a obrigatória que faltava, o Fundo vira Completo.
- Capitalizar ao ficar sem cartas (uma vez por jogador ou dupla). Liquidar quando todos os
  Dividendos foram usados: 1 Completo + 1 qualquer investimento (2 a 3 jogadores e dupla),
  1 Completo (4 individual).
- Imposto: terminar o turno com 15+ cartas avança a carta (0, -5, -15, -30, -50, -75).
  Substitui o limite de 13 cartas do infográfico antigo.
- Pontuação: Completo +100, Fundo +50, cartas na mesa +5, Liquidar +50,
  não Capitalizar -25, cartas na mão -5, Imposto. Fim do jogo em 600+.

## Premissas a confirmar (marcadas como decisão em aberto)

1. O Coringa é universal (vale em qualquer moeda).
2. Todo jogo novo precisa de 3+ cartas e valores distintos. A exigência de obrigatória ou
   Coringa vale só na primeira abertura de cada moeda por jogador ou dupla.
3. "1 qualquer" na condição de Liquidar significa outro Investimento (Completo ou Fundo).
4. Só conta como "ficar sem cartas" esvaziar a mão jogando. Esvaziar descartando não tem efeito.
5. Quem já Capitalizou e esvazia a mão de novo com Dividendos ainda disponíveis:
   a jogada é recusada (precisa manter uma carta).
6. Monte esgotado: a rodada termina sem Liquidar e a pontuação é calculada normalmente.
7. Empate em 600+: joga-se mais uma rodada.
