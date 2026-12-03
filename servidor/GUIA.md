# Guia do servidor em tempo real

Este guia explica como o servidor funciona, por que cada decisão foi tomada e como falar sobre ele numa entrevista. Leia com o código aberto ao lado.

---

## 1. O problema

Na versão antiga, a fila ficava no `localStorage` do navegador. As abas do **mesmo computador** se atualizavam juntas (pelo evento `storage`), mas a TV da sala de espera, se fosse outro aparelho, não via nada. Num hospital de verdade, o painel do atendente, a TV e o celular do paciente são aparelhos diferentes.

A solução é ter **um lugar só** com a fila (o servidor) e um jeito de ele **avisar todo mundo na hora** quando algo muda (WebSocket).

## 2. Por que WebSocket (e não "perguntar de tempos em tempos")

- Com HTTP comum, a TV teria que perguntar ao servidor a cada segundo "mudou alguma coisa?". Isso se chama _polling_, e gasta rede à toa e ainda atrasa até 1 segundo.
- Com **WebSocket**, a conexão fica aberta e o **servidor manda** a mudança no instante em que ela acontece.
- O **Socket.IO** é uma biblioteca em cima do WebSocket que já resolve três coisas: reconectar sozinho, confirmar a entrega com uma resposta (_acknowledgement_) e cair para HTTP quando a rede bloqueia WebSocket.

## 3. O caminho de uma chamada

O atendente clica em **Chamar próxima**:

```
painel.js         comoAtendente(): se não entrou, abre a janela de login
fila.js           FILA.chamarProxima() → no modo servidor vira pedir('chamar')
tempo-real.js     socket.emit('chamar', {}, resposta)
──────────── rede ────────────
tempo-real.ts     confere se a conexão é de atendente
servico.ts        emOrdem(): espera a operação anterior terminar
fila.ts           chamarProxima(): finaliza a atual, pega a próxima e o guichê
repositorio.ts    grava no PostgreSQL (numa transação)
servico.ts        avisa os ouvintes
tempo-real.ts     io.emit('estado', ...) → TODAS as telas
──────────── rede ────────────
fila.js           recebe o estado novo e chama avisar()
painel.js, tv.js  redesenham; a TV fala a senha em voz alta
```

## 4. Cada arquivo

### `fila.ts`: as regras, sem banco e sem rede
A classe `Fila` só mexe num objeto em memória: retirar, chamar, repetir, reiniciar, restaurar e ligar o automático. As regras são as mesmas do site:
- prioritários primeiro e, dentro do tipo, quem chegou antes;
- 3 guichês em rodízio;
- 5 minutos por senha normal e 8 por prioritária.

Por ser "pura", dá para testar sem subir nada (`testes/fila.test.ts`).

### `servico.ts`: uma coisa de cada vez
O ponto mais importante do servidor é o `emOrdem()`:

```ts
const resultado = this.corrente.then(fn, fn);
this.corrente = resultado.catch(() => undefined);
```

Cada operação entra numa "fila de promessas" e só começa quando a anterior termina. Sem isso, dois atendentes clicando juntos poderiam ler a mesma "próxima senha" antes de qualquer um gravar. Esse problema se chama **condição de corrida**. Existe um teste que faz exatamente isso (`dois atendentes chamando ao mesmo tempo`).

Outro detalhe: se a gravação no banco falhar, o serviço **desfaz a mudança na memória** (`this.fila.estado = antes`), para a memória e o banco não ficarem diferentes.

A **chamada automática** também mora aqui. Antes ela rodava no navegador; agora, se o atendente liga, o servidor chama sozinho a cada 30 segundos, e todas as telas veem a contagem.

### `repositorio.ts`: onde a fila fica guardada
É uma interface com duas implementações:
- **PostgreSQL**: tabela `senha` (uma linha por senha) e `fila_config` (uma linha só, com contadores e o próximo guichê);
- **memória**: para rodar sem banco.

Diferente do Éclat, que usa Prisma, aqui o **SQL é escrito à mão** com a biblioteca `pg`. Pontos para reparar:
- `INSERT ... ON CONFLICT (id) DO UPDATE` ("upsert"): cria a senha ou atualiza se ela já existe;
- `BEGIN` / `COMMIT` / `ROLLBACK`: tudo da operação grava junto, ou nada grava;
- parâmetros `$1, $2...`: os valores nunca são colados no texto do SQL, o que evita **SQL injection**;
- `migrar()`: aplica os arquivos de `sql/` que ainda não rodaram e anota na tabela `migracao` (é o que o Prisma faz por baixo).

### `tempo-real.ts`: os eventos
- Ao conectar, a tela recebe o estado inteiro.
- O `tratar()` envolve cada evento: confere a permissão, valida com o Zod, executa e responde `{ ok: true }` ou `{ ok: false, erro }`.
- **Permissão por conexão:** `socket.data.atendente` diz se aquela conexão entrou como atendente (pelo token no `handshake` ou pelo evento `autenticar`).
- **Limites:** cada conexão retira no máximo 8 senhas por minuto, e a fila tem no máximo 300 pessoas esperando. Num site público isso evita que alguém encha a fila de propósito.
- O evento `telas` mostra quantas telas estão conectadas (`io.engine.clientsCount`).

### `auth.ts`: login do atendente
- Uma senha só, porque é um painel de balcão, que vira um **JWT de 12 horas**.
- A comparação usa `timingSafeEqual`, que leva sempre o mesmo tempo. Uma comparação comum para no primeiro caractere diferente, e medindo esse tempo daria para adivinhar a senha aos poucos.

### `app.ts`: as rotas HTTP
`/saude`, `/estado`, `/estatisticas` e `POST /auth/atendente`, com `helmet` (cabeçalhos de segurança), `cors` (quais sites podem conectar) e limite de tamanho no JSON.

## 5. O lado do site

- `js/tempo-real.js` decide se usa o servidor: no GitHub Pages usa o publicado; no computador, o que vier em `?servidor=`.
- Ele carrega o cliente do Socket.IO **do próprio servidor** (`/socket.io/socket.io.js`), então cliente e servidor têm sempre a mesma versão.
- Se o servidor não responder em 10 segundos (o plano gratuito "dorme"), o site segue no **modo local** e avisa.
- `js/fila.js` ganhou o modo servidor: as funções (`retirar`, `chamarProxima`...) viram pedidos ao servidor e devolvem **Promises**. Nas páginas, `Promise.resolve(...)` faz o mesmo código funcionar nos dois modos.
- **Relógio:** a chamada só é falada se aconteceu há menos de 8 segundos. Como o relógio do celular pode estar diferente do servidor, o site guarda a diferença (`deslocamento`) e usa `FILA.agora()`.

## 6. Testes

| Arquivo | O que testa |
|---|---|
| `fila.test.ts` | regras puras: ordem, guichês, numeração, limite e estatísticas |
| `http.test.ts` | rotas, login certo e errado |
| `tempo-real.test.ts` | WebSocket de verdade: a TV recebe a chamada, permissões, validação, dois atendentes ao mesmo tempo, desfazer, chamada automática, contagem de telas |
| `postgres.test.ts` | migração, a fila sobrevivendo a um reinício, banco caindo no meio de uma operação |
| `e2e/aparelhos.cjs` | 3 navegadores separados (atendente, TV e celular), login, aviso no celular, servidor caindo e voltando, modo local |

Um bug que o teste no navegador pegou: quando o site manda um evento **sem dados** (`chamar`), o Socket.IO entrega a função de resposta no lugar dos dados, e o servidor nunca respondia. O `tratar()` agora procura a função entre os argumentos.

## 7. Perguntas que podem aparecer na entrevista

**Qual a diferença entre WebSocket e HTTP?**
No HTTP, o cliente sempre pergunta e o servidor responde. No WebSocket, a conexão fica aberta e qualquer lado pode mandar mensagem a qualquer hora. Por isso o servidor consegue avisar a TV sem ela perguntar.

**E se dois atendentes clicarem ao mesmo tempo?**
As operações passam por uma fila de promessas (`emOrdem`) e rodam uma por vez. Cada um recebe uma senha diferente, e um teste garante isso.

**Isso funciona com vários servidores?**
Do jeito que está, não: a fila em memória e a ordem das operações valem para um processo só. Para escalar, eu usaria o **adaptador Redis do Socket.IO**, para os eventos chegarem a todos os servidores, e um _lock_ no banco (`SELECT ... FOR UPDATE`) para a ordem das operações.

**Por que SQL à mão em vez de ORM?**
Para mostrar que entendo o que o ORM faz: upsert, transação, índice, parâmetros contra SQL injection e migração. No Éclat usei Prisma; os dois projetos juntos mostram os dois jeitos.

**Como você protege o painel?**
Só conexões autenticadas com JWT chamam senhas. Há limite de senhas por minuto e de tamanho da fila, validação com Zod em todo evento, CORS restrito ao site e comparação de senha em tempo constante.

**O que acontece se a internet cair?**
O Socket.IO reconecta sozinho e, ao reconectar, a tela recebe o estado inteiro de novo. O site mostra "Reconectando…" enquanto isso.

## 8. Limitações (ser honesta ajuda)

- **Publicado sem banco:** o plano gratuito do Render tem um PostgreSQL só, que está com o Éclat. A fila publicada fica em memória e recomeça quando o servidor reinicia.
- **Um processo só:** veja a pergunta sobre vários servidores, acima.
- **A senha do atendente é uma só e é pública na demonstração.** Num hospital de verdade, cada atendente teria o próprio login, e o guichê seria o dele.
- **A fila não vira o dia sozinha:** os contadores só voltam a zero quando o atendente reinicia.

## 9. Exercícios para praticar sozinha

1. **Guichê por atendente:** cada atendente escolhe o seu guichê ao entrar, e as chamadas dele vão para esse guichê.
2. **Virar o dia:** à meia-noite, o servidor reinicia os contadores sozinho.
3. **Relatório do dia** em `GET /relatorio`, calculado com SQL (`GROUP BY tipo`, `AVG(chamada - criada)`).
4. **Notificação push** para o celular do paciente, mesmo com o navegador fechado (Web Push).
