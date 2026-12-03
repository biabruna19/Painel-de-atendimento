/*
 * Página da fila (fila.html): chamada atual, controles do atendente,
 * lista de espera, retirada de senha com comprovante e "acompanhar minha senha".
 * Quando a senha da pessoa é chamada, ela é avisada mesmo em outra aba
 * (notificação, vibração no celular e o título da aba piscando).
 */
(function () {
    const $ = (id) => document.getElementById(id);
    const t = (k, v) => I18N.t(k, v);
    const CHAVE_MINHA = 'hsc_minha_senha';
    const INTERVALO = 30; // segundos entre chamadas automáticas (como na versão original)
    let ultimaAnunciada = null;

    // Preferências do atendente
    const auto = $('autoAvancar');
    const som = $('somAtivo');
    auto.checked = localStorage.getItem('hsc_auto') !== '0';
    som.checked = localStorage.getItem('hsc_som') !== '0';
    auto.addEventListener('change', () => {
        if (FILA.remoto) {
            // no modo servidor quem chama sozinho é o servidor (vale para todas as telas)
            const querido = auto.checked;
            auto.checked = !querido;
            comoAtendente(() => FILA.ligarAuto(querido));
            return;
        }
        localStorage.setItem('hsc_auto', auto.checked ? '1' : '0'); restante = INTERVALO; desenharContagem();
    });
    som.addEventListener('change', () => localStorage.setItem('hsc_som', som.checked ? '1' : '0'));

    const nomeTipo = (s) => (s.tipo === 'P' ? t('fila.prioritario') : t('fila.normal'));
    const previsao = (minutos) => formatarHora(Date.now() + minutos * 60000);

    // ---------- Aviso de "é a sua vez" ----------
    const CHAVE_AVISADA = 'hsc_avisada';
    const tituloOriginal = () => document.title.replace(/^● .*? · /, '');
    let piscar = null;
    function pararPiscar() {
        if (!piscar) return;
        clearInterval(piscar.timer);
        document.title = piscar.titulo;
        piscar = null;
    }
    function piscarTitulo(texto) {
        pararPiscar();
        const titulo = tituloOriginal();
        let ligado = false;
        piscar = { titulo, timer: setInterval(() => { ligado = !ligado; document.title = ligado ? `${texto} · ${titulo}` : titulo; }, 1000) };
    }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pararPiscar(); });
    window.addEventListener('focus', pararPiscar);

    function avisarMinhaVez(senha) {
        if (sessionStorage.getItem(CHAVE_AVISADA) === String(senha.id)) return;
        sessionStorage.setItem(CHAVE_AVISADA, senha.id);
        if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
        if (document.visibilityState === 'visible') return;
        piscarTitulo(t('fila.aba', { s: senha.numero }));
        if ('Notification' in window && Notification.permission === 'granted') {
            try {
                const n = new Notification(t('fila.notif.titulo', { s: senha.numero }), {
                    body: t('fila.minha.vez', { g: senha.guiche }), icon: './favicon.svg', tag: 'hsc-senha', requireInteraction: true,
                });
                n.onclick = () => { window.focus(); n.close(); };
            } catch (e) { /* alguns celulares só permitem notificação por service worker */ }
        }
    }

    const botaoNotif = $('ativarNotificacoes');
    function desenharBotaoNotif() {
        botaoNotif.hidden = !('Notification' in window) || Notification.permission !== 'default';
    }
    botaoNotif.addEventListener('click', async () => {
        const resposta = await Notification.requestPermission();
        desenharBotaoNotif();
        avisoRapido(t(resposta === 'granted' ? 'fila.notif.ok' : 'fila.notif.negada'));
    });

    // ---------- Desenho ----------
    function desenharChamando(animar) {
        const atual = FILA.chamando();
        const caixa = $('chamandoConteudo');
        if (!atual) {
            caixa.innerHTML = `<p class="chamando-vazio">${t('fila.nenhum')}</p>`;
            return;
        }
        caixa.innerHTML = `
            <div class="chamando-numero ${animar ? 'troca' : ''}">
                <span class="etiqueta ${atual.tipo === 'P' ? 'etiqueta-prioridade' : ''}">${nomeTipo(atual)}</span>
                <strong>${atual.numero}</strong>
                <span class="guiche">${t('fila.guiche', { n: atual.guiche })}</span>
            </div>
            <p class="chamando-aviso">${t('fila.va')}</p>`;
        if (animar) {
            const painel = $('chamando');
            painel.classList.remove('pulsando'); void painel.offsetWidth; painel.classList.add('pulsando');
        }
    }

    function desenharLista() {
        const lista = FILA.emEspera();
        const minha = +sessionStorage.getItem(CHAVE_MINHA);
        $('listaEspera').innerHTML = lista.length
            ? lista.map((s, i) => `
                <li class="senha-item ${s.tipo === 'P' ? 'prioridade' : ''} ${s.id === minha ? 'minha' : ''}">
                    <span class="senha-posicao">${i + 1}</span>
                    <div><strong>${s.numero}</strong><p>${nomeTipo(s)}</p></div>
                    <small>${t('fila.desde', { h: formatarHora(s.criada) })}<br>~${FILA.minutosAte(i)} ${t('fila.min')}</small>
                </li>`).join('')
            : `<li class="vazio">${t('fila.vazia')}</li>`;
        $('proximaSenha').textContent = lista[0] ? lista[0].numero : '—';
        $('totalEspera').textContent = lista.length;
        $('tempoEstimado').textContent = FILA.tempoTotal();
        $('repetirChamada').disabled = !FILA.chamando();
        $('chamarProxima').disabled = !FILA.chamando() && !lista.length;
    }

    function desenharHistorico() {
        const itens = FILA.historico(5);
        $('historico').innerHTML = itens.length
            ? itens.map(s => `<li><strong>${s.numero}</strong><span>${t('fila.guiche', { n: s.guiche })} · ${formatarHora(s.chamada)}</span></li>`).join('')
            : `<li style="color:var(--tinta-3)">${t('fila.historico.vazio')}</li>`;
    }

    function desenharMinhaSenha() {
        const id = +sessionStorage.getItem(CHAVE_MINHA);
        const faixa = $('minhaSenha');
        const senha = id && FILA.estado().senhas.find(s => s.id === id);
        if (!senha || senha.status === 'atendida') { faixa.hidden = true; if (senha) sessionStorage.removeItem(CHAVE_MINHA); return; }
        faixa.hidden = false;
        $('minhaSenhaTitulo').textContent = t('fila.minha', { s: senha.numero });
        if (senha.status === 'chamando') {
            faixa.classList.add('chamada');
            $('minhaSenhaInfo').textContent = t('fila.minha.vez', { g: senha.guiche });
            botaoNotif.hidden = true;
            avisarMinhaVez(senha);
        } else {
            faixa.classList.remove('chamada');
            const pos = FILA.posicao(id);
            $('minhaSenhaInfo').textContent = pos === 0 ? t('fila.minha.proximo') : t('fila.minha.prev', { n: pos, h: previsao(FILA.minutosAte(pos)) });
            desenharBotaoNotif();
        }
    }

    function desenharTudo(animar) {
        desenharChamando(animar);
        desenharLista();
        desenharHistorico();
        desenharMinhaSenha();
    }

    // ---------- Chamadas ----------
    function tratarEvento(evento) {
        if (!evento || evento.tipo !== 'chamada') return;
        const chave = `${evento.id}-${evento.quando}`;
        if (chave === ultimaAnunciada || FILA.agora() - evento.quando > 8000) return;
        ultimaAnunciada = chave;
        const senha = FILA.estado().senhas.find(s => s.id === evento.id);
        CHAMADA.anunciar(senha, { somAtivo: som.checked });
    }

    // ---------- Servidor em tempo real: situação e login do atendente ----------
    const RT = window.TEMPO_REAL;
    const ehAtendente = () => !FILA.remoto || (RT && RT.atendente);
    const erro = (e) => avisoRapido(e && e.message ? e.message : t('rt.erro.conexao'));
    // no modo servidor, só quem entrou como atendente chama senhas
    function comoAtendente(acao) {
        if (ehAtendente()) return Promise.resolve().then(acao).catch(erro);
        abrirLogin(acao);
        return Promise.resolve();
    }

    const situacao = document.createElement('div');
    situacao.className = 'rt-barra';
    situacao.innerHTML = `<span class="rt-situacao" id="rtSituacao" role="status"></span><button type="button" class="botao botao-contorno botao-pequeno" id="rtAtendente" hidden></button>`;
    $('abrirTv').before(situacao);
    function desenharSituacao() {
        const st = RT ? RT.situacao : 'local';
        const el = $('rtSituacao');
        el.className = `rt-situacao rt-${st}`;
        el.textContent = st === 'aovivo' ? t('rt.aovivo', { n: Math.max(1, RT.telas) })
            : st === 'conectando' ? t('rt.conectando') : st === 'reconectando' ? t('rt.reconectando') : t('rt.local');
        el.title = st === 'local' ? t('rt.local.dica') : t('rt.aovivo.dica');
        const b = $('rtAtendente');
        b.hidden = !FILA.remoto;
        b.textContent = RT && RT.atendente ? t('rt.sair') : t('rt.login.titulo');
    }
    if (RT) { RT.aoMudarSituacao(desenharSituacao); RT.aoTelas(desenharSituacao); }
    $('rtAtendente').addEventListener('click', () => {
        if (RT.atendente) { RT.sair(); desenharSituacao(); avisoRapido(t('rt.saiu')); }
        else abrirLogin(null);
    });

    // janela de login (criada aqui para não mexer no HTML de quem usa o modo local)
    const login = document.createElement('div');
    login.className = 'janela'; login.id = 'janelaLogin'; login.hidden = true;
    login.setAttribute('role', 'dialog'); login.setAttribute('aria-modal', 'true'); login.setAttribute('aria-labelledby', 'loginTitulo');
    login.innerHTML = `<form class="janela-caixa rt-login" id="formLogin">
        <button type="button" class="janela-fechar" data-fechar-login aria-label="${t('comp.fechar')}">${ICONE_FECHAR()}</button>
        <h2 id="loginTitulo"></h2><p id="loginTexto"></p>
        <label for="loginSenha" id="loginRotulo"></label>
        <input id="loginSenha" type="password" autocomplete="current-password" required>
        <p class="rt-erro" id="loginErro" role="alert"></p>
        <p class="rt-demo" id="loginDemo"></p>
        <div class="janela-acoes"><button type="submit" class="botao botao-primario" id="loginEntrar"></button></div>
    </form>`;
    document.body.appendChild(login);
    function ICONE_FECHAR() { return '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'; }
    let depoisDoLogin = null, focoLogin = null;
    function abrirLogin(acao) {
        depoisDoLogin = acao;
        $('loginTitulo').textContent = t('rt.login.titulo');
        $('loginTexto').textContent = t('rt.login.texto');
        $('loginRotulo').textContent = t('rt.login.senha');
        $('loginDemo').textContent = t('rt.login.demo');
        $('loginEntrar').textContent = t('rt.login.entrar');
        $('loginErro').textContent = '';
        $('loginSenha').value = '';
        focoLogin = document.activeElement;
        login.hidden = false;
        $('loginSenha').focus();
    }
    function fecharLogin() { login.hidden = true; if (focoLogin) focoLogin.focus(); }
    login.querySelector('[data-fechar-login]').addEventListener('click', fecharLogin);
    login.addEventListener('click', (e) => { if (e.target === login) fecharLogin(); });
    login.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharLogin(); });
    $('formLogin').addEventListener('submit', async (e) => {
        e.preventDefault();
        $('loginEntrar').disabled = true;
        try {
            await RT.entrar($('loginSenha').value);
            fecharLogin();
            desenharSituacao(); desenharLista(); desenharContagem();
            avisoRapido(t('rt.login.ok'));
            if (depoisDoLogin) Promise.resolve().then(depoisDoLogin).catch(erro);
        } catch (err) {
            $('loginErro').textContent = err.message;
            $('loginSenha').select();
        } finally {
            $('loginEntrar').disabled = false;
        }
    });

    $('chamarProxima').addEventListener('click', () => comoAtendente(() => { restante = INTERVALO; return FILA.chamarProxima(); }));
    $('repetirChamada').addEventListener('click', () => comoAtendente(() => FILA.repetirChamada()));
    // Reiniciar sem janela de confirmação: a fila some na hora e dá para desfazer
    $('reiniciarFila').addEventListener('click', () => comoAtendente(async () => {
        const copia = FILA.copia();
        const minha = sessionStorage.getItem(CHAVE_MINHA);
        if (!copia.senhas.length) return;
        await FILA.reiniciar();
        sessionStorage.removeItem(CHAVE_MINHA);
        avisoRapido(t('fila.reiniciada'), {
            acao: t('aviso.desfazer'),
            aoAcionar: () => Promise.resolve(FILA.restaurar(copia)).then(() => {
                if (minha) sessionStorage.setItem(CHAVE_MINHA, minha);
                desenharTudo(false);
                avisoRapido(t('fila.restaurada'));
            }).catch(erro),
        });
    }));

    FILA.aoMudar((estado, evento) => {
        desenharTudo(evento && evento.tipo === 'chamada');
        tratarEvento(evento);
        if (FILA.remoto) { auto.checked = !!(estado.auto && estado.auto.ligado); desenharSituacao(); desenharContagem(); }
    });

    // ---------- Retirar senha + comprovante ----------
    const janela = $('janelaSenha');
    let focoAnterior = null;
    function abrirComprovante(senha) {
        const pos = FILA.posicao(senha.id);
        $('compMarca').innerHTML = window.MARCA_HSC;
        I18N.aplicar($('compMarca'));
        $('compNumero').textContent = senha.numero;
        $('compTipo').textContent = nomeTipo(senha);
        $('compPosicao').textContent = t('fila.posicao', { n: pos + 1 });
        $('compTempo').textContent = `~${FILA.minutosAte(pos)} ${t('fila.min')}`;
        $('compPrevisto').textContent = previsao(FILA.minutosAte(pos));
        $('compHora').textContent = formatarHora(senha.criada);
        focoAnterior = document.activeElement;
        janela.hidden = false;
        janela.querySelector('[data-fechar]').focus();
    }
    function fecharComprovante() { janela.hidden = true; if (focoAnterior) focoAnterior.focus(); }
    document.querySelectorAll('[data-retirar]').forEach(b => b.addEventListener('click', () => {
        b.disabled = true;
        // no modo servidor a senha chega numa Promise; no local, na hora
        Promise.resolve(FILA.retirar(b.dataset.retirar)).then((senha) => {
            sessionStorage.setItem(CHAVE_MINHA, senha.id);
            desenharTudo(false);
            abrirComprovante(senha);
        }).catch(erro).finally(() => { b.disabled = false; });
    }));
    janela.querySelectorAll('[data-fechar]').forEach(b => b.addEventListener('click', fecharComprovante));
    janela.addEventListener('click', (e) => { if (e.target === janela) fecharComprovante(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !janela.hidden) fecharComprovante(); });
    // ---------- Atalhos de teclado para quem atende ----------
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !janela.hidden) return;
        const alvo = e.target;
        if (alvo.closest && alvo.closest('input, textarea, select, button, a, [contenteditable="true"]')) {
            // Espaço/Enter em um botão ou link continuam fazendo o normal
            if (e.key === ' ' || e.key === 'Enter' || alvo.matches('input, textarea, select, [contenteditable="true"]')) return;
        }
        const tecla = e.key.toLowerCase();
        const clicar = (el) => { if (el && !el.disabled) { e.preventDefault(); el.click(); } };
        if (e.key === ' ' || e.key === 'ArrowRight') clicar($('chamarProxima'));
        else if (tecla === 'r') clicar($('repetirChamada'));
        else if (tecla === 'n') clicar(document.querySelector('[data-retirar="N"]'));
        else if (tecla === 'p') clicar(document.querySelector('[data-retirar="P"]'));
    });

    $('imprimirSenha').addEventListener('click', () => window.print());
    $('esquecerSenha').addEventListener('click', () => { sessionStorage.removeItem(CHAVE_MINHA); desenharTudo(false); });

    // ---------- Chamada automática a cada 30 s ----------
    let restante = INTERVALO;
    function desenharContagem() {
        if (FILA.remoto) {
            const a = FILA.estado().auto || {};
            const s = a.ligado && a.proximaEm ? Math.max(0, Math.ceil((a.proximaEm - FILA.agora()) / 1000)) : null;
            $('contagemAuto').textContent = s === null ? '' : t('fila.auto.em', { s });
            return;
        }
        $('contagemAuto').textContent = auto.checked ? t('fila.auto.em', { s: restante }) : '';
    }
    setInterval(() => {
        $('relogio').textContent = new Date().toLocaleTimeString(I18N.local(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        // só a aba visível chama automaticamente (evita duas abas chamando ao mesmo tempo)
        if (!FILA.remoto && auto.checked && document.visibilityState === 'visible') {
            restante -= 1;
            if (restante <= 0) {
                restante = INTERVALO;
                if (FILA.emEspera().length || FILA.chamando()) FILA.chamarProxima();
            }
        }
        desenharContagem();
    }, 1000);

    I18N.aoTrocar(() => { desenharTudo(false); desenharContagem(); desenharSituacao(); });
    desenharTudo(false);
    desenharContagem();
    desenharSituacao();
    if (RT) RT.pronto.then((ok) => { if (!ok && RT.falhou) avisoRapido(t('rt.lento'), { duracao: 9000 }); });
})();
