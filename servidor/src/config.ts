import 'dotenv/config';

function obrigatoria(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ${nome} não definida. Veja o arquivo .env.example.`);
  return valor;
}

export const config = {
  // PORT é a variável que o Render usa; PORTA é a do .env
  porta: Number(process.env.PORT ?? process.env.PORTA ?? 3434),
  // sem DATABASE_URL a fila fica em memória
  bancoUrl: process.env.DATABASE_URL || null,
  jwtSegredo: obrigatoria('JWT_SEGREDO'),
  senhaAtendente: obrigatoria('SENHA_ATENDENTE'),
  origens: (process.env.ORIGENS_PERMITIDAS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
  emTeste: process.env.NODE_ENV === 'test',
};
