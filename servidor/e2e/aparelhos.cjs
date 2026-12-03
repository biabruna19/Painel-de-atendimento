// Teste de ponta a ponta: o site com o servidor em tempo real, em 3 "aparelhos"
// (navegadores separados, sem nada em comum além do servidor).
// Uso (na pasta servidor/):  npm run build && npm run test:site
require('dotenv/config');
const path = require('path');
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const SITE = path.resolve(__dirname, '../..');
const PORTA_API = 3497, PORTA_SITE = 8797;
const API = `http://127.0.0.1:${PORTA_API}`, B = `http://127.0.0.1:${PORTA_SITE}/`;
let falhas = 0; const ok = (c, m) => { if (!c) falhas++; console.log((c ? '✅ ' : '❌ ') + m); };
const espera = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  // servidor em memória (o PostgreSQL já é coberto pelos testes do Vitest)
  const env = { ...process.env, DATABASE_URL: '', JWT_SEGREDO: 'segredo-e2e', SENHA_ATENDENTE: 'atendente2026', PORTA: String(PORTA_API), ORIGENS_PERMITIDAS: '' };
  const api = spawn('node', ['dist/index.js'], { cwd: path.resolve(__dirname, '..'), env, stdio: 'ignore' });
  const site = spawn('python3', ['-m', 'http.server', String(PORTA_SITE), '--bind', '127.0.0.1'], { cwd: SITE, stdio: 'ignore' });
  await espera(1500);
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const erros = [];
  const aparelho = async (nome, opcoes = {}) => {
    const ctx = await b.newContext({ locale: 'pt-BR', ...opcoes });
    await ctx.route(/translate\.google|fonts\.g/, r => r.abort());
    const p = await ctx.newPage();
    p.on('pageerror', e => erros.push(`${nome}: ${e.message}`));
    return p;
  };

  const atendente = await aparelho('atendente', { viewport: { width: 1366, height: 860 } });
  const tv = await aparelho('tv', { viewport: { width: 1920, height: 1080 } });
  const celular = await aparelho('celular', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  await atendente.goto(B + `fila.html?servidor=${API}`); await espera(1200);
  await tv.goto(B + `tv.html?servidor=${API}`); await espera(800);
  await tv.click('#tvSomNao');
  await celular.goto(B + `fila.html?servidor=${API}`); await espera(1200);

  ok(await atendente.evaluate(() => FILA.remoto), 'painel conectado ao servidor');
  ok((await atendente.locator('#rtSituacao').innerText()).includes('3 telas'), 'mostra "3 telas conectadas": ' + await atendente.locator('#rtSituacao').innerText());
  ok((await tv.locator('.rt-tv').innerText()) === 'Ao vivo', 'TV mostra o selo "Ao vivo"');

  // celular retira senha e o atendente vê na hora
  await celular.click('[data-retirar="N"]'); await espera(700);
  ok((await celular.locator('#compNumero').innerText()) === 'N002', 'celular retirou a senha N002 (numerada pelo servidor)');
  await celular.click('#janelaSenha [data-fechar] >> nth=1'); await espera(200);
  ok((await atendente.locator('#listaEspera').innerText()).includes('N002'), 'a senha aparece na hora na lista do atendente');

  // chamar exige login
  await atendente.click('#chamarProxima'); await espera(400);
  ok(await atendente.locator('#janelaLogin').isVisible(), 'chamar sem login abre a janela do atendente');
  await atendente.fill('#loginSenha', 'errada'); await atendente.click('#loginEntrar'); await espera(500);
  ok((await atendente.locator('#loginErro').innerText()).includes('incorreta'), 'senha errada avisa');
  await atendente.fill('#loginSenha', 'atendente2026'); await atendente.click('#loginEntrar'); await espera(1000);
  ok(!(await atendente.locator('#janelaLogin').isVisible()), 'login certo fecha a janela');
  ok((await tv.locator('#tvChamada strong').innerText()) === 'P002', 'depois do login a chamada acontece e a TV mostra P002');

  // chama de novo até a senha do celular
  await atendente.click('#chamarProxima'); await espera(800);
  ok((await tv.locator('#tvChamada strong').innerText()) === 'N001', 'TV atualiza a cada chamada (N001)');
  await atendente.click('#chamarProxima'); await espera(900);
  ok((await tv.locator('#tvChamada strong').innerText()) === 'N002', 'TV mostra N002');
  ok(await celular.locator('#minhaSenha.chamada').isVisible() && (await celular.locator('#minhaSenhaInfo').innerText()).includes('guichê'), 'o celular de quem retirou N002 é avisado: "' + await celular.locator('#minhaSenhaInfo').innerText() + '"');

  // celular não consegue chamar senhas
  await celular.click('#chamarProxima'); await espera(400);
  ok(await celular.locator('#janelaLogin').isVisible(), 'no celular, chamar pede a senha do atendente');
  await celular.keyboard.press('Escape');

  // chamada automática pelo servidor
  await atendente.click('label:has(#autoAvancar)'); await espera(800);
  ok(await atendente.locator('#autoAvancar').isChecked() && (await atendente.locator('#contagemAuto').innerText()).includes('próxima em'), 'liga a chamada automática no servidor: ' + await atendente.locator('#contagemAuto').innerText());
  await celular.reload(); await espera(1500);
  ok(await celular.locator('#autoAvancar').isChecked(), 'outro aparelho vê a chamada automática ligada');

  // reiniciar e desfazer
  await atendente.click('#reiniciarFila'); await espera(800);
  ok((await tv.locator('#tvChamada strong').innerText()) === '—', 'reiniciar limpa a TV');
  await atendente.locator('.aviso-acao', { hasText: 'Desfazer' }).first().click(); await espera(900);
  ok((await tv.locator('#tvChamada strong').innerText()) === 'N002', 'desfazer volta a fila em todos os aparelhos');

  // queda e volta do servidor
  api.kill(); await espera(1500);
  ok((await atendente.locator('#rtSituacao').innerText()).includes('Reconectando'), 'servidor caiu: mostra "Reconectando…"');
  const api2 = spawn('node', ['dist/index.js'], { cwd: path.resolve(__dirname, '..'), env, stdio: 'ignore' });
  await espera(4500);
  ok((await atendente.locator('#rtSituacao').innerText()).includes('Ao vivo'), 'servidor voltou: reconecta sozinho');

  // modo local continua funcionando
  const local = await aparelho('local');
  await local.goto(B + 'fila.html?servidor=off'); await espera(800);
  ok(!(await local.evaluate(() => FILA.remoto)) && (await local.locator('#rtSituacao').innerText()) === 'Modo local', '?servidor=off: modo local');
  await local.click('#chamarProxima'); await espera(300);
  ok(!(await local.locator('#janelaLogin').isVisible()), 'no modo local não precisa de login');

  // servidor fora do ar desde o começo
  api2.kill(); await espera(500);
  const semServidor = await aparelho('sem servidor');
  await semServidor.goto(B + `fila.html?servidor=${API}`); await espera(1500);
  ok((await semServidor.locator('#rtSituacao').innerText()) === 'Modo local', 'servidor fora do ar: cai para o modo local');

  ok(!erros.length, 'sem erros de JavaScript: ' + erros.join(' | '));
  await b.close(); site.kill();
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTODOS OS TESTES PASSARAM');
  process.exit(falhas ? 1 : 0);
})();
