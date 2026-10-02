// Servidor PROTEGIDO contra SQL Injection usando um ORM (Sequelize).

const { Sequelize, DataTypes } = require("sequelize");
const { USUARIOS, iniciarServidor } = require("./comum");

const sequelize = new Sequelize({
  dialect: "sqlite",
  storage: ":memory:",
  logging: false
});

// Em vez de escrever SQL, descrevemos a tabela como um "modelo".
const Usuario = sequelize.define(
  "Usuario",
  {
    login: { type: DataTypes.STRING, allowNull: false, unique: true },
    senha: { type: DataTypes.STRING, allowNull: false },
    nome: { type: DataTypes.STRING, allowNull: false }
  },
  { tableName: "usuarios", timestamps: false }
);

async function autenticar(login, senha) {
  let sql = "";

  // O ORM monta o SQL por nós e trata os valores recebidos, então
  // o texto digitado pelo usuário nunca é interpretado como comando.
  // O "logging" aqui serve só para capturarmos o SQL gerado e mostrá-lo na tela.
  const usuario = await Usuario.findOne({
    where: { login, senha },
    logging: gerado => (sql = gerado.replace("Executing (default): ", ""))
  });

  return { usuario, sql };

  // CUIDADO: usar um ORM não garante proteção por si só. O código abaixo
  // também usa o Sequelize, mas é tão vulnerável quanto o primeiro servidor,
  // pois volta a concatenar a entrada do usuário no SQL:
  //
  //   await sequelize.query(
  //     `SELECT * FROM usuarios WHERE login = '${login}' AND senha = '${senha}'`
  //   );
  //
  // Se precisar escrever SQL manualmente com o ORM, use "replacements":
  //
  //   await sequelize.query(
  //     "SELECT * FROM usuarios WHERE login = ? AND senha = ?",
  //     { replacements: [login, senha], type: Sequelize.QueryTypes.SELECT }
  //   );
}

(async () => {
  await sequelize.sync();
  await Usuario.bulkCreate(USUARIOS);

  iniciarServidor({
    nome: "COM ORM (Sequelize)",
    porta: process.env.PORT || 3003,
    autenticar
  });
})();
