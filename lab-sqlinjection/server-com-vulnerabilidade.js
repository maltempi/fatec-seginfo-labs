// Servidor VULNERÁVEL a SQL Injection.
// NÃO use este código como referência para aplicações reais!

const { criarBancoSqlite, iniciarServidor } = require("./comum");

const db = criarBancoSqlite();

function autenticar(login, senha) {
  // O PROBLEMA ESTÁ AQUI: o texto digitado pelo usuário é colado diretamente
  // dentro do comando SQL. Se o usuário digitar uma aspa simples ('), ele
  // "fecha" a string e passa a escrever SQL no lugar do dado.
  const sql =
    "SELECT * FROM usuarios WHERE login = '" + login + "' AND senha = '" + senha + "'";

  // Repare que usar prepare() aqui NÃO protege nada: o SQL já chega montado
  // (e possivelmente adulterado) antes de ser preparado.
  const usuario = db.prepare(sql).get();

  return { usuario, sql };
}

iniciarServidor({
  nome: "COM vulnerabilidade",
  porta: process.env.PORT || 3001,
  autenticar
});
