# Arquitetura

Monorepo com workspaces do npm.

```
packages/
  engine/   regras do jogo em TypeScript puro, sem UI nem rede (testes com Vitest)
  web/      interface em React + Vite, joga contra bots
docs/       documentação: regras, premissas, arquitetura, simulações
.github/    workflow que testa, compila e publica por FTPS
```

## Engine

O estado do jogo é um objeto serializável. A função `applyAction(estado, ação)` valida e devolve
um novo estado ou um erro, sem efeitos colaterais. O baralho é embaralhado com uma seed, então
uma rodada é reproduzível. `publicView(estado, jogador)` devolve só o que aquele jogador pode ver.

O mesmo engine vai rodar no cliente (contra bots) e, no futuro, no servidor (online).

## Web

`packages/web/src` contém a interface. As artes das cartas ficam em `packages/web/public/cards`
e o build sai em `packages/web/dist`, que não é versionado.

## Publicação

O workflow `.github/workflows/deploy.yml` roda os testes, gera o build e envia o `dist` por FTPS
para `boardgames.lucascmedeiros.com.br/saindo-do-buraco/` a cada push na `main`. O subdomínio tem
pasta própria no servidor, ao lado de `httpdocs`, então o deploy do portfólio não interfere.
Cada jogo novo usa o mesmo modelo, com outro repositório e outro `FTP_DIR`. Os secrets e a variável
estão descritos no README.

## Próximos passos

Servidor Node com WebSocket e salas por código, validando as ações com o mesmo engine.
