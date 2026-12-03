import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { proximoEvento, subir } from './ajuda.ts';

let srv: Awaited<ReturnType<typeof subir>>;
let token: string;
beforeEach(async () => {
  srv = await subir();
  token = (await request(srv.url).post('/auth/atendente').send({ senha: 'senha-teste' })).body.token;
});
afterEach(() => srv.fechar());

describe('tempo real (WebSocket)', () => {
  it('a TV recebe na hora a senha que o atendente chamou', async () => {
    const tv = await srv.conectar();
    const atendente = await srv.conectar(token);
    const chegou = proximoEvento(tv);
    const r = await atendente.emitWithAck('chamar');
    expect(r).toMatchObject({ ok: true, senha: { numero: 'P002', guiche: 2 } });
    const { estado, evento } = await chegou;
    expect(evento).toMatchObject({ tipo: 'chamada', id: r.senha.id });
    expect(estado.senhas.find((s: { status: string }) => s.status === 'chamando').numero).toBe('P002');
  });

  it('qualquer pessoa retira senha e todas as telas veem', async () => {
    const pessoa = await srv.conectar();
    const tv = await srv.conectar();
    const chegou = proximoEvento(tv);
    const r = await pessoa.emitWithAck('retirar', { tipo: 'N' });
    expect(r.senha.numero).toBe('N002');
    expect((await chegou).evento).toEqual({ tipo: 'retirada', id: r.senha.id });
  });

  it('sem login de atendente não dá para chamar, reiniciar nem ligar o automático', async () => {
    const pessoa = await srv.conectar();
    for (const ev of ['chamar', 'repetir', 'reiniciar']) {
      expect(await pessoa.emitWithAck(ev)).toEqual({ ok: false, erro: 'Entre como atendente para fazer isso.' });
    }
    expect((await pessoa.emitWithAck('auto', { ligado: true })).ok).toBe(false);
  });

  it('o atendente pode entrar depois de conectado (autenticar)', async () => {
    const s = await srv.conectar();
    expect((await s.emitWithAck('autenticar', { token: 'falso' })).ok).toBe(false);
    expect((await s.emitWithAck('autenticar', { token })).ok).toBe(true);
    expect((await s.emitWithAck('chamar')).ok).toBe(true);
  });

  it('valida os dados enviados', async () => {
    const s = await srv.conectar(token);
    expect((await s.emitWithAck('retirar', { tipo: 'X' })).erro).toMatch(/N \(normal\) ou P/);
    expect((await s.emitWithAck('restaurar', { senhas: 'nada' })).ok).toBe(false);
  });

  it('dois atendentes chamando ao mesmo tempo chamam senhas diferentes', async () => {
    const a = await srv.conectar(token);
    const b = await srv.conectar(token);
    const [ra, rb] = await Promise.all([a.emitWithAck('chamar'), b.emitWithAck('chamar')]);
    expect(new Set([ra.senha.numero, rb.senha.numero])).toEqual(new Set(['P002', 'N001']));
  });

  it('reiniciar e desfazer (restaurar)', async () => {
    const s = await srv.conectar(token);
    const copia = structuredClone(srv.servico.estado());
    await s.emitWithAck('reiniciar');
    expect(srv.servico.estado().senhas).toEqual([]);
    expect((await s.emitWithAck('restaurar', { contador: copia.contador, proximoGuiche: copia.proximoGuiche, senhas: copia.senhas })).ok).toBe(true);
    expect(srv.servico.estado().senhas).toHaveLength(3);
  });

  it('chamada automática: o servidor chama sozinho na hora marcada', async () => {
    const tv = await srv.conectar();
    const s = await srv.conectar(token);
    await s.emitWithAck('auto', { ligado: true });
    srv.servico.estado().auto.proximaEm = Date.now() - 1; // "passa o tempo"
    const chegou = proximoEvento(tv);
    await srv.servico.verificarAuto();
    expect((await chegou).evento.tipo).toBe('chamada');
  });

  it('conta quantas telas estão conectadas', async () => {
    const a = await srv.conectar();
    const total = new Promise<number>((r) => a.on('telas', (m: { total: number }) => { if (m.total === 2) r(m.total); }));
    await srv.conectar();
    expect(await total).toBe(2);
  });
});
