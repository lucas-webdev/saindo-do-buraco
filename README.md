# Saindo do Buraco

Jogo de cartas inspirado em Buraco, com tema de moedas (Real, Dólar, Euro e Libra).

Jogue online contra bots: https://lucas-webdev.github.io/saindo-do-buraco/

## Estrutura

```
packages/engine   regras do jogo, bot e simulação (TypeScript, Vitest)
packages/web      interface em React + Vite (artes em public/cards)
docs/             regras, premissas, arquitetura e simulações
.github/          workflow de deploy no GitHub Pages
```

## Documentação

- [Regras](docs/rules.md)
- [Premissas e decisões em aberto](docs/premissas.md)
- [Arquitetura](docs/arquitetura.md)
- [Simulações com bots](docs/simulacoes.md)

## Comandos

```
npm install
npm test        # testes do engine
npm run sim     # 100 partidas por modo com bots
npm run dev     # interface em modo desenvolvimento
npm run build   # gera packages/web/dist
```

## Publicação

A cada push na `main`, o workflow testa, compila e publica no GitHub Pages.
No repositório, em Settings, Pages, a fonte deve estar em "GitHub Actions".
