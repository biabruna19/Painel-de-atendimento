-- Tabelas da fila de atendimento.
-- Cada senha é uma linha; a configuração da fila (contadores, próximo guichê,
-- chamada automática) fica numa tabela de uma linha só.

CREATE TABLE senha (
  id       integer PRIMARY KEY,
  numero   varchar(8)  NOT NULL,
  tipo     char(1)     NOT NULL CHECK (tipo IN ('N', 'P')),
  status   varchar(10) NOT NULL CHECK (status IN ('espera', 'chamando', 'atendida')),
  criada   timestamptz NOT NULL,
  chamada  timestamptz,
  guiche   smallint CHECK (guiche BETWEEN 1 AND 9)
);

-- buscas mais comuns: quem está esperando, em ordem de chegada
CREATE INDEX senha_status_criada ON senha (status, criada);

CREATE TABLE fila_config (
  id              smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  contador_n      integer  NOT NULL DEFAULT 0,
  contador_p      integer  NOT NULL DEFAULT 0,
  proximo_guiche  smallint NOT NULL DEFAULT 1,
  auto_ligado     boolean  NOT NULL DEFAULT false
);
