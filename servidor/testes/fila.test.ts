import { describe, expect, it } from 'vitest';
import { estadoVazio, Fila, LIMITE_ESPERA } from '../src/fila.ts';

const nova = () => new Fila(estadoVazio());

describe('regras da fila', () => {
  it('numera cada tipo separado: N001, N002, P001', () => {
    const f = nova();
    expect([f.retirar('N', 1).senha.numero, f.retirar('N', 2).senha.numero, f.retirar('P', 3).senha.numero]).toEqual(['N001', 'N002', 'P001']);
  });

  it('prioritários primeiro; dentro do tipo, quem chegou antes', () => {
    const f = nova();
    f.retirar('N', 1); f.retirar('P', 2); f.retirar('N', 3); f.retirar('P', 4);
    expect(f.emEspera().map((s) => s.numero)).toEqual(['P001', 'P002', 'N001', 'N002']);
  });

  it('chamar finaliza a atual e reveza os 3 guichês', () => {
    const f = nova();
    for (let i = 0; i < 4; i++) f.retirar('N', i);
    const guiches = [1, 2, 3, 4].map((t) => f.chamarProxima(t * 10).senha!.guiche);
    expect(guiches).toEqual([1, 2, 3, 1]);
    expect(f.estado.senhas.filter((s) => s.status === 'atendida')).toHaveLength(3);
    expect(f.chamando()?.numero).toBe('N004');
  });

  it('fila vazia: chamar devolve "vazia" e repetir dá erro', () => {
    const f = nova();
    expect(f.chamarProxima(1).evento).toEqual({ tipo: 'vazia' });
    expect(() => f.repetirChamada(1)).toThrow('Nenhuma senha');
  });

  it('repetir não muda a fila, só gera uma nova chamada', () => {
    const f = nova();
    f.retirar('P', 1); f.chamarProxima(2);
    const { evento } = f.repetirChamada(5);
    expect(evento).toMatchObject({ tipo: 'chamada', repetida: true, quando: 5 });
    expect(f.chamando()?.numero).toBe('P001');
  });

  it('cada mudança aumenta a versão', () => {
    const f = nova();
    f.retirar('N', 1); f.chamarProxima(2); f.reiniciar();
    expect(f.estado.versao).toBe(3);
    expect(f.estado.senhas).toEqual([]);
  });

  it('chamada automática marca a próxima hora a cada chamada', () => {
    const f = nova();
    f.ligarAuto(true, 1000);
    expect(f.estado.auto).toEqual({ ligado: true, proximaEm: 31_000 });
    f.retirar('N', 2000); f.chamarProxima(5000);
    expect(f.estado.auto.proximaEm).toBe(35_000);
  });

  it('limita o tamanho da fila', () => {
    const f = nova();
    for (let i = 0; i < LIMITE_ESPERA; i++) f.retirar('N', i);
    expect(() => f.retirar('P', 1)).toThrow('fila está cheia');
  });

  it('estatísticas: tempo médio de espera em minutos', () => {
    const f = nova();
    f.retirar('N', 0); f.chamarProxima(10 * 60_000);
    expect(f.estatisticas()).toEqual({ emEspera: 0, chamadas: 1, esperaMediaMinutos: { N: 10, P: null } });
  });
});
