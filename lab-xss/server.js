// Laboratório de XSS — mini rede social "FateBook".
//
// Objetivo: reproduzir, de forma simplificada, o worm que Samy Kamkar usou
// no Myspace em 2005. É um caso de STORED XSS (XSS armazenado): o código
// malicioso fica salvo no perfil e é executado no navegador de QUEM VISITA
// o perfil.
//
// Este arquivo tem apenas a LÓGICA. O HTML fica em views/*.html, o estilo em
// estilo.css e a carga do ataque em carga-worm.html.
//
// Rode em dois modos para comparar:
//   node server.js          -> modo VULNERÁVEL (o "sobre" é renderizado como HTML)
//   SAFE=1 node server.js   -> modo PROTEGIDO  (o "sobre" recebe escape e vira texto)

const http = require("http");
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const PORT = process.env.PORT || 4000;
const SAFE = process.env.SAFE === "1"; // proteção ligada?

// ---------------------------------------------------------------------------
// Carrega uma vez os arquivos de HTML/CSS (eles não mudam em tempo de execução).
// ---------------------------------------------------------------------------
const ler = nome => fs.readFileSync(path.join(__dirname, nome), "utf8");

const CSS = ler("estilo.css");
const WORM = ler("carga-worm.html"); // perfil do Samy já vem com esta carga
const VIEWS = {
  layout: ler("views/layout.html"),
  inicial: ler("views/inicial.html"),
  perfil: ler("views/perfil.html"),
  editar: ler("views/editar.html")
};

// Substitui {{chave}} pelos valores do objeto. Os valores já vêm prontos
// (escapados ou não) de quem chama — o motor apenas encaixa no lugar.
function render(template, dados) {
  return template.replace(/{{(\w+)}}/g, (_, chave) => dados[chave] ?? "");
}

// ---------------------------------------------------------------------------
// Banco de dados SQLite em memória (reinicia junto com o servidor).
// ---------------------------------------------------------------------------
const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE usuarios (
    login  TEXT PRIMARY KEY,
    nome   TEXT NOT NULL,
    sobre  TEXT NOT NULL DEFAULT '',
    herois TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE amizades (
    seguidor TEXT NOT NULL,   -- quem segue
    seguido  TEXT NOT NULL,   -- quem é seguido
    PRIMARY KEY (seguidor, seguido)
  );
`);

const inserirUsuario = db.prepare("INSERT INTO usuarios (login, nome, sobre) VALUES (?, ?, ?)");
inserirUsuario.run("samy", "Samy Kamkar", WORM); // perfil do Samy já vem infectado
inserirUsuario.run("maria", "Maria Souza", "<p>Amo fotografia e café ☕</p>");
inserirUsuario.run("joao", "João Lima", "<p>Torcedor, gamer e futuro dev.</p>");
inserirUsuario.run("ana", "Ana Dias", "<p>Estudante de ADS na FATEC.</p>");

// ---------------------------------------------------------------------------
// Funções auxiliares
// ---------------------------------------------------------------------------
function escapar(texto) {
  return String(texto)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function usuarioLogado(req) {
  const cookie = req.headers.cookie || "";
  const par = cookie.split(";").map(c => c.trim()).find(c => c.startsWith("usuario="));
  if (!par) return null;
  const login = decodeURIComponent(par.slice("usuario=".length));
  return db.prepare("SELECT * FROM usuarios WHERE login = ?").get(login) || null;
}

function contarSeguidores(login) {
  return db.prepare("SELECT COUNT(*) AS n FROM amizades WHERE seguido = ?").get(login).n;
}

function lerCorpo(req) {
  return new Promise(resolve => {
    let body = "";
    req.on("data", c => (body += c));
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); } catch { resolve({}); }
    });
  });
}

function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function html(res, corpo) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(corpo);
}

// ---------------------------------------------------------------------------
// Montagem das páginas (une os dados às views)
// ---------------------------------------------------------------------------
function pagina(atual, conteudo) {
  const usuarios = db.prepare("SELECT login, nome FROM usuarios ORDER BY nome").all();
  const barra = usuarios
    .map(u => `<a href="/entrar/${u.login}" class="${atual && atual.login === u.login ? "eu" : ""}">${escapar(u.nome)}</a>`)
    .join("");

  const modo = SAFE
    ? `<span class="modo protegido">MODO PROTEGIDO (escape de saída)</span>`
    : `<span class="modo vulneravel">MODO VULNERÁVEL</span>`;

  return render(VIEWS.layout, {
    modo,
    barra,
    editar: atual ? `<a href="/editar">✎ meu perfil</a>` : "",
    conteudo
  });
}

function paginaInicial(atual) {
  const usuarios = db.prepare("SELECT login, nome FROM usuarios ORDER BY nome").all();
  const lista = usuarios
    .map(u => `<a href="/perfil/${u.login}"><b>${escapar(u.nome)}</b> — ${contarSeguidores(u.login)} seguidores</a>`)
    .join("");

  return pagina(atual, render(VIEWS.inicial, { lista }));
}

function paginaPerfil(atual, dono) {
  // AQUI está o ponto central do laboratório:
  // no modo vulnerável, o "sobre" é injetado como HTML (e executa qualquer
  // <script> dentro dele). No modo protegido, recebe escape e vira texto.
  const sobre = SAFE ? `<pre>${escapar(dono.sobre)}</pre>` : dono.sobre;

  const herois = dono.herois
    ? `<div class="herois"><b>My Heroes:</b> ${escapar(dono.herois)}</div>`
    : "";

  const conteudo = render(VIEWS.perfil, {
    inicial: escapar(dono.nome[0]),
    nome: escapar(dono.nome),
    seguidores: contarSeguidores(dono.login),
    herois,
    sobre
  });

  return pagina(atual, conteudo);
}

function paginaEditar(atual) {
  const conteudo = render(VIEWS.editar, {
    nome: escapar(atual.nome),
    sobre: escapar(atual.sobre)
  });
  return pagina(atual, conteudo);
}

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const caminho = url.pathname;
  const atual = usuarioLogado(req);

  // Arquivo de estilo
  if (req.method === "GET" && caminho === "/estilo.css") {
    res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
    res.end(CSS);
    return;
  }

  // Trocar de usuário (grava um cookie e volta para a home)
  if (req.method === "GET" && caminho.startsWith("/entrar/")) {
    const login = caminho.slice("/entrar/".length);
    res.writeHead(302, {
      "Set-Cookie": `usuario=${encodeURIComponent(login)}; Path=/`,
      "Location": "/"
    });
    res.end();
    return;
  }

  // Home
  if (req.method === "GET" && caminho === "/") {
    html(res, paginaInicial(atual));
    return;
  }

  // Perfil de alguém
  if (req.method === "GET" && caminho.startsWith("/perfil/")) {
    const dono = db.prepare("SELECT * FROM usuarios WHERE login = ?").get(caminho.slice("/perfil/".length));
    if (!dono) { res.writeHead(404); res.end("Perfil não encontrado"); return; }
    html(res, paginaPerfil(atual, dono));
    return;
  }

  // Tela de edição
  if (req.method === "GET" && caminho === "/editar") {
    if (!atual) { res.writeHead(302, { Location: "/" }); res.end(); return; }
    html(res, paginaEditar(atual));
    return;
  }

  // Salvar edição via formulário (application/x-www-form-urlencoded)
  if (req.method === "POST" && caminho === "/editar") {
    if (!atual) { res.writeHead(302, { Location: "/" }); res.end(); return; }
    let body = "";
    req.on("data", c => (body += c));
    req.on("end", () => {
      const sobre = new URLSearchParams(body).get("sobre") || "";
      db.prepare("UPDATE usuarios SET sobre = ? WHERE login = ?").run(sobre, atual.login);
      res.writeHead(302, { Location: `/perfil/${atual.login}` });
      res.end();
    });
    return;
  }

  // API usada pelo worm ------------------------------------------------------
  if (req.method === "GET" && caminho === "/api/eu") {
    json(res, 200, atual ? { login: atual.login, sobre: atual.sobre } : {});
    return;
  }

  if (req.method === "POST" && caminho === "/api/seguir") {
    if (!atual) return json(res, 401, { ok: false });
    const { alvo } = await lerCorpo(req);
    if (alvo && alvo !== atual.login) {
      db.prepare("INSERT OR IGNORE INTO amizades (seguidor, seguido) VALUES (?, ?)").run(atual.login, alvo);
    }
    json(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && caminho === "/api/salvar-perfil") {
    if (!atual) return json(res, 401, { ok: false });
    const { sobre, herois } = await lerCorpo(req);
    db.prepare("UPDATE usuarios SET sobre = ?, herois = ? WHERE login = ?")
      .run(String(sobre ?? ""), String(herois ?? ""), atual.login);
    json(res, 200, { ok: true });
    return;
  }

  res.writeHead(404); res.end("Rota não encontrada");
});

server.listen(PORT, () => {
  console.log(`FateBook rodando em http://localhost:${PORT}`);
  console.log(`Modo: ${SAFE ? "PROTEGIDO (escape de saída)" : "VULNERÁVEL"}`);
});
