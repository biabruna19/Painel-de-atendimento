import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { RepositorioPostgres } from '../src/repositorio.ts';
import { ServicoFila } from '../src/servico.ts';

const url = process.env.DATABASE_URL_TESTE!;
let repo: RepositorioPostgres;

beforeEach(async () => {
  repo = new RepositorioPostgres(url);
  await repo.limpar();
  await repo.migrar();
});
afterAll(() => repo?.fechar());

describe('PostgreSQL', () => {
  it('migração cria as tabelas e é idempotente', async () => {
    await repo.migrar(); // rodar de novo não quebra
    expect(await repo.saude()).toBe(true);
    expect(await repo.carregar()).toBeNull();
  });

  it('a fila sobrevive a um reinício do servidor', async () => {
    const s1 = new ServicoFila(repo);
    await s1.iniciar();
    await s1.retirar('N');
    await s1.chamarProxima();
    await s1.ligarAuto(true);
    s1.parar();

    // "reinicia": um serviço novo lendo do mesmo banco
    const s2 = new ServicoFila(repo);
    await s2.iniciar();
    const e = s2.estado();
    expect(e.senhas.map((s) => `${s.numero}:${s.status}`)).toEqual(['P001:atendida', 'N001:espera', 'P002:chamando', 'N002:espera']);
    expect(e.contador).toEqual({ N: 2, P: 2 });
    expect(e.auto.ligado).toBe(true);
    s2.parar();
  });

  it('reiniciar apaga as senhas do banco', async () => {
    const s = new ServicoFila(repo);
    await s.iniciar();
    await s.reiniciar();
    s.parar();
    expect((await repo.carregar())!.senhas).toEqual([]);
  });

  it('se o banco falhar, a mudança é desfeita na memória', async () => {
    const s = new ServicoFila(repo);
    await s.iniciar();
    const antes = s.estado().senhas.length;
    await repo.fechar(); // banco "cai"
    await expect(s.retirar('N')).rejects.toThrow();
    expect(s.estado().senhas.length).toBe(antes);
    s.parar();
    repo = new RepositorioPostgres(url); // para o afterAll fechar algo aberto
  });
});
