import { timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from './config.ts';

// Login do atendente: uma senha só (é um painel de balcão) que vira um token por 12 h.
export function conferirSenha(tentativa: string): boolean {
  const a = Buffer.from(String(tentativa));
  const b = Buffer.from(config.senhaAtendente);
  // comparação em tempo constante: não dá para adivinhar a senha medindo a demora
  return a.length === b.length && timingSafeEqual(a, b);
}

export const gerarToken = () => jwt.sign({ papel: 'atendente' }, config.jwtSegredo, { expiresIn: '12h' });

export function tokenValido(token: unknown): boolean {
  if (typeof token !== 'string' || !token) return false;
  try {
    return (jwt.verify(token, config.jwtSegredo) as jwt.JwtPayload).papel === 'atendente';
  } catch {
    return false;
  }
}

// Limite simples de ações por chave (IP ou conexão) dentro de uma janela de tempo
export function criarLimite(maximo: number, janelaMs: number) {
  const registros = new Map<string, { conta: number; reinicia: number }>();
  return (chave: string): boolean => {
    const agora = Date.now();
    const r = registros.get(chave);
    if (!r || r.reinicia < agora) {
      registros.set(chave, { conta: 1, reinicia: agora + janelaMs });
      return true;
    }
    r.conta += 1;
    return r.conta <= maximo;
  };
}
