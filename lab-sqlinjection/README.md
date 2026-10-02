# Laboratório — SQL Injection

Professor Thiago Maltempi
FATEC Mogi Mirim — Segurança da Informação (ADS)

Neste laboratório vamos ver, na prática, o ataque de **SQL Injection**: por que
ele acontece, como explorá-lo e duas formas diferentes de se proteger contra ele.

Para isso temos **três servidores** que fazem exatamente a mesma coisa (uma tela
de login) e usam a **mesma página HTML**. A única diferença entre eles está em
**como a consulta ao banco de dados é feita**:

| Servidor | Arquivo | O que muda |
| --- | --- | --- |
| Vulnerável | `server-com-vulnerabilidade.js` | concatena o texto do usuário direto no SQL |
| Seguro (manual) | `server-sem-vulnerabilidade.js` | usa SQL **parametrizado** escrito na mão |
| Seguro (ORM) | `server-com-orm.js` | usa um **ORM** (Sequelize) que parametriza por você |

> **ATENÇÃO:** esta aplicação é exclusivamente para fins didáticos. O servidor
> vulnerável existe para você entender o problema — **nunca** escreva código
> assim em uma aplicação real. E, claro, só teste SQL Injection em sistemas que
> são seus ou nos quais você tem autorização explícita para isso.

---

## 1. Pré-requisitos

- [Node.js](https://nodejs.org/) versão **22.13 ou superior** (o laboratório usa
  o módulo nativo `node:sqlite`, que é recente). Confira com `node -v`.
- Nada de instalar banco de dados: usamos **SQLite em memória**. O banco é criado
  do zero toda vez que o servidor inicia, então reiniciar o servidor "conserta"
  qualquer estrago que você fizer.

Instale as dependências (necessário apenas por causa do ORM):

```bash
npm install
```

---

## 2. Como executar

Cada servidor sobe em uma porta diferente, então você pode deixar os três
rodando ao mesmo tempo (cada um em um terminal):

```bash
npm run vulneravel   # http://localhost:3001
npm run seguro       # http://localhost:3002
npm run orm          # http://localhost:3003
```

Abra o endereço correspondente no navegador. Os três mostram a **mesma tela de
login**. Depois de cada tentativa, a página exibe o **comando SQL que foi
executado** no servidor — é isso que vai te ajudar a enxergar o ataque.

Usuários cadastrados para teste (veja `comum.js`):

| Usuário | Senha |
| --- | --- |
| `admin` | `Adm!n#2026` |
| `maria` | `girassol42` |
| `joao`  | `cafe-com-leite` |

---

## 3. O problema: por que a vulnerabilidade existe

Quando o login é montado assim (arquivo `server-com-vulnerabilidade.js`):

```js
const sql =
  "SELECT * FROM usuarios WHERE login = '" + login + "' AND senha = '" + senha + "'";
```

o texto digitado pelo usuário é **colado dentro do comando SQL**. Enquanto o
usuário digita um login "normal", tudo funciona:

```sql
SELECT * FROM usuarios WHERE login = 'maria' AND senha = 'girassol42'
```

O perigo aparece quando o usuário digita uma **aspa simples (`'`)**. A aspa fecha
o texto do login mais cedo do que o programa esperava, e tudo o que vem depois
passa a ser lido como **comando**, não como dado. O usuário deixou de preencher
um campo e passou a **escrever SQL junto com o servidor**.

---

## 4. Realizando o ataque

Faça os testes abaixo **no servidor vulnerável** (porta 3001) e depois repita
**exatamente os mesmos** nos servidores seguros (3002 e 3003) para comparar.

### 4.1 Entrar sem saber a senha

No campo **Usuário**, digite:

```text
' OR 1=1 --
```

No campo **Senha**, digite qualquer coisa (ex.: `123456`).

No servidor vulnerável, o SQL montado fica:

```sql
SELECT * FROM usuarios WHERE login = '' OR 1=1 --' AND senha = '123456'
```

Repare em duas coisas:

- `OR 1=1` é uma condição **sempre verdadeira**, então a consulta retorna o
  primeiro usuário da tabela;
- `--` inicia um **comentário** em SQL, então todo o resto da linha (inclusive a
  checagem da senha) é ignorado.

Resultado: o login é aceito **sem senha válida**.

### 4.2 Entrar como um usuário específico

Se o atacante conhece o nome de um usuário (por exemplo, `admin`), no campo
**Usuário** ele digita:

```text
admin' --
```

O SQL vira:

```sql
SELECT * FROM usuarios WHERE login = 'admin' --' AND senha = 'x'
```

A checagem da senha some no comentário e o atacante entra como **admin**.

### 4.3 Roubar dados de toda a tabela

Este é o caso mais grave. No campo **Usuário**, digite:

```text
' UNION SELECT 1, 'x', 'x', group_concat(login || ':' || senha, ' | ') FROM usuarios --
```

O `UNION SELECT` **junta ao resultado** uma linha inventada pelo atacante, e
`group_concat` **empilha todos os logins e senhas** em um único texto. No nosso
laboratório, a mensagem de boas-vindas passa a exibir as credenciais de todos os
usuários. Em uma aplicação real, seria assim que um vazamento de dados começa.

> O `UNION` precisa ter a mesma quantidade de colunas da consulta original
> (aqui, 4: `id`, `login`, `senha`, `nome`). Descobrir esse número faz parte do
> trabalho do atacante — e é mais fácil quando a aplicação devolve as mensagens
> de erro do banco, como este laboratório faz de propósito.

### 4.4 Repita nos servidores seguros

Agora tente **os mesmos ataques** nas portas 3002 e 3003. Nenhum funciona: a
aplicação responde "Usuário ou senha inválidos". Compare o SQL exibido na tela e
observe que, nos servidores seguros, o texto do ataque aparece como um **dado
comum** (entre aspas ou como parâmetro), nunca como comando.

---

## 5. A solução 1: SQL parametrizado (feito na mão)

Arquivo `server-sem-vulnerabilidade.js`:

```js
const sql = "SELECT * FROM usuarios WHERE login = ? AND senha = ?";
const usuario = db.prepare(sql).get(login, senha);
```

O comando SQL é **fixo**. Os `?` são marcadores de posição, e os valores digitados
pelo usuário são enviados ao banco **separadamente**. O banco trata esses valores
**sempre como dados** — jamais como parte do comando. Uma aspa digitada pelo
usuário vira apenas mais um caractere dentro do login, sem nenhum poder de alterar
a consulta.

> Esse recurso tem vários nomes: *prepared statement*, *consulta parametrizada*,
> *bind de parâmetros*. É a defesa principal contra SQL Injection e existe em
> praticamente todas as linguagens e bancos.

---

## 6. A solução 2: usando um ORM

Arquivo `server-com-orm.js`. Um **ORM** (Object-Relational Mapping) é uma
biblioteca que traduz objetos do seu código para linhas do banco. Aqui usamos o
**Sequelize**. Em vez de escrever SQL, descrevemos a consulta assim:

```js
const usuario = await Usuario.findOne({ where: { login, senha } });
```

O ORM gera o SQL por você e **já parametriza os valores** automaticamente. Rode o
servidor e veja, na tela, o SQL que o Sequelize produziu.

### Atenção: ORM não é garantia de proteção

Usar um ORM **não** deixa você seguro automaticamente. Se você voltar a
concatenar a entrada do usuário — por exemplo, usando `sequelize.query()` com
uma string montada na mão — a aplicação fica **tão vulnerável quanto a primeira**.
Veja o comentário no fim de `server-com-orm.js` com o exemplo do jeito errado e
do jeito certo (usando `replacements`).

---

## 7. Resumo

- A vulnerabilidade nasce de **concatenar** dados do usuário direto no comando SQL.
- A regra de ouro: **nunca confie na entrada do usuário**. Trate todo dado que vem
  de fora como potencialmente malicioso.
- A defesa é **separar comando de dado**, usando **consultas parametrizadas**
  (na mão ou por meio de um ORM bem utilizado).
- Isso vale para **todas** as consultas da aplicação, não só a de login.

## 8. Para explorar depois

- Troque as senhas em texto puro por **hash** (bcrypt/argon2) — o laboratório usa
  texto puro só para facilitar a leitura.
- Pare de devolver a mensagem de erro do banco para o navegador e veja como isso
  dificulta a vida do atacante.
- Tem um artigo bem legal aqui: https://medium.com/@fabio.alvaro/top-10-owasp-explicados-sql-injection-3baba37e2eb5