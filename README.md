# Saindo do Buraco

Jogo de cartas inspirado em Buraco, com tema de moedas (Real, Dólar, Euro e Libra).

Jogue online contra bots: https://boardgames.lucascmedeiros.com.br/saindo-do-buraco/

## Estrutura

```
packages/engine   regras do jogo, bot e simulação (TypeScript, Vitest)
packages/web      interface em React + Vite (artes em public/cards)
docs/             regras, premissas, arquitetura e simulações
.github/          workflow de deploy por FTPS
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

A cada push na `main` (ou em "Run workflow" na aba Actions), o workflow testa, compila e envia
`packages/web/dist` por FTPS para a pasta do jogo no subdomínio `boardgames.lucascmedeiros.com.br`.

Configuração única, em Settings, Secrets and variables, Actions:

| Tipo | Nome | Conteúdo |
|------|------|----------|
| Secret | `FTP_SERVER` | host do FTP |
| Secret | `FTP_USERNAME` | usuário FTP do subdomínio |
| Secret | `FTP_PASSWORD` | senha FTP do subdomínio |
| Variable | `FTP_DIR` | pasta do jogo no servidor, terminando em `/saindo-do-buraco/` |

O deploy espelha com `--delete` apenas dentro de `FTP_DIR`, e aborta se o caminho não terminar em
`/saindo-do-buraco/`. O workflow do site `lucascmedeiros.com.br` é independente e não toca nessa pasta.
