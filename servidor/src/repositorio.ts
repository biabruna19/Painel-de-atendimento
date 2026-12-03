// Onde a fila fica guardada. Duas opções com a mesma interface:
//  - PostgreSQL (quando existe DATABASE_URL): sobrevive a reinícios do servidor;
//  - memória: para rodar sem banco (a fila recomeça quando o servidor reinicia).
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { Estado, Senha } from './fila.ts';

export interface Repositorio {
  readonly tipo: 'postgres' | 'memoria';
  carregar(): Promise<Estado | null>;
  // grava só as senhas que mudaram e a configuração; "tudo" troca a fila inteira
  gravar(estado: Estado, mudadas: Senha[] | 'tudo'): Promise<void>;
  saude(): Promise<boolean>;
  fechar(): Promise<void>;
}

const clonar = <T>(v: T): T => structuredClone(v);

export class RepositorioMemoria implements Repositorio {
  readonly tipo = 'memoria' as const;
  private dados: Estado | null = null;
  async carregar() { return this.dados ? clonar(this.dados) : null; }
  async gravar(estado: Estado) {
    // guarda só as últimas 500 senhas para não crescer sem limite
    this.dados = clonar({ ...estado, senhas: estado.senhas.slice(-500) });
  }
  async saude() { return true; }
  async fechar() {}
}

export class RepositorioPostgres implements Repositorio {
  readonly tipo = 'postgres' as const;
  private pool: pg.Pool;

  constructor(url: string) {
    // bancos na nuvem (Render, Neon) pedem SSL; o local não
    const local = /@(localhost|127\.0\.0\.1|banco)[:/]/.test(url);
    this.pool = new pg.Pool({ connectionString: url, max: 5, ssl: local ? undefined : { rejectUnauthorized: false } });
  }

  // Aplica, em ordem, os arquivos de sql/ que ainda não foram aplicados
  async migrar() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS migracao (nome text PRIMARY KEY, aplicada timestamptz NOT NULL DEFAULT now())');
    const pasta = fileURLToPath(new URL('../sql/', import.meta.url));
    const feitas = new Set((await this.pool.query('SELECT nome FROM migracao')).rows.map((r) => r.nome));
    for (const arquivo of readdirSync(pasta).filter((a) => a.endsWith('.sql')).sort()) {
      if (feitas.has(arquivo)) continue;
      const cliente = await this.pool.connect();
      try {
        await cliente.query('BEGIN');
        await cliente.query(readFileSync(pasta + arquivo, 'utf8'));
        await cliente.query('INSERT INTO migracao (nome) VALUES ($1)', [arquivo]);
        await cliente.query('COMMIT');
      } catch (e) {
        await cliente.query('ROLLBACK');
        throw e;
      } finally {
        cliente.release();
      }
    }
  }

  async carregar(): Promise<Estado | null> {
    const config = (await this.pool.query('SELECT * FROM fila_config WHERE id = 1')).rows[0];
    if (!config) return null;
    const { rows } = await this.pool.query('SELECT * FROM senha ORDER BY id');
    return {
      contador: { N: config.contador_n, P: config.contador_p },
      proximoGuiche: config.proximo_guiche,
      senhas: rows.map((r) => ({
        id: r.id, numero: r.numero, tipo: r.tipo, status: r.status, criada: r.criada.getTime(),
        ...(r.chamada ? { chamada: r.chamada.getTime() } : {}),
        ...(r.guiche ? { guiche: r.guiche } : {}),
      })),
      versao: 0,
      ultimoEvento: null,
      auto: { ligado: config.auto_ligado, proximaEm: null },
    };
  }

  async gravar(estado: Estado, mudadas: Senha[] | 'tudo') {
    const cliente = await this.pool.connect();
    try {
      // tudo numa transação: ou grava tudo, ou nada
      await cliente.query('BEGIN');
      await cliente.query(
        `INSERT INTO fila_config (id, contador_n, contador_p, proximo_guiche, auto_ligado) VALUES (1, $1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET contador_n = $1, contador_p = $2, proximo_guiche = $3, auto_ligado = $4`,
        [estado.contador.N, estado.contador.P, estado.proximoGuiche, estado.auto.ligado],
      );
      if (mudadas === 'tudo') await cliente.query('DELETE FROM senha');
      for (const s of mudadas === 'tudo' ? estado.senhas : mudadas) {
        await cliente.query(
          `INSERT INTO senha (id, numero, tipo, status, criada, chamada, guiche)
           VALUES ($1, $2, $3, $4, to_timestamp($5 / 1000.0), to_timestamp($6 / 1000.0), $7)
           ON CONFLICT (id) DO UPDATE SET status = $4, chamada = to_timestamp($6 / 1000.0), guiche = $7`,
          [s.id, s.numero, s.tipo, s.status, s.criada, s.chamada ?? null, s.guiche ?? null],
        );
      }
      await cliente.query('COMMIT');
    } catch (e) {
      await cliente.query('ROLLBACK');
      throw e;
    } finally {
      cliente.release();
    }
  }

  async saude() {
    await this.pool.query('SELECT 1');
    return true;
  }

  async fechar() { await this.pool.end(); }

  // usado pelos testes
  async limpar() { await this.pool.query('DROP TABLE IF EXISTS senha, fila_config, migracao'); }
}
