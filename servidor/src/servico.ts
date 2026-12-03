// Junta a lógica da fila (fila.ts) com o lugar onde ela é guardada (repositorio.ts).
// - As operações rodam UMA DE CADA VEZ (fila de promessas): dois atendentes clicando
//   ao mesmo tempo não chamam a mesma senha.
// - Depois de cada mudança, avisa quem estiver ouvindo (o Socket.IO manda para todo mundo).
// - Cuida da chamada automática a cada 30 s.
import { estadoExemplo, Fila, INTERVALO_AUTO, type Estado, type Evento, type Senha, type Tipo } from './fila.ts';
import type { Repositorio } from './repositorio.ts';

export type Mudanca = { estado: Estado; evento: Evento };

export class ServicoFila {
  private fila!: Fila;
  private corrente: Promise<unknown> = Promise.resolve();
  private ouvintes: ((m: Mudanca) => void)[] = [];
  private relogioAuto: NodeJS.Timeout | null = null;

  constructor(private repo: Repositorio, private agora: () => number = Date.now) {}

  async iniciar() {
    const salvo = await this.repo.carregar();
    if (salvo) {
      this.fila = new Fila(salvo);
    } else {
      this.fila = new Fila(estadoExemplo(this.agora()));
      await this.repo.gravar(this.fila.estado, 'tudo');
    }
    if (this.fila.estado.auto.ligado) this.fila.estado.auto.proximaEm = this.agora() + INTERVALO_AUTO;
    this.relogioAuto = setInterval(() => void this.verificarAuto(), 1000);
    this.relogioAuto.unref();
  }

  parar() {
    if (this.relogioAuto) clearInterval(this.relogioAuto);
  }

  estado(): Estado { return this.fila.estado; }
  estatisticas() { return this.fila.estatisticas(); }
  aoMudar(fn: (m: Mudanca) => void) { this.ouvintes.push(fn); }

  // Coloca a operação na fila de execução e espera a vez dela
  private emOrdem<T>(fn: () => Promise<T>): Promise<T> {
    const resultado = this.corrente.then(fn, fn);
    this.corrente = resultado.catch(() => undefined);
    return resultado;
  }

  // Executa, grava e avisa. Se a gravação falhar, desfaz a mudança na memória.
  private async aplicar<T>(operacao: (f: Fila) => { evento: Evento; mudadas: Senha[] | 'tudo'; resultado: T }): Promise<T> {
    return this.emOrdem(async () => {
      const antes = structuredClone(this.fila.estado);
      const { evento, mudadas, resultado } = operacao(this.fila);
      try {
        await this.repo.gravar(this.fila.estado, mudadas);
      } catch (e) {
        this.fila.estado = antes;
        throw e;
      }
      const mudanca = { estado: this.fila.estado, evento };
      this.ouvintes.forEach((fn) => fn(mudanca));
      return resultado;
    });
  }

  retirar(tipo: Tipo) {
    return this.aplicar((f) => {
      const { senha, evento } = f.retirar(tipo, this.agora());
      return { evento, mudadas: [senha], resultado: senha };
    });
  }

  chamarProxima() {
    return this.aplicar((f) => {
      const { senha, atendida, evento } = f.chamarProxima(this.agora());
      return { evento, mudadas: [atendida, senha].filter((s): s is Senha => !!s), resultado: senha };
    });
  }

  repetirChamada() {
    return this.aplicar((f) => {
      const { senha, evento } = f.repetirChamada(this.agora());
      return { evento, mudadas: [], resultado: senha };
    });
  }

  reiniciar() {
    return this.aplicar((f) => ({ evento: f.reiniciar(), mudadas: 'tudo', resultado: null }));
  }

  restaurar(copia: Pick<Estado, 'contador' | 'proximoGuiche' | 'senhas'>) {
    return this.aplicar((f) => ({ evento: f.restaurar(copia), mudadas: 'tudo', resultado: null }));
  }

  ligarAuto(ligado: boolean) {
    return this.aplicar((f) => ({ evento: f.ligarAuto(ligado, this.agora()), mudadas: [], resultado: f.estado.auto }));
  }

  // Chamada automática: na hora marcada, chama a próxima (se houver alguém)
  async verificarAuto() {
    const { auto } = this.fila.estado;
    if (!auto.ligado || !auto.proximaEm || this.agora() < auto.proximaEm) return;
    if (!this.fila.emEspera().length && !this.fila.chamando()) {
      auto.proximaEm = this.agora() + INTERVALO_AUTO; // ninguém na fila: tenta de novo depois
      return;
    }
    await this.chamarProxima().catch((e) => console.error('Falha na chamada automática:', e));
  }
}
