import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subir } from './ajuda.ts';

let srv: Awaited<ReturnType<typeof subir>>;
beforeAll(async () => { srv = await subir(); });
afterAll(() => srv.fechar());

describe('rotas HTTP', () => {
  it('saúde e estado inicial com as senhas de exemplo', async () => {
    await request(srv.url).get('/saude').expect(200, { status: 'ok', armazenamento: 'memoria' });
    const r = await request(srv.url).get('/estado').expect(200);
    expect(r.body.estado.senhas.map((s: { numero: string }) => s.numero)).toEqual(['P001', 'N001', 'P002']);
    expect(typeof r.body.agora).toBe('number');
  });

  it('login do atendente: certo, errado e vazio', async () => {
    const ok = await request(srv.url).post('/auth/atendente').send({ senha: 'senha-teste' }).expect(200);
    expect(ok.body.token).toMatch(/^ey/);
    await request(srv.url).post('/auth/atendente').send({ senha: 'errada' }).expect(401);
    await request(srv.url).post('/auth/atendente').send({}).expect(400);
  });

  it('estatísticas e rota inexistente', async () => {
    const r = await request(srv.url).get('/estatisticas').expect(200);
    expect(r.body).toMatchObject({ emEspera: 2, chamadas: 1 });
    await request(srv.url).get('/nada').expect(404);
  });
});
