// Validação do que chega pelo HTTP e pelo WebSocket
import { z } from 'zod';
import { GUICHES } from './fila.ts';

export const login = z.object({ senha: z.string({ error: 'Senha é obrigatória.' }).min(1, 'Senha é obrigatória.').max(100) });
export const retirar = z.object({ tipo: z.enum(['N', 'P'], { error: 'Tipo deve ser N (normal) ou P (prioritária).' }) });
export const auto = z.object({ ligado: z.boolean() });

const senha = z.object({
  id: z.number().int().positive(),
  numero: z.string().regex(/^[NP]\d{3,}$/),
  tipo: z.enum(['N', 'P']),
  status: z.enum(['espera', 'chamando', 'atendida']),
  criada: z.number().int().positive(),
  chamada: z.number().int().positive().optional(),
  guiche: z.number().int().min(1).max(GUICHES).optional(),
});

export const restaurar = z
  .object({
    contador: z.object({ N: z.number().int().min(0), P: z.number().int().min(0) }),
    proximoGuiche: z.number().int().min(1).max(GUICHES),
    senhas: z.array(senha).max(500),
  })
  .refine((c) => new Set(c.senhas.map((s) => s.id)).size === c.senhas.length, 'Senhas repetidas.')
  .refine((c) => c.senhas.filter((s) => s.status === 'chamando').length <= 1, 'Só uma senha pode estar sendo chamada.');
