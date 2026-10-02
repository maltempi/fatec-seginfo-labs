// Servidor PROTEGIDO contra SQL Injection, escrevendo o SQL "na mão".

const { criarBancoSqlite, iniciarServidor } = require("./comum");

const db = criarBancoSqlite();

function autenticar(login, senha) {
  // A SOLUÇÃO: consulta parametrizada (prepared statement).
  // O comando SQL é fixo e usa "?" como marcadores de posição. Os valores
  // são enviados ao banco separadamente, e o banco sempre os trata como
  // DADOS, nunca como parte do comando. Uma aspa digitada pelo usuário vira
  // apenas um caractere a mais no texto do login.
  const sql = "SELECT * FROM usuarios WHERE login = ? AND senha = ?";
  const parametros = [login, senha];

  const usuario = db.prepare(sql).get(...parametros);

  return { usuario, sql, parametros };
}

iniciarServidor({
  nome: "SEM vulnerabilidade (SQL parametrizado)",
  porta: process.env.PORT || 3002,
  autenticar
});
