// Liga o servidor: escolhe onde guardar a fila (PostgreSQL ou memória) e começa a ouvir.
import { config } from './config.ts';
import { RepositorioMemoria, RepositorioPostgres, type Repositorio } from './repositorio.ts';
import { montar } from './server.ts';

async function principal() {
  let repo: Repositorio;
  if (config.bancoUrl) {
    const pg = new RepositorioPostgres(config.bancoUrl);
    await pg.migrar();
    repo = pg;
  } else {
    repo = new RepositorioMemoria();
  }
  const { http, io, servico } = await montar(repo);
  http.listen(config.porta, () => {
    console.log(`Painel em tempo real no ar em http://localhost:${config.porta} (fila em ${repo.tipo === 'postgres' ? 'PostgreSQL' : 'memória'})`);
  });
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sinal, () => {
      servico.parar();
      io.close();
      http.close(() => repo.fechar().finally(() => process.exit(0)));
    });
  }
}

principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
