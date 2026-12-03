import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { conferirSenha, criarLimite, gerarToken } from './auth.ts';
import { config } from './config.ts';
import * as esquemas from './esquemas.ts';
import type { Repositorio } from './repositorio.ts';
import type { ServicoFila } from './servico.ts';

export const origemCors = config.origens.length ? config.origens : true;

// Rotas HTTP. O que acontece ao vivo (retirar, chamar...) fica no tempo-real.ts.
export function criarApp(servico: ServicoFila, repo: Repositorio) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: origemCors }));
  app.use(express.json({ limit: '200kb' }));

  app.get('/', (_req, res) => {
    res.json({ servidor: 'Painel de Atendimento · tempo real', armazenamento: repo.tipo, websocket: '/socket.io', rotas: ['/saude', '/estado', '/estatisticas', 'POST /auth/atendente'] });
  });

  app.get('/saude', async (_req, res) => {
    await repo.saude();
    res.json({ status: 'ok', armazenamento: repo.tipo });
  });

  // Fotografia da fila (o site recebe isso também pelo WebSocket ao conectar)
  app.get('/estado', (_req, res) => { res.json({ estado: servico.estado(), agora: Date.now() }); });
  app.get('/estatisticas', (_req, res) => { res.json(servico.estatisticas()); });

  const limite = criarLimite(config.emTeste ? 1000 : 10, 15 * 60_000);
  app.post('/auth/atendente', (req, res) => {
    if (!limite(req.ip ?? '?')) {
      res.status(429).json({ erro: 'Muitas tentativas. Espere alguns minutos.' });
      return;
    }
    const { senha } = esquemas.login.parse(req.body);
    if (!conferirSenha(senha)) {
      res.status(401).json({ erro: 'Senha do atendente incorreta.' });
      return;
    }
    res.json({ token: gerarToken() });
  });

  app.use((req, res) => { res.status(404).json({ erro: `Rota ${req.method} ${req.path} não existe.` }); });
  app.use((erro: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (erro instanceof ZodError) {
      res.status(400).json({ erro: erro.issues.map((i) => i.message).join(' ') });
      return;
    }
    if ((erro as { type?: string })?.type === 'entity.parse.failed') {
      res.status(400).json({ erro: 'O corpo da requisição não é um JSON válido.' });
      return;
    }
    console.error(erro);
    res.status(500).json({ erro: 'Erro interno.' });
  });
  return app;
}
