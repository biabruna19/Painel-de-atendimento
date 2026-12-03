import { createServer } from 'node:http';
import { criarApp } from './app.ts';
import type { Repositorio } from './repositorio.ts';
import { ServicoFila } from './servico.ts';
import { ligarTempoReal } from './tempo-real.ts';

export async function montar(repo: Repositorio) {
  const servico = new ServicoFila(repo);
  await servico.iniciar();
  const http = createServer(criarApp(servico, repo));
  const io = ligarTempoReal(http, servico);
  return { http, io, servico };
}
