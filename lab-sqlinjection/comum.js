// Código compartilhado pelos três servidores.
// Cada servidor só precisa implementar a função autenticar(login, senha),
// que é justamente o ponto onde a vulnerabilidade existe (ou não).

const http = require("http");
const fs = require("fs");
const path = require("path");

// Usuários de exemplo. As senhas estão em texto puro apenas para simplificar
// o laboratório; em uma aplicação real elas devem ser armazenadas com hash
// (bcrypt, argon2, scrypt...).
const USUARIOS = [
  { login: "admin", senha: "Adm!n#2026", nome: "Administrador" },
  { login: "maria", senha: "girassol42", nome: "Maria Souza" },
  { login: "joao", senha: "cafe-com-leite", nome: "João Lima" }
];

// Cria um banco SQLite em memória (usando o módulo nativo do Node) já com
// a tabela de usuários populada. Como fica em memória, basta reiniciar o
// servidor para voltar ao estado inicial.
function criarBancoSqlite() {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(":memory:");

  db.exec(`
    CREATE TABLE usuarios (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      login TEXT NOT NULL UNIQUE,
      senha TEXT NOT NULL,
      nome  TEXT NOT NULL
    )
  `);

  const inserir = db.prepare("INSERT INTO usuarios (login, senha, nome) VALUES (?, ?, ?)");
  for (const u of USUARIOS) {
    inserir.run(u.login, u.senha, u.nome);
  }

  return db;
}

function iniciarServidor({ nome, porta, autenticar }) {
  const pagina = fs.readFileSync(path.join(__dirname, "index.html"));

  const server = http.createServer((req, res) => {
    // GET / -> página de login
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(pagina);
      return;
    }

    // POST /login -> tentativa de autenticação
    if (req.method === "POST" && req.url === "/login") {
      let body = "";
      req.on("data", chunk => (body += chunk));
      req.on("end", async () => {
        let dados;
        try {
          dados = JSON.parse(body);
        } catch {
          responder(res, 400, { sucesso: false, mensagem: "JSON inválido." });
          return;
        }

        // Garante que login e senha são strings (nunca objetos, arrays...).
        const login = String(dados.login ?? "");
        const senha = String(dados.senha ?? "");

        try {
          const { usuario, sql, parametros } = await autenticar(login, senha);

          console.log(`[${nome}] SQL executado: ${sql}`);
          if (parametros) console.log(`[${nome}] Parâmetros:`, parametros);

          if (usuario) {
            responder(res, 200, {
              sucesso: true,
              servidor: nome,
              mensagem: `Bem-vindo(a), ${usuario.nome}!`,
              sql,
              parametros
            });
          } else {
            responder(res, 401, {
              sucesso: false,
              servidor: nome,
              mensagem: "Usuário ou senha inválidos.",
              sql,
              parametros
            });
          }
        } catch (erro) {
          console.error(`[${nome}] Erro:`, erro.message);

          // ATENÇÃO: devolver a mensagem de erro do banco para o navegador
          // é feito aqui apenas para fins didáticos. Em produção isso ajuda
          // o atacante a entender a estrutura da consulta. O certo é registrar
          // o erro no log e devolver uma mensagem genérica.
          responder(res, 500, {
            sucesso: false,
            servidor: nome,
            mensagem: "Erro ao consultar o banco de dados.",
            erro: erro.message
          });
        }
      });
      return;
    }

    responder(res, 404, { erro: "Rota não encontrada" });
  });

  server.listen(porta, () => {
    console.log(`[${nome}] Servidor rodando em http://localhost:${porta}`);
  });
}

function responder(res, status, objeto) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(objeto));
}

module.exports = { USUARIOS, criarBancoSqlite, iniciarServidor };
