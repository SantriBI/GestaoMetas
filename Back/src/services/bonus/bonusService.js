import { queryOracleByEmpresaId } from "../../db/oracle-tenants.js"
import { BONUS_ADIANTAMENTOS_DDL, queryTenantByEmpresaId } from "../../db/mysql-tenants.js"
import { buildLojaInCondition, resolveLojaColumnName } from "../lojaScopeService.js"
import { getAllowedSellerCodesByEmpresaId, isSellerAllowed } from "../tenantSellerScope.js"
import { calcularBonusMes, descreverFaixas } from "./bonusRegras.js"

export class BonusError extends Error {
  constructor(message, statusCode = 400) {
    super(message)
    this.name = "BonusError"
    this.statusCode = statusCode
  }
}

const MES_RE = /^(\d{4})-(0[1-9]|1[0-2])$/
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/
const VALOR_MAXIMO_ADIANTAMENTO = 1_000_000


// Uma criacao de tabela por organizacao por processo (CREATE TABLE IF NOT EXISTS e barato, mas
// nao precisa ser repetido a cada request). Falha nao fica em cache: tenta de novo na proxima.
const tabelaGarantida = new Map()

function garantirTabelaAdiantamentos(empresaId) {
  if (!tabelaGarantida.has(empresaId)) {
    // O usuario da aplicacao normalmente nao tem CREATE no banco do tenant (a tabela nasce na
    // subida do backend, via conexao admin - ver mysql-tenants.js). Sem permissao, segue: se a
    // tabela existir a consulta funciona; se nao, a consulta falha com o erro real.
    const promessa = queryTenantByEmpresaId(empresaId, BONUS_ADIANTAMENTOS_DDL).catch((error) => {
      if (error?.errno === 1142 || error?.errno === 1044) return null
      tabelaGarantida.delete(empresaId)
      throw error
    })
    tabelaGarantida.set(empresaId, promessa)
  }
  return tabelaGarantida.get(empresaId)
}

function normalizeRow(row) {
  return Object.fromEntries(Object.entries(row ?? {}).map(([key, value]) => [key.toLowerCase(), value]))
}

function numero(value) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function dinheiro(value) {
  return Math.round((numero(value) + Number.EPSILON) * 100) / 100
}

function pad2(n) {
  return String(n).padStart(2, "0")
}

export function mesAtualChave(agora = new Date()) {
  return `${agora.getFullYear()}-${pad2(agora.getMonth() + 1)}`
}

export function proximoMesChave(chave) {
  const [ano, mes] = chave.split("-").map(Number)
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${pad2(mes + 1)}`
}

export function normalizarAno(ano, agora = new Date()) {
  if (ano == null || ano === "") return agora.getFullYear()
  const parsed = Number(ano)
  if (!Number.isInteger(parsed) || parsed < 2000 || parsed > 2100) {
    throw new BonusError("ano invalido.", 400)
  }
  return parsed
}

function normalizarMes(mes, nomeCampo = "mes") {
  const texto = String(mes ?? "").trim()
  if (!MES_RE.test(texto)) throw new BonusError(`${nomeCampo} deve estar no formato AAAA-MM.`, 400)
  return texto
}

function statusDoMes(chaveMes, mesAtual) {
  if (chaveMes > mesAtual) return "futuro"
  if (chaveMes === mesAtual) return "parcial"
  return "fechado"
}

// ---------------------------------------------------------------------------------------------
// Apuracao no Oracle (FATO_COCKPIT: mesma fonte do ranking e do painel do vendedor)
// ---------------------------------------------------------------------------------------------

// Pedido = orcamento distinto que nao e devolucao; cliente atendido = cliente distinto que
// COMPROU (cliente so com devolucao nao conta - regra do negocio); valor = valor liquido com
// devolucoes abatidas (mesma conta do ranking). O painel do vendedor usa a mesma regra de
// cliente (routes/vendedor.js, clientesMes) para os numeros baterem.
export const SQL_METRICAS = `
  COUNT(DISTINCT CASE WHEN NVL(UPPER(tipo_orcamento.TIPO_SINTETICO), 'X') <> 'DEV' THEN cockpit.ORCAMENTO_ID END) AS pedidos,
  COUNT(DISTINCT CASE WHEN NVL(UPPER(tipo_orcamento.TIPO_SINTETICO), 'X') <> 'DEV' THEN cockpit.SK_CLIENTE END) AS clientes,
  ROUND(NVL(SUM(CASE WHEN UPPER(tipo_orcamento.TIPO_SINTETICO) = 'DEV'
                     THEN NVL(cockpit.VALOR_LIQUIDO_ITEM, 0) * -1
                     ELSE NVL(cockpit.VALOR_LIQUIDO_ITEM, 0) END), 0), 2) AS valor
`

export const SQL_FROM_COCKPIT = `
  FROM fato_cockpit cockpit
  JOIN dim_data dti ON dti.DATANUM = cockpit.SK_DATA
  LEFT JOIN dim_tipo_orcamento tipo_orcamento ON tipo_orcamento.SK_TIPO_ORCAMENTO = cockpit.SK_TIPO_ORCAMENTO
`

function limitesDoAno(ano) {
  return { inicio: `${ano}-01-01`, fim: `${ano + 1}-01-01` }
}

export async function condicaoLojaCockpit(empresaId, lojaScope, prefixo) {
  const coluna = await resolveLojaColumnName(empresaId, "FATO_COCKPIT")
  return buildLojaInCondition(coluna ? `cockpit.${coluna}` : null, lojaScope, prefixo)
}

/** Metricas mes a mes (Jan-Dez) de um vendedor. Retorna Map<'AAAA-MM', {pedidos, clientes, valor}>. */
export async function buscarMetricasAnoVendedor(
  empresaId,
  skVendedor,
  ano,
  lojaScope,
  { query = queryOracleByEmpresaId, resolverLoja = condicaoLojaCockpit } = {}
) {
  const loja = await resolverLoja(empresaId, lojaScope, "bonus_v_loja")
  const { inicio, fim } = limitesDoAno(ano)

  const rows = await query(
    empresaId,
    `
    SELECT
      TO_CHAR(dti.DATA, 'MM') AS mes,
      ${SQL_METRICAS}
    ${SQL_FROM_COCKPIT}
    WHERE cockpit.SK_VENDEDOR = :bonus_sk_vendedor
      AND dti.DATA >= TO_DATE(:bonus_inicio, 'YYYY-MM-DD')
      AND dti.DATA <  TO_DATE(:bonus_fim, 'YYYY-MM-DD')
      AND ${loja.clause}
    GROUP BY TO_CHAR(dti.DATA, 'MM')
    `,
    { bonus_sk_vendedor: Number(skVendedor), bonus_inicio: inicio, bonus_fim: fim, ...loja.binds }
  )

  const mapa = new Map()
  for (const row of rows) {
    const r = normalizeRow(row)
    mapa.set(`${ano}-${String(r.mes).padStart(2, "0")}`, {
      pedidos: numero(r.pedidos),
      clientes: numero(r.clientes),
      valor: dinheiro(r.valor),
    })
  }
  return mapa
}

/** Metricas do ano de todos os vendedores do escopo. Retorna Map<sk, {nome, meses: Map}>. */
export async function buscarMetricasAnoEquipe(
  empresaId,
  ano,
  lojaScope,
  { query = queryOracleByEmpresaId, resolverLoja = condicaoLojaCockpit } = {}
) {
  const loja = await resolverLoja(empresaId, lojaScope, "bonus_e_loja")
  const { inicio, fim } = limitesDoAno(ano)

  const rows = await query(
    empresaId,
    `
    SELECT
      cockpit.SK_VENDEDOR AS sk_vendedor,
      TO_CHAR(dti.DATA, 'MM') AS mes,
      ${SQL_METRICAS}
    ${SQL_FROM_COCKPIT}
    WHERE cockpit.SK_VENDEDOR <> -1
      AND dti.DATA >= TO_DATE(:bonus_inicio, 'YYYY-MM-DD')
      AND dti.DATA <  TO_DATE(:bonus_fim, 'YYYY-MM-DD')
      AND ${loja.clause}
    GROUP BY cockpit.SK_VENDEDOR, TO_CHAR(dti.DATA, 'MM')
    `,
    { bonus_inicio: inicio, bonus_fim: fim, ...loja.binds }
  )

  const porVendedor = new Map()
  for (const row of rows) {
    const r = normalizeRow(row)
    const sk = Number(r.sk_vendedor)
    if (!porVendedor.has(sk)) porVendedor.set(sk, new Map())
    porVendedor.get(sk).set(`${ano}-${String(r.mes).padStart(2, "0")}`, {
      pedidos: numero(r.pedidos),
      clientes: numero(r.clientes),
      valor: dinheiro(r.valor),
    })
  }
  return porVendedor
}

/**
 * Vendedores do escopo de loja do gerente (ranking mensal, view leve) - base da tela de equipe e
 * da validacao de que o vendedor de um adiantamento pertence as lojas dele. Retorna
 * Map<sk, nome>. Vendedores sem conta ativa no tenant ficam de fora (mesma regra do ranking).
 */
export async function listarVendedoresDoEscopo(
  empresaId,
  lojaScope,
  { query = queryOracleByEmpresaId, getAllowedSellerCodes = getAllowedSellerCodesByEmpresaId, resolverColuna = resolveLojaColumnName } = {}
) {
  const coluna = await resolverColuna(empresaId, "VW_RANKING_VENDEDORES")
  const loja = buildLojaInCondition(coluna, lojaScope, "bonus_rank_loja")

  const [rows, permitidos] = await Promise.all([
    query(
      empresaId,
      `
      SELECT DISTINCT sk_vendedor, nome_vendedor
      FROM VW_RANKING_VENDEDORES
      WHERE ${loja.clause}
      `,
      loja.binds
    ),
    getAllowedSellerCodes(empresaId),
  ])

  const mapa = new Map()
  for (const row of rows) {
    const r = normalizeRow(row)
    const sk = Number(r.sk_vendedor)
    if (!Number.isFinite(sk) || sk <= 0 || !isSellerAllowed(permitidos, sk)) continue
    mapa.set(sk, abreviarNome(r.nome_vendedor, sk))
  }
  return mapa
}

// Nomes do ERP vem como "NOME SOBRENOME (LOJA)": tira o sufixo entre parenteses.
function abreviarNome(nome, sk) {
  const limpo = String(nome ?? "").split("(")[0].trim()
  return limpo || `Vendedor ${sk}`
}

// ---------------------------------------------------------------------------------------------
// Adiantamentos (MySQL do tenant)
// ---------------------------------------------------------------------------------------------

function mapAdiantamento(row) {
  return {
    id: Number(row.id),
    skVendedor: Number(row.sk_vendedor),
    valor: dinheiro(row.valor),
    dataAdiantamento:
      row.data_adiantamento instanceof Date
        ? `${row.data_adiantamento.getFullYear()}-${pad2(row.data_adiantamento.getMonth() + 1)}-${pad2(row.data_adiantamento.getDate())}`
        : String(row.data_adiantamento ?? "").slice(0, 10),
    mesDesconto: row.mes_desconto,
    observacao: row.observacao ?? null,
    criadoPorNome: row.criado_por_nome ?? null,
    criadoEm: row.criado_em instanceof Date ? row.criado_em.toISOString() : row.criado_em ?? null,
  }
}

export async function listarAdiantamentos(empresaId, { skVendedores = null, query = queryTenantByEmpresaId } = {}) {
  await garantirTabelaAdiantamentos(empresaId)

  if (Array.isArray(skVendedores) && skVendedores.length === 0) return []

  const filtroVendedor = Array.isArray(skVendedores) ? `AND sk_vendedor IN (${skVendedores.map(() => "?").join(", ")})` : ""
  const rows = await query(
    empresaId,
    `
    SELECT id, sk_vendedor, valor, data_adiantamento, mes_desconto, observacao, criado_por_nome, criado_em
    FROM bonus_adiantamentos
    WHERE cancelado_em IS NULL
      ${filtroVendedor}
    ORDER BY mes_desconto DESC, data_adiantamento DESC, id DESC
    `,
    Array.isArray(skVendedores) ? skVendedores.map(Number) : []
  )
  return rows.map(mapAdiantamento)
}

function somarPorMes(adiantamentos) {
  const mapa = new Map()
  for (const item of adiantamentos) {
    mapa.set(item.mesDesconto, dinheiro((mapa.get(item.mesDesconto) ?? 0) + item.valor))
  }
  return mapa
}

export function validarNovoAdiantamento(entrada, agora = new Date()) {
  const skVendedor = Number(entrada?.skVendedor)
  if (!Number.isInteger(skVendedor) || skVendedor <= 0) throw new BonusError("Vendedor invalido.", 400)

  const valor = dinheiro(entrada?.valor)
  if (!(valor > 0) || valor > VALOR_MAXIMO_ADIANTAMENTO) {
    throw new BonusError("Informe um valor de adiantamento maior que zero.", 400)
  }

  const hoje = `${agora.getFullYear()}-${pad2(agora.getMonth() + 1)}-${pad2(agora.getDate())}`
  const dataAdiantamento = String(entrada?.dataAdiantamento ?? hoje).trim()
  if (!DATA_RE.test(dataAdiantamento) || Number.isNaN(Date.parse(`${dataAdiantamento}T12:00:00`))) {
    throw new BonusError("dataAdiantamento deve estar no formato AAAA-MM-DD.", 400)
  }

  // Padrao do negocio: o adiantamento sai do bonus do mes seguinte ao pedido.
  const mesDesconto = entrada?.mesDesconto
    ? normalizarMes(entrada.mesDesconto, "mesDesconto")
    : proximoMesChave(dataAdiantamento.slice(0, 7))

  const observacao = String(entrada?.observacao ?? "").trim().slice(0, 300) || null

  return { skVendedor, valor, dataAdiantamento, mesDesconto, observacao }
}

export async function registrarAdiantamento(
  empresaId,
  entrada,
  { usuarioId = null, usuarioNome = null, vendedoresEscopo, query = queryTenantByEmpresaId } = {}
) {
  const dados = validarNovoAdiantamento(entrada)

  if (vendedoresEscopo && !vendedoresEscopo.has(dados.skVendedor)) {
    throw new BonusError("Vendedor fora do escopo de lojas do gerente.", 403)
  }

  await garantirTabelaAdiantamentos(empresaId)

  const resultado = await query(
    empresaId,
    `
    INSERT INTO bonus_adiantamentos
      (sk_vendedor, valor, data_adiantamento, mes_desconto, observacao, criado_por, criado_por_nome)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [dados.skVendedor, dados.valor, dados.dataAdiantamento, dados.mesDesconto, dados.observacao, usuarioId, usuarioNome]
  )

  return { id: Number(resultado.insertId), ...dados }
}

export async function cancelarAdiantamento(
  empresaId,
  id,
  { usuarioId = null, vendedoresEscopo, query = queryTenantByEmpresaId } = {}
) {
  const idNum = Number(id)
  if (!Number.isInteger(idNum) || idNum <= 0) throw new BonusError("Adiantamento invalido.", 400)

  await garantirTabelaAdiantamentos(empresaId)

  const rows = await query(
    empresaId,
    "SELECT id, sk_vendedor FROM bonus_adiantamentos WHERE id = ? AND cancelado_em IS NULL",
    [idNum]
  )
  if (!rows[0]) throw new BonusError("Adiantamento nao encontrado.", 404)

  if (vendedoresEscopo && !vendedoresEscopo.has(Number(rows[0].sk_vendedor))) {
    throw new BonusError("Vendedor fora do escopo de lojas do gerente.", 403)
  }

  await query(
    empresaId,
    "UPDATE bonus_adiantamentos SET cancelado_em = NOW(), cancelado_por = ? WHERE id = ?",
    [usuarioId, idNum]
  )
  return { id: idNum }
}

// ---------------------------------------------------------------------------------------------
// Regime por vendedor (padrao: bonus com os 3 indicadores)
// ---------------------------------------------------------------------------------------------

export const REGIMES = ["BONUS", "COMISSAO"]
const CONFIG_PADRAO = { regime: "BONUS", usaPedidos: true, usaClientes: true, usaValor: true }

export function configPadrao() {
  return { ...CONFIG_PADRAO }
}

/** Indicadores que contam para o vendedor; fora do regime de bonus nenhum conta. */
export function indicadoresDaConfig(config) {
  const c = config ?? CONFIG_PADRAO
  if (c.regime !== "BONUS") return { pedidos: false, clientes: false, valor: false }
  return { pedidos: !!c.usaPedidos, clientes: !!c.usaClientes, valor: !!c.usaValor }
}

export async function listarConfigsVendedor(empresaId, { query = queryTenantByEmpresaId } = {}) {
  try {
    const rows = await query(
      empresaId,
      "SELECT sk_vendedor, regime, usa_pedidos, usa_clientes, usa_valor FROM bonus_config_vendedor"
    )
    return new Map(
      rows.map((r) => [
        Number(r.sk_vendedor),
        {
          regime: REGIMES.includes(r.regime) ? r.regime : "BONUS",
          usaPedidos: !!r.usa_pedidos,
          usaClientes: !!r.usa_clientes,
          usaValor: !!r.usa_valor,
        },
      ])
    )
  } catch (error) {
    // Tabela ainda nao criada (backend nao reiniciado): todos no padrao.
    if (error?.errno === 1146) return new Map()
    throw error
  }
}

// ---------------------------------------------------------------------------------------------
// Composicao das respostas
// ---------------------------------------------------------------------------------------------

const METRICAS_ZERADAS = { pedidos: 0, clientes: 0, valor: 0 }

function montarMes(chave, metricas, adiantamentoDoMes, mesAtual, indicadores) {
  const status = statusDoMes(chave, mesAtual)
  const dados = status === "futuro" ? METRICAS_ZERADAS : metricas ?? METRICAS_ZERADAS
  const bonus = calcularBonusMes(dados, undefined, indicadores)
  const adiantamento = adiantamentoDoMes ?? 0
  const liquido = dinheiro(bonus.total - adiantamento)

  return {
    mes: chave,
    status,
    pedidos: dados.pedidos,
    clientes: dados.clientes,
    valor: dados.valor,
    bonus,
    adiantamento,
    liquido,
    saldoDevedor: liquido < 0 ? dinheiro(-liquido) : 0,
  }
}

function mesesDoAno(ano) {
  return Array.from({ length: 12 }, (_, i) => `${ano}-${pad2(i + 1)}`)
}

/**
 * Bonus do ano do proprio vendedor, mes a mes, com os adiantamentos ja descontados.
 * Janela do ano e sempre Jan-Dez do `ano`; meses futuros vem zerados (status "futuro") e o mes
 * corrente vem como "parcial" (ainda acumulando).
 */
export async function buscarMeuBonus(
  empresaId,
  skVendedor,
  { ano, lojaScope, agora = new Date(), buscarMetricas = buscarMetricasAnoVendedor, buscarAdiantamentos = listarAdiantamentos, buscarConfigs = listarConfigsVendedor } = {}
) {
  if (!empresaId) throw new BonusError("empresa_id e obrigatorio.", 400)
  const sk = Number(skVendedor)
  if (!Number.isInteger(sk) || sk <= 0) throw new BonusError("Usuario nao vinculado a um vendedor.", 400)

  const anoRef = normalizarAno(ano, agora)
  const mesAtual = mesAtualChave(agora)

  const [metricas, adiantamentos, configs] = await Promise.all([
    buscarMetricas(empresaId, sk, anoRef, lojaScope),
    buscarAdiantamentos(empresaId, { skVendedores: [sk] }),
    buscarConfigs(empresaId),
  ])
  const config = configs.get(sk) ?? configPadrao()
  const indicadores = indicadoresDaConfig(config)

  const porMes = somarPorMes(adiantamentos)
  const meses = mesesDoAno(anoRef).map((chave) => montarMes(chave, metricas.get(chave), porMes.get(chave), mesAtual, indicadores))

  const realizados = meses.filter((m) => m.status !== "futuro")
  const totais = {
    bonusAno: realizados.reduce((s, m) => s + m.bonus.total, 0),
    adiantamentosAno: dinheiro(meses.reduce((s, m) => s + m.adiantamento, 0)),
    liquidoAno: dinheiro(meses.reduce((s, m) => s + m.liquido, 0)),
    melhorMes: realizados.reduce((melhor, m) => (m.bonus.total > (melhor?.bonus.total ?? 0) ? m : melhor), null)?.mes ?? null,
    mesesComBonus: realizados.filter((m) => m.bonus.total > 0).length,
    pedidosAno: realizados.reduce((s, m) => s + m.pedidos, 0),
    clientesAno: realizados.reduce((s, m) => s + m.clientes, 0),
    valorAno: dinheiro(realizados.reduce((s, m) => s + m.valor, 0)),
  }

  const aDescontar = adiantamentos.filter((a) => a.mesDesconto >= mesAtual)

  return {
    ano: anoRef,
    mesAtual,
    config: { ...config, indicadores },
    meses,
    totais,
    adiantamentos,
    aDescontar: {
      total: dinheiro(aDescontar.reduce((s, a) => s + a.valor, 0)),
      itens: aDescontar,
    },
    faixas: descreverFaixas(),
  }
}

/** Visao do gerente: bonus do ano de todos os vendedores do escopo, mes selecionado em destaque. */
export async function buscarBonusEquipe(
  empresaId,
  lojaScope,
  {
    ano,
    mes = null,
    agora = new Date(),
    buscarMetricas = buscarMetricasAnoEquipe,
    buscarVendedores = listarVendedoresDoEscopo,
    buscarAdiantamentos = listarAdiantamentos,
    buscarConfigs = listarConfigsVendedor,
  } = {}
) {
  if (!empresaId) throw new BonusError("empresa_id e obrigatorio.", 400)

  const anoRef = normalizarAno(ano, agora)
  const mesAtual = mesAtualChave(agora)
  const mesSelecionado = mes ? normalizarMes(mes) : anoRef === agora.getFullYear() ? mesAtual : `${anoRef}-12`
  if (!mesSelecionado.startsWith(`${anoRef}-`)) throw new BonusError("mes fora do ano selecionado.", 400)

  const [metricasPorVendedor, vendedores] = await Promise.all([
    buscarMetricas(empresaId, anoRef, lojaScope),
    buscarVendedores(empresaId, lojaScope),
  ])
  const [adiantamentos, configs] = await Promise.all([
    buscarAdiantamentos(empresaId, { skVendedores: [...vendedores.keys()] }),
    buscarConfigs(empresaId),
  ])

  const adiantamentosPorVendedor = new Map()
  for (const item of adiantamentos) {
    if (!adiantamentosPorVendedor.has(item.skVendedor)) adiantamentosPorVendedor.set(item.skVendedor, [])
    adiantamentosPorVendedor.get(item.skVendedor).push(item)
  }

  const lista = [...vendedores.entries()].map(([sk, nome]) => {
    const itens = adiantamentosPorVendedor.get(sk) ?? []
    const porMes = somarPorMes(itens)
    const metricas = metricasPorVendedor.get(sk) ?? new Map()
    const config = configs.get(sk) ?? configPadrao()
    const indicadores = indicadoresDaConfig(config)
    const meses = mesesDoAno(anoRef).map((chave) => montarMes(chave, metricas.get(chave), porMes.get(chave), mesAtual, indicadores))
    const mesDetalhe = meses.find((m) => m.mes === mesSelecionado)
    const realizados = meses.filter((m) => m.status !== "futuro")

    return {
      skVendedor: sk,
      nome,
      config: { ...config, indicadores },
      mes: mesDetalhe,
      serie: meses.map((m) => ({ mes: m.mes, status: m.status, bonus: m.bonus.total, adiantamento: m.adiantamento, liquido: m.liquido })),
      totaisAno: {
        bonus: realizados.reduce((s, m) => s + m.bonus.total, 0),
        adiantamentos: dinheiro(meses.reduce((s, m) => s + m.adiantamento, 0)),
      },
      adiantamentosPendentes: dinheiro(itens.filter((a) => a.mesDesconto >= mesAtual).reduce((s, a) => s + a.valor, 0)),
    }
  })

  lista.sort((a, b) => b.mes.bonus.total - a.mes.bonus.total || b.mes.valor - a.mes.valor || a.nome.localeCompare(b.nome))

  const resumo = {
    mes: mesSelecionado,
    status: statusDoMes(mesSelecionado, mesAtual),
    totalVendedores: lista.length,
    vendedoresComBonus: lista.filter((v) => v.mes.bonus.total > 0).length,
    totalBonus: lista.reduce((s, v) => s + v.mes.bonus.total, 0),
    totalAdiantamentos: dinheiro(lista.reduce((s, v) => s + v.mes.adiantamento, 0)),
    totalLiquido: dinheiro(lista.reduce((s, v) => s + v.mes.liquido, 0)),
    vendedoresComAdiantamento: lista.filter((v) => v.mes.adiantamento > 0).length,
    totalBonusAno: lista.reduce((s, v) => s + v.totaisAno.bonus, 0),
    totalAdiantamentosAno: dinheiro(lista.reduce((s, v) => s + v.totaisAno.adiantamentos, 0)),
  }

  return {
    ano: anoRef,
    mesAtual,
    mesSelecionado,
    vendedores: lista,
    resumo,
    adiantamentos: adiantamentos.map((a) => ({ ...a, nomeVendedor: vendedores.get(a.skVendedor) ?? `Vendedor ${a.skVendedor}` })),
    faixas: descreverFaixas(),
  }
}
