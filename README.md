<h1 align="center">Painel de Atendimento · Hospital Santa Cecilia</h1>

<h3 align="center">
  <a href="https://biabruna19.github.io/Painel-de-atendimento/">Ver o site → biabruna19.github.io/Painel-de-atendimento</a>
</h3>

<p align="center">
  <img src="docs/inicio.webp" width="90%" alt="Página inicial do painel">
</p>

## Sobre

Um painel de atendimento para um hospital fictício. A ideia é diminuir a fila no balcão: a pessoa retira a senha, acompanha a fila em tempo real e é avisada com som e voz quando chega a vez dela. Também dá para agendar consultas pela internet.

**Fila em tempo real entre aparelhos:** com o [servidor](servidor/) (Node.js, TypeScript, Socket.IO e PostgreSQL), o computador do atendente, a TV da sala de espera e o celular de quem retirou a senha se atualizam na hora, mesmo sendo aparelhos diferentes. Sem o servidor, o site continua funcionando sozinho, com a fila salva no navegador.

## O que dá para fazer

- **Retirar senha** normal ou prioritária e receber um comprovante, que também pode ser impresso.
- **Acompanhar a fila**: posição, horário previsto e aviso quando a sua senha é chamada. Se você estiver em outra aba, o site manda uma notificação, faz o celular vibrar e o título da aba fica piscando. Os prioritários são atendidos primeiro e, dentro de cada tipo, vale a ordem de chegada.
- **Chamar a próxima senha** como atendente, repetir a chamada ou deixar o painel chamar sozinho a cada 30 segundos. Cada chamada toca um sinal e é anunciada em voz alta. Quem atende também pode usar o teclado: <kbd>Espaço</kbd> chama a próxima, <kbd>R</kbd> repete e <kbd>N</kbd> ou <kbd>P</kbd> retiram uma senha.
- **Modo TV**: uma tela para a sala de espera que mostra a senha chamada, as últimas chamadas e dicas de saúde. Com o servidor, ela pode estar em **outro aparelho** (uma Smart TV, um tablet) e se atualiza na hora.
- **Tempo real**: o painel mostra "Ao vivo · N telas conectadas". Só quem entra como atendente chama senhas; a chamada automática roda no servidor (vale para todas as telas), e se a conexão cair o site reconecta sozinho.
- **Agendar consulta**: escolher a especialidade, o dia e um horário livre, e receber um número de protocolo. Dá para adicionar a consulta à agenda do celular ou copiar o protocolo. Se a página for fechada no meio, o que já foi preenchido continua lá quando você volta.
- **Desfazer**: cancelou um agendamento ou reiniciou a fila sem querer? Aparece um aviso com o botão Desfazer, no lugar daquelas janelas de confirmação do navegador.
- **Especialidades** com busca, já levando para o agendamento preenchido.
- **Avaliar o atendimento** com estrelas e um comentário.
- **Acessibilidade**: alto contraste, quatro tamanhos de fonte e navegação pelo teclado.
- **Idiomas**: português, inglês e espanhol escritos à mão, e outras línguas pelo globo, com tradução automática.

<p align="center">
  <img src="docs/fila.webp" width="45%" alt="Painel da fila">
  <img src="docs/tv.webp" width="45%" alt="Modo TV">
</p>

<p align="center">
  <img src="docs/agendamento.webp" width="90%" alt="Agendamento de consulta">
</p>

## Como testar

1. Abra o [site](https://biabruna19.github.io/Painel-de-atendimento/) e clique em **Retire sua senha**.
2. Retire algumas senhas normais e prioritárias e use **Chamar próxima**.
3. Para ver o modo TV funcionando junto, clique em **Abrir modo TV**, ative o som e volte para a aba do painel.

**Com o servidor (tempo real):** abra o painel em dois aparelhos diferentes (ou num navegador comum e numa aba anônima), retire uma senha em um e veja aparecer no outro. Para chamar senhas, entre como atendente com a senha de demonstração `atendente2026`. Na primeira visita do dia o servidor gratuito pode levar uns 50 segundos para acordar; enquanto isso, o site segue no modo local.

**Sem o servidor:** tudo fica salvo no navegador de quem está testando, e as abas do mesmo computador se atualizam juntas.

## Tecnologias

- **Site:** HTML, CSS e JavaScript, sem frameworks. A voz usa a Web Speech API do próprio navegador e o sinal sonoro é gerado com a Web Audio API.
- **Servidor:** Node.js, TypeScript, Express, Socket.IO (WebSocket), PostgreSQL com SQL escrito à mão, JWT, Zod, Vitest, Docker e GitHub Actions. Veja o [README do servidor](servidor/README.md) e o [guia que explica cada parte](servidor/GUIA.md).

A primeira versão era um único arquivo com Tailwind. Nesta versão o projeto foi reorganizado em páginas, com estilos próprios, e ganhou o modo TV, o agendamento com horários e a fila salva no navegador.

## Rodando no computador

```bash
git clone https://github.com/biabruna19/Painel-de-atendimento.git
cd Painel-de-atendimento
python3 -m http.server 8000
```

Abra `http://localhost:8000`. Para usar o servidor em tempo real, suba ele (`cd servidor && docker compose up --build`) e abra `http://localhost:8000/fila.html?servidor=http://localhost:3434`.

## Organização das pastas

```
index.html            início, agendamento, notícias e avaliação
fila.html             painel da fila e retirada de senha
tv.html               modo TV para a sala de espera
especialidades.html   especialidades
sobre.html            história, missão, visão e valores
404.html              página não encontrada
css/estilo.css        estilos
js/                   fila, tempo real, idiomas, layout e scripts de cada página
docs/                 imagens deste README
servidor/             servidor em tempo real (Node, TypeScript, Socket.IO, PostgreSQL)
```

## Desenvolvido por

**Beatriz Oliveira**<br>
[GitHub](https://github.com/biabruna19) · [LinkedIn](https://www.linkedin.com/in/beatriz-oliveira-759867294/) · [E-mail](mailto:biabruna.1901@gmail.com)

---

O Hospital Santa Cecilia é fictício. Este é um projeto de portfólio.
