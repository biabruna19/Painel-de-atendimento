/*
 * Conexão com o servidor em tempo real (pasta servidor/).
 *
 * Com o servidor, a fila é uma só para todo mundo: o painel no computador do
 * atendente, a TV na sala de espera e o celular de quem retirou a senha se
 * atualizam na hora, mesmo sendo aparelhos diferentes.
 * Sem o servidor, o site funciona como antes (fila salva só neste navegador).
 *
 * Como escolher:
 *   - no GitHub Pages usa o servidor publicado (SERVIDOR_PUBLICADO, abaixo)
 *   - ?servidor=http://localhost:3434  usa outro servidor (fica salvo no navegador)
 *   - ?servidor=off                    modo local (fica salvo; ?servidor=padrao desfaz)
 */
(function () {
    const SERVIDOR_PUBLICADO = 'https://painel-tempo-real.onrender.com';
    const CHAVE_URL = 'hsc_servidor';
    const CHAVE_TOKEN = 'hsc_token_atendente';
    const LIMITE_MS = 10000; // servidor gratuito "dormindo" pode demorar para acordar

    const param = new URLSearchParams(location.search).get('servidor');
    if (param === 'off') localStorage.setItem(CHAVE_URL, 'off');
    else if (param === 'padrao') localStorage.removeItem(CHAVE_URL);
    else if (param) localStorage.setItem(CHAVE_URL, param.replace(/\/+$/, ''));
    const salvo = localStorage.getItem(CHAVE_URL);
    const padrao = location.hostname.endsWith('github.io') ? SERVIDOR_PUBLICADO : '';
    const url = salvo === 'off' ? '' : (salvo || padrao);

    const ouvintes = { estado: [], telas: [], situacao: [] };
    let socket = null;
    let situacao = url ? 'conectando' : 'local'; // conectando | aovivo | reconectando | local
    let telas = 0;
    let atendente = false;

    function mudarSituacao(nova) {
        situacao = nova;
        // com o servidor, a fila não fica "só neste navegador": ajusta o aviso de demonstração
        const aviso = document.querySelector('.aviso-demo [data-i18n^="demo.texto"]');
        if (aviso && window.I18N) {
            aviso.dataset.i18n = nova === 'local' ? 'demo.texto' : 'demo.texto.rt';
            aviso.textContent = I18N.t(aviso.dataset.i18n);
        }
        ouvintes.situacao.forEach(fn => fn(nova));
    }

    // carrega o cliente do Socket.IO direto do servidor (mesma versão, sem CDN)
    function carregarCliente() {
        return new Promise((ok, falha) => {
            if (window.io) return ok();
            const s = document.createElement('script');
            s.src = `${url}/socket.io/socket.io.js`;
            s.onload = ok;
            s.onerror = () => falha(new Error('servidor fora do ar'));
            document.head.appendChild(s);
        });
    }

    let primeiro = null;
    const pronto = !url ? Promise.resolve(false) : new Promise((resolver) => {
        const desistir = setTimeout(() => {
            // não respondeu a tempo: segue no modo local nesta visita
            if (socket) socket.close();
            mudarSituacao('local');
            window.TEMPO_REAL.falhou = true;
            resolver(false);
        }, LIMITE_MS);
        carregarCliente().then(() => {
            socket = window.io(url, { auth: { token: localStorage.getItem(CHAVE_TOKEN) || '' }, transports: ['websocket', 'polling'] });
            socket.on('estado', (m) => {
                if (!primeiro) { primeiro = m; clearTimeout(desistir); resolver(true); }
                if (situacao !== 'local') mudarSituacao('aovivo');
                ouvintes.estado.forEach(fn => fn(m));
            });
            socket.on('telas', (m) => { telas = m.total; ouvintes.telas.forEach(fn => fn(m.total)); });
            socket.on('connect', () => {
                // o token pode ter vencido: confere de novo a cada conexão
                const token = localStorage.getItem(CHAVE_TOKEN);
                if (token) socket.emit('autenticar', { token }, (r) => { atendente = !!r.ok; if (!r.ok) localStorage.removeItem(CHAVE_TOKEN); });
            });
            socket.on('disconnect', () => { if (situacao === 'aovivo') mudarSituacao('reconectando'); });
        }).catch(() => {
            clearTimeout(desistir);
            mudarSituacao('local');
            window.TEMPO_REAL.falhou = true;
            resolver(false);
        });
    });

    // envia um evento e devolve uma Promise com a resposta do servidor
    function emitir(evento, dados) {
        return new Promise((ok, falha) => {
            if (!socket || !socket.connected) return falha(new Error(I18N.t('rt.erro.conexao')));
            const tempo = setTimeout(() => falha(new Error(I18N.t('rt.erro.conexao'))), 8000);
            socket.emit(evento, dados || {}, (r) => {
                clearTimeout(tempo);
                if (r && r.ok) ok(r); else falha(new Error((r && r.erro) || I18N.t('rt.erro.conexao')));
            });
        });
    }

    async function entrar(senha) {
        const resposta = await fetch(`${url}/auth/atendente`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha }),
        }).catch(() => null);
        if (!resposta) throw new Error(I18N.t('rt.erro.conexao'));
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok) throw new Error(dados.erro || I18N.t('rt.erro.conexao'));
        localStorage.setItem(CHAVE_TOKEN, dados.token);
        await emitir('autenticar', { token: dados.token });
        atendente = true;
    }

    function sair() {
        localStorage.removeItem(CHAVE_TOKEN);
        atendente = false;
        if (socket) { socket.auth = { token: '' }; socket.disconnect().connect(); }
    }

    window.TEMPO_REAL = {
        url, pronto, falhou: false, emitir, entrar, sair,
        get ativo() { return situacao !== 'local'; },
        get situacao() { return situacao; },
        get telas() { return telas; },
        get atendente() { return atendente; },
        primeiroEstado: () => primeiro,
        aoEstado: (fn) => ouvintes.estado.push(fn),
        aoTelas: (fn) => ouvintes.telas.push(fn),
        aoMudarSituacao: (fn) => ouvintes.situacao.push(fn),
    };
})();
