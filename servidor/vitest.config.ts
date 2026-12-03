import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      JWT_SEGREDO: 'segredo-dos-testes',
      SENHA_ATENDENTE: 'senha-teste',
      DATABASE_URL_TESTE: process.env.DATABASE_URL_TESTE ?? 'postgresql://postgres@127.0.0.1:5433/painel_teste',
    },
    fileParallelism: false,
    testTimeout: 15000,
  },
});
