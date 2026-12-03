import type { AddressInfo } from 'node:net';
import { io as cliente, type Socket } from 'socket.io-client';
import { RepositorioMemoria, type Repositorio } from '../src/repositorio.ts';
import { montar } from '../src/server.ts';

// Sobe um servidor de verdade numa porta livre e devolve o endereço
export async function subir(repo: Repositorio = new RepositorioMemoria()) {
  const m = await montar(repo);
  await new Promise<void>((r) => m.http.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(m.http.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];
  const conectar = async (token?: string) => {
    const s = cliente(url, { auth: token ? { token } : {}, transports: ['websocket'], forceNew: true });
    sockets.push(s);
    await new Promise<void>((r) => s.once('estado', () => r()));
    return s;
  };
  const fechar = async () => {
    sockets.forEach((s) => s.close());
    m.servico.parar();
    m.io.close();
    await new Promise((r) => m.http.close(r));
  };
  return { ...m, url, conectar, fechar };
}

// espera o próximo "estado" que tenha um evento
export const proximoEvento = (s: Socket) =>
  new Promise<{ estado: any; evento: any }>((r) => {
    const fn = (m: any) => { if (m.evento) { s.off('estado', fn); r(m); } };
    s.on('estado', fn);
  });
