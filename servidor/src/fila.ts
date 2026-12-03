// Regras da fila de atendimento, iguais às do site (js/fila.js).
// Esta classe só mexe no estado em memória e não sabe nada de banco ou de rede:
// por isso é fácil de testar (veja testes/fila.test.ts).

export type Tipo = 'N' | 'P';
export type Status = 'espera' | 'chamando' | 'atendida';

export type Senha = {
  id: number;
  numero: string; // "N004", "P002"
  tipo: Tipo;
  status: Status;
  criada: number; // data em milissegundos (Date.now())
  chamada?: number;
  guiche?: number;
};

export type Evento =
  | { tipo: 'retirada'; id: number }
  | { tipo: 'chamada'; id: number; quando: number; repetida?: boolean }
  | { tipo: 'vazia' }
  | { tipo: 'reiniciada' }
  | { tipo: 'restaurada' }
  | { tipo: 'auto'; ligado: boolean };

export type Estado = {
  contador: { N: number; P: number };
  proximoGuiche: number;
  senhas: Senha[];
  versao: number;
  ultimoEvento: Evento | null;
  // chamada automática: quando ligada, o servidor chama a próxima a cada INTERVALO_AUTO
  auto: { ligado: boolean; proximaEm: number | null };
};

export const GUICHES = 3;
export const MINUTOS: Record<Tipo, number> = { N: 5, P: 8 };
export const INTERVALO_AUTO = 30_000; // 30 s, como no site
export const LIMITE_ESPERA = 300; // no máximo 300 senhas esperando ao mesmo tempo

export function estadoVazio(): Estado {
  return { contador: { N: 0, P: 0 }, proximoGuiche: 1, senhas: [], versao: 0, ultimoEvento: null, auto: { ligado: false, proximaEm: null } };
}

// Algumas senhas para a demonstração não começar vazia (igual ao site)
export function estadoExemplo(agora: number): Estado {
  return {
    ...estadoVazio(),
    contador: { N: 1, P: 2 },
    proximoGuiche: 2,
    senhas: [
      { id: 1, numero: 'P001', tipo: 'P', status: 'chamando', criada: agora - 600_000, chamada: agora - 60_000, guiche: 1 },
      { id: 2, numero: 'N001', tipo: 'N', status: 'espera', criada: agora - 500_000 },
      { id: 3, numero: 'P002', tipo: 'P', status: 'espera', criada: agora - 400_000 },
    ],
  };
}

export class ErroFila extends Error {}

export class Fila {
  constructor(public estado: Estado) {}

  // prioritários primeiro; dentro de cada tipo, quem chegou antes
  emEspera(): Senha[] {
    return this.estado.senhas
      .filter((s) => s.status === 'espera')
      .sort((a, b) => (a.tipo === b.tipo ? a.criada - b.criada || a.id - b.id : a.tipo === 'P' ? -1 : 1));
  }

  chamando(): Senha | null {
    return this.estado.senhas.find((s) => s.status === 'chamando') ?? null;
  }

  private proximoId(): number {
    return this.estado.senhas.reduce((m, s) => Math.max(m, s.id), 0) + 1;
  }

  private registrar(evento: Evento): Evento {
    this.estado.versao += 1;
    this.estado.ultimoEvento = evento;
    return evento;
  }

  retirar(tipo: Tipo, agora: number): { senha: Senha; evento: Evento } {
    if (this.emEspera().length >= LIMITE_ESPERA) throw new ErroFila('A fila está cheia. Tente de novo em alguns minutos.');
    this.estado.contador[tipo] += 1;
    const senha: Senha = {
      id: this.proximoId(),
      numero: tipo + String(this.estado.contador[tipo]).padStart(3, '0'),
      tipo,
      status: 'espera',
      criada: agora,
    };
    this.estado.senhas.push(senha);
    return { senha, evento: this.registrar({ tipo: 'retirada', id: senha.id }) };
  }

  // Finaliza quem está sendo atendido e chama a próxima, no próximo guichê
  chamarProxima(agora: number): { senha: Senha | null; atendida: Senha | null; evento: Evento } {
    const atendida = this.chamando();
    if (atendida) atendida.status = 'atendida';
    const senha = this.emEspera()[0] ?? null;
    if (senha) {
      senha.status = 'chamando';
      senha.chamada = agora;
      senha.guiche = this.estado.proximoGuiche;
      this.estado.proximoGuiche = (this.estado.proximoGuiche % GUICHES) + 1;
    }
    if (this.estado.auto.ligado) this.estado.auto.proximaEm = agora + INTERVALO_AUTO;
    const evento = this.registrar(senha ? { tipo: 'chamada', id: senha.id, quando: agora } : { tipo: 'vazia' });
    return { senha, atendida, evento };
  }

  repetirChamada(agora: number): { senha: Senha; evento: Evento } {
    const senha = this.chamando();
    if (!senha) throw new ErroFila('Nenhuma senha está sendo chamada.');
    return { senha, evento: this.registrar({ tipo: 'chamada', id: senha.id, quando: agora, repetida: true }) };
  }

  reiniciar(): Evento {
    const auto = this.estado.auto;
    this.estado = { ...estadoVazio(), versao: this.estado.versao, auto };
    return this.registrar({ tipo: 'reiniciada' });
  }

  // "Desfazer" depois de reiniciar: volta as senhas e os contadores enviados
  restaurar(copia: Pick<Estado, 'contador' | 'proximoGuiche' | 'senhas'>): Evento {
    this.estado.contador = { ...copia.contador };
    this.estado.proximoGuiche = copia.proximoGuiche;
    this.estado.senhas = copia.senhas.map((s) => ({ ...s }));
    return this.registrar({ tipo: 'restaurada' });
  }

  ligarAuto(ligado: boolean, agora: number): Evento {
    this.estado.auto = { ligado, proximaEm: ligado ? agora + INTERVALO_AUTO : null };
    return this.registrar({ tipo: 'auto', ligado });
  }

  // Números para o painel: atendidos e tempo médio de espera por tipo
  estatisticas() {
    const chamadas = this.estado.senhas.filter((s) => s.chamada);
    const media = (tipo: Tipo) => {
      const l = chamadas.filter((s) => s.tipo === tipo);
      return l.length ? Math.round(l.reduce((t, s) => t + (s.chamada! - s.criada), 0) / l.length / 60_000) : null;
    };
    return {
      emEspera: this.emEspera().length,
      chamadas: chamadas.length,
      esperaMediaMinutos: { N: media('N'), P: media('P') },
    };
  }
}
