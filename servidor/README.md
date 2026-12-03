# Servidor em tempo real · Painel de Atendimento

Servidor da fila do [Painel de Atendimento](https://biabruna19.github.io/Painel-de-atendimento/). Com ele, a fila é **uma só para todos os aparelhos**: o painel do atendente, a TV da sala de espera e o celular de quem retirou a senha se atualizam na hora, por WebSocket.

**Stack:** Node.js 22 · TypeScript · Express 5 · Socket.IO · PostgreSQL (SQL à mão, com `pg`) · JWT · Zod · Vitest · Playwright · Docker · GitHub Actions

## Como funciona

```
 celular (retira senha) ──┐                      ┌── TV da sala de espera
                          │   WebSocket          │
 painel do atendente ─────┼── Socket.IO ─────────┤
                          │                      └── outro painel
                          ▼
                 servidor (fila.ts + servico.ts)
                          │
                    PostgreSQL ou memória
```

1. Cada tela abre uma conexão e recebe a fila inteira.
2. Quando alguém retira ou chama uma senha, o servidor muda a fila, grava no banco e manda o estado novo **para todas as telas de uma vez**.
3. As operações rodam **uma de cada vez**: dois atendentes clicando ao mesmo tempo nunca chamam a mesma senha.

## Rodando

Com Docker (servidor + PostgreSQL):

```bash
cd servidor
docker compose up --build
```

Sem Docker (precisa de Node 20+; sem `DATABASE_URL` a fila fica em memória):

```bash
cd servidor
cp .env.example .env
npm install
npm run dev
```

Depois abra o site com o endereço do servidor:

```
http://localhost:8000/fila.html?servidor=http://localhost:3434
```

O endereço fica salvo no navegador; `?servidor=off` volta para o modo local. A senha do atendente de demonstração é `atendente2026`.

## O que o servidor faz

| Por onde | O quê | Quem pode |
|---|---|---|
| `GET /saude` | servidor e banco no ar | todos |
| `GET /estado` | fila inteira (o site recebe isso também pelo WebSocket) | todos |
| `GET /estatisticas` | quantos esperam, quantos foram chamados e espera média | todos |
| `POST /auth/atendente` | login do atendente, devolve um token (12 h) | todos |
| evento `retirar { tipo }` | retira senha normal (`N`) ou prioritária (`P`) | todos (até 8 por minuto) |
| evento `autenticar { token }` | vira atendente nesta conexão | todos |
| eventos `chamar`, `repetir`, `reiniciar`, `restaurar`, `auto` | atendimento | só atendente |
| evento recebido `estado` | fila + o que acabou de acontecer | — |
| evento recebido `telas` | quantas telas estão conectadas | — |

## Testes

```bash
npm test            # 25 testes: regras, HTTP, WebSocket e PostgreSQL
npm run build && npm run test:site   # 26 verificações no navegador, com 3 aparelhos
```

O `npm test` usa o banco de `DATABASE_URL_TESTE` (padrão `painel_teste`). O `test:site` precisa do Chromium do Playwright (`npx playwright install chromium`).

## Publicando

O `render.yaml` (na raiz do repositório) publica o servidor de graça no Render: **New +** → **Blueprint** → escolher o repositório → **Apply**. Ele sobe **sem banco**, porque o plano gratuito do Render tem só um PostgreSQL por conta. A fila fica em memória e recomeça quando o servidor reinicia, o que para uma fila do dia faz sentido.

Ele está publicado em https://painel-tempo-real.onrender.com (é o `SERVIDOR_PUBLICADO`, no começo do `js/tempo-real.js`). O site no GitHub Pages usa esse endereço.

## Organização

```
servidor/
├── src/
│   ├── fila.ts          regras da fila (funções puras, sem banco nem rede)
│   ├── servico.ts       executa uma operação por vez, grava e avisa; chamada automática
│   ├── repositorio.ts   PostgreSQL (SQL à mão + migrações) ou memória
│   ├── tempo-real.ts    Socket.IO: eventos, login e limites
│   ├── app.ts           rotas HTTP (Express)
│   ├── auth.ts          senha do atendente, JWT e limite de tentativas
│   ├── esquemas.ts      validação (Zod)
│   ├── server.ts        monta tudo
│   └── index.ts         liga o servidor
├── sql/                 migrações do banco
├── testes/              Vitest
├── e2e/                 teste no navegador com 3 aparelhos
├── Dockerfile e docker-compose.yml
└── GUIA.md              explicação de cada parte e perguntas de entrevista
```
