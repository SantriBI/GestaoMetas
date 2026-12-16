import mysql from "mysql2/promise"
import bcrypt from "bcrypt"
import "../config/env.js"

const IS_PROD = process.env.NODE_ENV === "production"
const TENANT_GRANT_PRIVS = process.env.MYSQL_TENANT_GRANT_PRIVILEGES ?? "SELECT, INSERT, UPDATE, DELETE"

// Pool central
import centralPool, { getMysqlConnectTimeoutMs } from "./mysql.js"

function slugify(nome) {
  return String(nome)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30)
}

function tenantDbName(empresaId, orgNome) {
  return `org_${empresaId}_${slugify(orgNome)}`
}

function mysqlStringLiteral(value) {
  return `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`
}

function mysqlUserAccount(user, host) {
  return `${mysqlStringLiteral(user)}@${mysqlStringLiteral(host)}`
}

function mysqlIdentifier(value) {
  return `\`${String(value).replace(/`/g, "``")}\``
}

function getAdminConfig() {
  return {
    host: process.env.MYSQL_ADMIN_HOST ?? process.env.MYSQL_HOST ?? "localhost",
    port: Number(process.env.MYSQL_ADMIN_PORT ?? process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_ADMIN_USER ?? "root",
    password: process.env.MYSQL_ADMIN_PASSWORD ?? "",
    connectTimeout: getMysqlConnectTimeoutMs(),
    multipleStatements: true,
  }
}

const tenantPoolCache = new Map()

function getTenantPool(dbName) {
  if (tenantPoolCache.has(dbName)) return tenantPoolCache.get(dbName)
  const pool = mysql.createPool({
    host: process.env.MYSQL_HOST ?? "localhost",
    port: Number(process.env.MYSQL_PORT ?? 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: dbName,
    connectTimeout: getMysqlConnectTimeoutMs(),
    waitForConnections: true,
    connectionLimit: 5,
    charset: "utf8mb4",
  })
  tenantPoolCache.set(dbName, pool)
  return pool
}

// Adiantamentos descontados do bonus (cliente Safra). Criada com a conexao ADMIN: o usuario da
// aplicacao nao tem CREATE nos bancos dos tenants.
export const BONUS_ADIANTAMENTOS_DDL = `
CREATE TABLE IF NOT EXISTS bonus_adiantamentos (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sk_vendedor        BIGINT          NOT NULL,
  valor              DECIMAL(12,2)   NOT NULL,
  data_adiantamento  DATE            NOT NULL,
  mes_desconto       CHAR(7)         NOT NULL,
  observacao         VARCHAR(300)    NULL,
  criado_por         INT UNSIGNED    NULL,
  criado_por_nome    VARCHAR(200)    NULL,
  criado_em          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelado_em       DATETIME        NULL,
  cancelado_por      INT UNSIGNED    NULL,
  PRIMARY KEY (id),
  KEY idx_bonus_adiant_vendedor_mes (sk_vendedor, mes_desconto),
  KEY idx_bonus_adiant_mes (mes_desconto)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`


// Regime por vendedor, fechamento de mes e conta corrente do bonus (cliente Safra).
export const BONUS_EXTRATO_DDLS = [
  `CREATE TABLE IF NOT EXISTS bonus_config_vendedor (
  sk_vendedor     BIGINT        NOT NULL,
  regime          VARCHAR(20)   NOT NULL DEFAULT 'BONUS',
  usa_pedidos     TINYINT(1)    NOT NULL DEFAULT 1,
  usa_clientes    TINYINT(1)    NOT NULL DEFAULT 1,
  usa_valor       TINYINT(1)    NOT NULL DEFAULT 1,
  atualizado_por  VARCHAR(200)  NULL,
  atualizado_em   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (sk_vendedor)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS bonus_fechamentos (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  competencia      CHAR(7)         NOT NULL,
  sk_vendedor      BIGINT          NOT NULL,
  valor_bonus      DECIMAL(12,2)   NOT NULL,
  pedidos          INT             NOT NULL DEFAULT 0,
  clientes         INT             NOT NULL DEFAULT 0,
  valor_vendido    DECIMAL(14,2)   NOT NULL DEFAULT 0,
  fechado_por_nome VARCHAR(200)    NULL,
  fechado_em       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_bonus_fech (competencia, sk_vendedor),
  KEY idx_bonus_fech_vendedor (sk_vendedor)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS bonus_lancamentos (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sk_vendedor      BIGINT          NOT NULL,
  tipo             VARCHAR(20)     NOT NULL,
  valor            DECIMAL(12,2)   NOT NULL,
  data_lancamento  DATE            NOT NULL,
  descricao        VARCHAR(300)    NULL,
  origem           VARCHAR(20)     NOT NULL DEFAULT 'MANUAL',
  criado_por       INT UNSIGNED    NULL,
  criado_por_nome  VARCHAR(200)    NULL,
  criado_em        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelado_em     DATETIME        NULL,
  cancelado_por    INT UNSIGNED    NULL,
  PRIMARY KEY (id),
  KEY idx_bonus_lanc_vendedor (sk_vendedor, data_lancamento)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
]

const GERENTE_LOJAS_LIBERADAS_DDL = `
CREATE TABLE IF NOT EXISTS gerente_lojas_liberadas (
  id_acesso       BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
  id_usuario      INT UNSIGNED     NOT NULL,
  empresa_acesso  VARCHAR(50)      NOT NULL,
  nome_resumido   VARCHAR(200),
  criado_em       DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_acesso),
  UNIQUE KEY uq_gerente_loja (id_usuario, empresa_acesso),
  CONSTRAINT fk_gerente_lojas_usuario
    FOREIGN KEY (id_usuario)
    REFERENCES usuarios_auth (id_usuario)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

const TENANT_SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS usuarios_auth (
  id_usuario      INT UNSIGNED     NOT NULL AUTO_INCREMENT,
  login           VARCHAR(200)     NOT NULL,
  senha_hash      VARCHAR(255)     NOT NULL,
  role            ENUM('ADMIN','GERENTE','VENDEDOR','PAINEL','INDUSTRIA') NOT NULL DEFAULT 'VENDEDOR',
  empresa_id      INT UNSIGNED,
  sk_vendedor     INT,
  nome            VARCHAR(200),
  nome_completo   VARCHAR(300),
  cpf             VARCHAR(20),
  ativo           CHAR(1)          NOT NULL DEFAULT 'S',
  senha_temporaria CHAR(1)         NOT NULL DEFAULT 'N',
  foto_url        TEXT,
  token_version   INT UNSIGNED     NOT NULL DEFAULT 0,
  vendedor_id     INT,
  funcionario_id  INT,
  criado_em       DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em   DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  ultimo_login    DATETIME,
  PRIMARY KEY (id_usuario),
  UNIQUE KEY uq_tenant_usuarios_login (login)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${GERENTE_LOJAS_LIBERADAS_DDL}
${BONUS_ADIANTAMENTOS_DDL}
${BONUS_EXTRATO_DDLS.map((d) => d + ';').join('\n')}
`

export async function ensureCentralSchema() {
  const [rows] = await centralPool.query(
    "SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'organizacoes_auth'"
  )
  const exists = Number(rows[0]?.cnt ?? 0) > 0

  if (!exists) {
    await centralPool.query(`
      CREATE TABLE IF NOT EXISTS organizacoes_auth (
        id_organizacao  INT UNSIGNED NOT NULL AUTO_INCREMENT,
        nome            VARCHAR(200) NOT NULL,
        codigo          VARCHAR(50)  NOT NULL,
        descricao       TEXT,
        ativo           CHAR(1)      NOT NULL DEFAULT 'S',
        oracle_user     VARCHAR(100),
        oracle_password TEXT,
        oracle_connect_string VARCHAR(500),
        db_name         VARCHAR(100),
        criado_em       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        atualizado_em   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id_organizacao),
        UNIQUE KEY uq_organizacoes_nome (nome)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `)
  }

  await centralPool.query(`
    CREATE TABLE IF NOT EXISTS usuarios_auth (
      id_usuario      INT UNSIGNED     NOT NULL AUTO_INCREMENT,
      login           VARCHAR(200)     NOT NULL,
      senha_hash      VARCHAR(255)     NOT NULL,
      role            ENUM('SUPERADMIN','ADMIN','GERENTE','VENDEDOR','PAINEL','INDUSTRIA','GERENTE_SISTEMAS','INGRED') NOT NULL DEFAULT 'VENDEDOR',
      empresa_id      INT UNSIGNED,
      sk_vendedor     INT,
      nome            VARCHAR(200),
      nome_completo   VARCHAR(300),
      cpf             VARCHAR(20),
      ativo           CHAR(1)          NOT NULL DEFAULT 'S',
      senha_temporaria CHAR(1)         NOT NULL DEFAULT 'N',
      foto_url        TEXT,
      token_version   INT UNSIGNED     NOT NULL DEFAULT 0,
      vendedor_id     INT,
      funcionario_id  INT,
      criado_em       DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em   DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      ultimo_login    DATETIME,
      PRIMARY KEY (id_usuario),
      UNIQUE KEY uq_usuarios_login (login)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `)

  await ensureCentralUsuarioRoleEnum()

  await centralPool.query(`
    CREATE TABLE IF NOT EXISTS gerente_sistema_organizacoes (
      id_acesso       BIGINT UNSIGNED  NOT NULL AUTO_INCREMENT,
      id_usuario      INT UNSIGNED     NOT NULL,
      empresa_id      INT UNSIGNED     NOT NULL,
      ativo           CHAR(1)          NOT NULL DEFAULT 'S',
      criado_em       DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em   DATETIME         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id_acesso),
      UNIQUE KEY uq_ger_sis_usuario_empresa (id_usuario, empresa_id),
      KEY idx_ger_sis_empresa (empresa_id),
      CONSTRAINT fk_ger_sis_usuario
        FOREIGN KEY (id_usuario)
        REFERENCES usuarios_auth (id_usuario)
        ON DELETE CASCADE,
      CONSTRAINT fk_ger_sis_organizacao
        FOREIGN KEY (empresa_id)
        REFERENCES organizacoes_auth (id_organizacao)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `)

  await centralPool.query(`
    CREATE TABLE IF NOT EXISTS feedback_usuarios (
      id_feedback    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      id_usuario     INT UNSIGNED,
      empresa_id     INT UNSIGNED,
      sk_vendedor    INT,
      nome_usuario   VARCHAR(300),
      login_usuario  VARCHAR(200),
      tipo_usuario   VARCHAR(20) NOT NULL,
      feedback       TEXT NOT NULL,
      status         VARCHAR(20) NOT NULL DEFAULT 'novo',
      criado_em      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id_feedback),
      KEY idx_feedback_criado_em (criado_em),
      KEY idx_feedback_empresa_criado (empresa_id, criado_em),
      KEY idx_feedback_tipo_criado (tipo_usuario, criado_em),
      KEY idx_feedback_status_criado (status, criado_em)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `)

  const [admins] = await centralPool.query(
    "SELECT id_usuario FROM usuarios_auth WHERE role = 'SUPERADMIN' LIMIT 1"
  )

  if (!admins.length) {
    const login = process.env.SUPERADMIN_INITIAL_LOGIN ?? "admin"
    const password = process.env.SUPERADMIN_INITIAL_PASSWORD ?? "admin123"
    const hash = await bcrypt.hash(password, 10)
    await centralPool.query(
      "INSERT IGNORE INTO usuarios_auth (login, senha_hash, role, nome, ativo, senha_temporaria) VALUES (?, ?, 'SUPERADMIN', 'Super Admin', 'S', 'N')",
      [login, hash]
    )
    console.log(`[mysql-tenants] SUPERADMIN criado: login=${login}`)
  }

  await ensureUsuariosAuthColumn(centralPool, null, "token_version", "INT UNSIGNED NOT NULL DEFAULT 0")
  // Gerente de Sistemas liberado apenas para o Painel de Acessos (sem nenhuma organizacao
  // associada em gerente_sistema_organizacoes) - caso de uso: secretaria executiva que so
  // acompanha ultimo acesso de todos os clientes, sem ver dados de loja/venda de nenhum deles.
  await ensureUsuariosAuthColumn(centralPool, null, "painel_acessos_global", "CHAR(1) NOT NULL DEFAULT 'N'")
  await ensureOrganizacoesAuthColumn("FEATURE_COMISSOES_HABILITADA", "TINYINT(1) NOT NULL DEFAULT 0")
  await ensureOrganizacoesAuthColumn("FEATURE_PREMIACAO_HABILITADA", "TINYINT(1) NOT NULL DEFAULT 0")
  // Dinamica de bonus (pedidos x clientes x valor) - ligada so para o cliente Safra.
  await ensureOrganizacoesAuthColumn("FEATURE_BONUS_HABILITADA", "TINYINT(1) NOT NULL DEFAULT 0")

  const [orgs] = await centralPool.query(
    "SELECT id_organizacao FROM organizacoes_auth WHERE ativo = 'S' AND db_name IS NOT NULL"
  )
  for (const org of orgs) {
    try {
      await ensureTenantUsuariosAuthColumn(org.id_organizacao, "token_version", "INT UNSIGNED NOT NULL DEFAULT 0")
    } catch {}
    try {
      await ensureTenantGerenteLojasLiberadasTable(org.id_organizacao)
    } catch {}
    try {
      await ensureTenantBonusAdiantamentosTable(org.id_organizacao)
    } catch (error) {
      console.error(`[mysql-tenants] nao foi possivel garantir bonus_adiantamentos na org ${org.id_organizacao}:`, error.message)
    }
  }
}

// Conexao admin (o usuario da aplicacao nao tem CREATE nos bancos dos tenants).
async function ensureTenantBonusAdiantamentosTable(empresaId) {
  const dbName = await getTenantDbNameByEmpresaId(empresaId)
  if (!dbName) return
  const conn = await mysql.createConnection(getAdminConfig())
  try {
    await conn.query(`USE ${mysqlIdentifier(dbName)}`)
    await conn.query(BONUS_ADIANTAMENTOS_DDL)
    for (const ddl of BONUS_EXTRATO_DDLS) await conn.query(ddl)
  } finally {
    await conn.end()
  }
}

async function ensureTenantGerenteLojasLiberadasTable(empresaId) {
  const dbName = await getTenantDbNameByEmpresaId(empresaId)
  if (!dbName) return
  const pool = getTenantPool(dbName)
  await pool.query(GERENTE_LOJAS_LIBERADAS_DDL)
}

async function ensureCentralUsuarioRoleEnum() {
  const [rows] = await centralPool.query(
    `
    SELECT COLUMN_TYPE AS column_type
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'usuarios_auth'
      AND column_name = 'role'
    LIMIT 1
    `
  )

  const columnType = String(rows[0]?.column_type ?? "")
  if (columnType.includes("'GERENTE_SISTEMAS'") && columnType.includes("'INGRED'")) return

  await centralPool.query(`
    ALTER TABLE usuarios_auth
    MODIFY COLUMN role ENUM('SUPERADMIN','ADMIN','GERENTE','VENDEDOR','PAINEL','INDUSTRIA','GERENTE_SISTEMAS','INGRED') NOT NULL DEFAULT 'VENDEDOR'
  `)
}

async function ensureUsuariosAuthColumn(pool, databaseName, columnName, definition) {
  const [rows] = await pool.query(
    `
    SELECT COUNT(*) AS cnt
    FROM information_schema.columns
    WHERE table_schema = ${databaseName ? "?" : "DATABASE()"}
      AND table_name = 'usuarios_auth'
      AND column_name = ?
    `,
    databaseName ? [databaseName, columnName] : [columnName]
  )

  if (Number(rows[0]?.cnt ?? 0) === 0) {
    await pool.query(`ALTER TABLE usuarios_auth ADD COLUMN ${columnName} ${definition}`)
  }
}

async function ensureOrganizacoesAuthColumn(columnName, definition) {
  const [rows] = await centralPool.query(
    `
    SELECT COUNT(*) AS cnt
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'organizacoes_auth'
      AND column_name = ?
    `,
    [columnName]
  )

  if (Number(rows[0]?.cnt ?? 0) === 0) {
    await centralPool.query(`ALTER TABLE organizacoes_auth ADD COLUMN ${columnName} ${definition}`)
  }
}

async function ensureTenantUsuariosAuthColumn(empresaId, columnName, definition) {
  const dbName = await getTenantDbNameByEmpresaId(empresaId)
  if (!dbName) return
  const pool = getTenantPool(dbName)
  await ensureUsuariosAuthColumn(pool, dbName, columnName, definition)
}

async function ensureGrantUserExists(conn, grantUser, userHost) {
  const password = process.env.MYSQL_PASSWORD
  if (!password) {
    throw new Error("MYSQL_PASSWORD e obrigatorio para criar o usuario MySQL do tenant.")
  }

  const account = mysqlUserAccount(grantUser, userHost)
  const passwordLiteral = mysqlStringLiteral(password)
  await conn.query(`CREATE USER IF NOT EXISTS ${account} IDENTIFIED BY ${passwordLiteral}`)
  await conn.query(`ALTER USER ${account} IDENTIFIED BY ${passwordLiteral}`)

  const centralDb = process.env.MYSQL_DATABASE ?? process.env.MYSQL_DB_NAME ?? process.env.DB_NAME
  if (centralDb) {
    await conn.query(`GRANT ALL PRIVILEGES ON ${mysqlIdentifier(centralDb)}.* TO ${account}`)
  }

  const [tenantDbs] = await conn.query(
    "SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME LIKE 'org\\_%' ESCAPE '\\\\'"
  )
  for (const row of tenantDbs) {
    const dbName = row.SCHEMA_NAME ?? row.schema_name
    if (dbName) {
      await conn.query(`GRANT ${TENANT_GRANT_PRIVS} ON ${mysqlIdentifier(dbName)}.* TO ${account}`)
    }
  }
}

export async function ensureTenantDatabaseForOrg(empresaId, orgNome) {
  const grantUser = process.env.MYSQL_GRANT_USER ?? process.env.MYSQL_USER
  const userHost = process.env.MYSQL_USER_HOST ?? "%"

  if (IS_PROD && userHost === "%") {
    throw new Error("Em producao, MYSQL_USER_HOST nao pode ser '%'. Configure um host especifico.")
  }

  const dbName = tenantDbName(empresaId, orgNome)
  const adminCfg = getAdminConfig()
  const conn = await mysql.createConnection(adminCfg)

  let dbAlreadyExisted = true
  try {
    const [existingDbs] = await conn.query(
      "SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ?",
      [dbName]
    )
    dbAlreadyExisted = existingDbs.length > 0

    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
    await conn.query(`USE \`${dbName}\``)
    await conn.query(TENANT_SCHEMA_DDL)

    if (grantUser && grantUser !== adminCfg.user) {
      await ensureGrantUserExists(conn, grantUser, userHost)
      await conn.query(
        `GRANT ${TENANT_GRANT_PRIVS} ON \`${dbName}\`.* TO '${grantUser}'@'${userHost}'`
      )
      await conn.query("FLUSH PRIVILEGES")
    }

    await centralPool.query(
      "UPDATE organizacoes_auth SET db_name = ? WHERE id_organizacao = ?",
      [dbName, empresaId]
    )

    return dbName
  } catch (error) {
    if (!dbAlreadyExisted) {
      await conn.query(`DROP DATABASE IF EXISTS \`${dbName}\``).catch(() => {})
    }
    throw error
  } finally {
    await conn.end()
  }
}

export async function getTenantDbNameByEmpresaId(empresaId) {
  const [rows] = await centralPool.query(
    "SELECT db_name FROM organizacoes_auth WHERE id_organizacao = ?",
    [empresaId]
  )
  return rows[0]?.db_name ?? null
}

export async function queryTenantByEmpresaId(empresaId, sql, params = []) {
  const dbName = await getTenantDbNameByEmpresaId(empresaId)
  if (!dbName) throw new Error(`Database tenant nao encontrado para empresa_id=${empresaId}`)
  const pool = getTenantPool(dbName)
  const [rows] = await pool.query(sql, params)
  return rows
}

export async function dropTenantDatabaseByEmpresaId(empresaId) {
  const dbName = await getTenantDbNameByEmpresaId(empresaId)
  if (!dbName) return null

  const adminCfg = getAdminConfig()
  const conn = await mysql.createConnection(adminCfg)
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${dbName}\``)
    tenantPoolCache.delete(dbName)
    return dbName
  } finally {
    await conn.end()
  }
}

export async function migrateGlobalVendedoresToTenant(empresaId) {
  const [legados] = await centralPool.query(
    "SELECT * FROM usuarios_auth WHERE empresa_id = ? AND role IN ('VENDEDOR','GERENTE','PAINEL','INDUSTRIA')",
    [empresaId]
  )
  if (!legados.length) return 0

  const dbName = await getTenantDbNameByEmpresaId(empresaId)
  if (!dbName) return 0
  const pool = getTenantPool(dbName)

  let migrated = 0
  for (const u of legados) {
    try {
      await pool.query(
        `INSERT IGNORE INTO usuarios_auth
         (login, senha_hash, role, empresa_id, sk_vendedor, nome, nome_completo, cpf, ativo, senha_temporaria, foto_url, vendedor_id, funcionario_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          u.login, u.senha_hash, u.role, u.empresa_id, u.sk_vendedor,
          u.nome, u.nome_completo, u.cpf, u.ativo, u.senha_temporaria,
          u.foto_url, u.vendedor_id, u.funcionario_id,
        ]
      )
      await centralPool.query("DELETE FROM usuarios_auth WHERE id_usuario = ?", [u.id_usuario])
      migrated++
    } catch {}
  }
  return migrated
}

export function describeTenantProvisioningError(error) {
  const msg = String(error?.message ?? "")
  const code = String(error?.code ?? "")
  if (code === "ER_ACCESS_DENIED_ERROR" || msg.includes("ER_ACCESS_DENIED") || msg.includes("Access denied for user")) {
    const adminUser = process.env.MYSQL_ADMIN_USER ?? "root"
    const adminHost = process.env.MYSQL_ADMIN_HOST ?? process.env.MYSQL_HOST ?? "localhost"
    const adminPort = process.env.MYSQL_ADMIN_PORT ?? process.env.MYSQL_PORT ?? "3306"
    const deniedAccount = msg.match(/Access denied for user '([^']+)'@'([^']+)'/)?.slice(1).join("@")
    const origin = deniedAccount ? ` Origem recusada pelo MySQL: ${deniedAccount}.` : ""
    return (
      `Acesso negado ao MySQL admin (${adminUser}@${adminHost}:${adminPort}).` +
      `${origin} Ajuste MYSQL_ADMIN_USER/MYSQL_ADMIN_PASSWORD ou libere uma conta admin para o host do backend.`
    )
  }
  if (code === "ECONNREFUSED" || msg.includes("ECONNREFUSED")) {
    const adminHost = process.env.MYSQL_ADMIN_HOST ?? process.env.MYSQL_HOST ?? "localhost"
    const adminPort = process.env.MYSQL_ADMIN_PORT ?? process.env.MYSQL_PORT ?? "3306"
    return `MySQL admin indisponivel em ${adminHost}:${adminPort}. Inicie o MySQL local/Compose ou ajuste MYSQL_ADMIN_HOST e MYSQL_ADMIN_PORT.`
  }
  if (msg.includes("ER_DBACCESS_DENIED")) return "Permissao negada para criar database. Verifique os privilegios do usuario admin."
  if (msg.includes("ER_NO_SUCH_TABLE")) return "Tabela nao encontrada no tenant. A criacao do schema pode ter falhado."
  if (msg.includes("host nao pode")) return msg
  return `Falha ao provisionar database tenant: ${msg}`
}
