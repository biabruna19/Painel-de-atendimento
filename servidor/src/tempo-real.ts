// A parte ao vivo: cada tela (painel, TV, celular de quem retirou senha) abre uma
// conexão WebSocket (Socket.IO). Quando a fila muda, o servidor manda o estado novo
// para TODAS as telas de uma vez.
//
// Eventos que o site envia (sempre com uma resposta { ok, ... } ou { ok: false, erro }):
//   retirar { tipo }         qualquer pessoa (com limite por conexão)
//   autenticar { token }     vira atendente nesta conexão
//   chamar, repetir, reiniciar, restaurar { ... }, auto { ligado }   só atendente
// Eventos que o servidor envia:
//   estado { estado, evento, agora }   a fila inteira + o que acabou de acontecer
//   telas { total }                    quantas telas estão conectadas
import type { Server as ServidorHttp } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { ZodError } from 'zod';
import { criarLimite, tokenValido } from './auth.ts';
import { origemCors } from './app.ts';
import { config } from './config.ts';
import * as esquemas from './esquemas.ts';
import { ErroFila } from './fila.ts';
import type { ServicoFila } from './servico.ts';

type Resposta = (r: { ok: boolean; erro?: string; [k: string]: unknown }) => void;

export function ligarTempoReal(http: ServidorHttp, servico: ServicoFila) {
  const io = new Server(http, { cors: { origin: origemCors }, maxHttpBufferSize: 200_000 });
  const limiteRetirar = criarLimite(config.emTeste ? 1000 : 8, 60_000); // 8 senhas por minuto por conexão

  const enviarEstado = (alvo: { emit: Socket['emit'] }, evento: unknown) =>
    alvo.emit('estado', { estado: servico.estado(), evento, agora: Date.now() });
  const enviarTelas = () => io.emit('telas', { total: io.engine.clientsCount });

  servico.aoMudar(({ evento }) => enviarEstado(io, evento));

  io.on('connection', (socket) => {
    socket.data.atendente = tokenValido(socket.handshake.auth?.token);
    enviarEstado(socket, null);
    enviarTelas();
    socket.on('disconnect', () => enviarTelas());

    // Envolve cada evento: valida, executa e responde com ok/erro
    const tratar = (nome: string, exigeAtendente: boolean, fn: (dados: unknown) => Promise<Record<string, unknown> | void>) => {
      socket.on(nome, async (...args: unknown[]) => {
        // evento sem dados ("chamar") chega só com a função de resposta
        const responder = args.find((a) => typeof a === 'function') as Resposta | undefined;
        const dados = args.find((a) => typeof a !== 'function');
        const responda: Resposta = responder ?? (() => {});
        if (exigeAtendente && !socket.data.atendente) return responda({ ok: false, erro: 'Entre como atendente para fazer isso.' });
        try {
          responda({ ok: true, ...(await fn(dados ?? {})) });
        } catch (e) {
          if (e instanceof ZodError) return responda({ ok: false, erro: e.issues.map((i) => i.message).join(' ') });
          if (e instanceof ErroFila) return responda({ ok: false, erro: e.message });
          console.error(e);
          responda({ ok: false, erro: 'Erro no servidor. Tente de novo.' });
        }
      });
    };

    tratar('autenticar', false, async (dados) => {
      const token = (dados as { token?: unknown }).token;
      if (!tokenValido(token)) throw new ErroFila('Sessão do atendente expirada. Entre de novo.');
      socket.data.atendente = true;
    });
    tratar('retirar', false, async (dados) => {
      const { tipo } = esquemas.retirar.parse(dados);
      if (!limiteRetirar(socket.id)) throw new ErroFila('Muitas senhas em pouco tempo. Espere um minuto.');
      return { senha: await servico.retirar(tipo) };
    });
    tratar('chamar', true, async () => ({ senha: await servico.chamarProxima() }));
    tratar('repetir', true, async () => ({ senha: await servico.repetirChamada() }));
    tratar('reiniciar', true, async () => { await servico.reiniciar(); });
    tratar('restaurar', true, async (dados) => { await servico.restaurar(esquemas.restaurar.parse(dados)); });
    tratar('auto', true, async (dados) => ({ auto: await servico.ligarAuto(esquemas.auto.parse(dados).ligado) }));
  });
  return io;
}
