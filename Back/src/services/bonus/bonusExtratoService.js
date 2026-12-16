import ExcelJS from "exceljs"
import { queryTenantByEmpresaId } from "../../db/mysql-tenants.js"
import {
  BonusError,
  REGIMES,
  buscarMetricasAnoEquipe,
  buscarMetricasAnoVendedor,
  configPadrao,
  indicadoresDaConfig,
  listarAdiantamentos,
  listarConfigsVendedor,
  listarVendedoresDoEscopo,
  mesAtualChave,
} from "./bonusService.js"
import { calcularBonusMes } from "./bonusRegras.js"

const MES_RE = /^(\d{4})-(0[1-9]|1[0-2])$/
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/
const VALOR_MAXIMO = 1_000_000

function pad2(n) {
  return String(n).padStart(2, "0")
}

function dinheiro(value) {
  const n = Number(value ?? 0)
  return Math.round(((Number.isFinite(n) ? n : 0) + Number.EPSILON) * 100) / 100
}

function dataIso(valor) {
  if (valor instanceof Date) return `${valor.getFullYear()}-${pad2(valor.getMonth() + 1)}-${pad2(valor.getDate())}`
  return String(valor ?? "").slice(0, 10)
}

function ultimoDiaDoMes(chave) {
  const [ano, mes] = chave.split("-").map(Number)
  return `${chave}-${pad2(new Date(ano, mes, 0).getDate())}`
}

function validarMes(mes) {
  const texto = String(mes ?? "").trim()
  if (!MES_RE.test(texto)) throw new BonusError("mes deve estar no formato AAAA-MM.", 400)
  return texto
}

// ---------------------------------------------------------------------------------------------
// Regime por vendedor
// ---------------------------------------------------------------------------------------------

export function validarConfig(entrada, { premiacaoHabilitada = false } = {}) {
  const skVendedor = Number(entrada?.skVendedor)
  if (!Number.isInteger(skVendedor) || skVendedor <= 0) throw new BonusError("Vendedor invalido.", 400)

  const regime = String(entrada?.regime ?? "BONUS").toUpperCase()
  if (!REGIMES.includes(regime)) throw new BonusError("Regime invalido.", 400)
  // Comissao parametrizada existe so onde a premiacao esta habilitada (hoje: Sao Jorge).
  if (regime === "COMISSAO" && !premiacaoHabilitada) {
    throw new BonusError("Comissao parametrizada nao esta habilitada para esta organizacao.", 400)
  }

  const usaPedidos = entrada?.usaPedidos !== false
  const usaClientes = entrada?.usaClientes !== false
  const usaValor = entrada?.usaValor !== false
  if (regime === "BONUS" && !usaPedidos && !usaClientes && !usaValor) {
    throw new BonusError("Selecione ao menos um indicador para o bonus.", 400)
  }
  return { skVendedor, regime, usaPedidos, usaClientes, usaValor }
}

export async function salvarConfig(
  empresaId,
  entrada,
  { usuarioNome = null, vendedoresEscopo, premiacaoHabilitada = false, query = queryTenantByEmpresaId } = {}
) {
  const dados = validarConfig(entrada, { premiacaoHabilitada })
  if (vendedoresEscopo && !vendedoresEscopo.has(dados.skVendedor)) {
    throw new BonusError("Vendedor fora do escopo de lojas do gerente.", 403)
  }
  await query(
    empresaId,
    `
    INSERT INTO bonus_config_vendedor (sk_vendedor, regime, usa_pedidos, usa_clientes, usa_valor, atualizado_por)
    VALUES (?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE regime = VALUES(regime), usa_pedidos = VALUES(usa_pedidos),
      usa_clientes = VALUES(usa_clientes), usa_valor = VALUES(usa_valor), atualizado_por = VALUES(atualizado_por)
    `,
    [dados.skVendedor, dados.regime, dados.usaPedidos ? 1 : 0, dados.usaClientes ? 1 : 0, dados.usaValor ? 1 : 0, usuarioNome]
  )
  return dados
}

// ---------------------------------------------------------------------------------------------
// Fechamento de mes
// ---------------------------------------------------------------------------------------------

export async function listarFechamentos(empresaId, { skVendedores = null, query = queryTenantByEmpresaId } = {}) {
  if (Array.isArray(skVendedores) && skVendedores.length === 0) return []
  const filtro = Array.isArray(skVendedores) ? `WHERE sk_vendedor IN (${skVendedores.map(() => "?").join(", ")})` : ""
  const rows = await query(
    empresaId,
    `SELECT competencia, sk_vendedor, valor_bonus, pedidos, clientes, valor_vendido, fechado_por_nome, fechado_em
     FROM bonus_fechamentos ${filtro} ORDER BY competencia DESC`,
    Array.isArray(skVendedores) ? skVendedores.map(Number) : []
  )
  return rows.map((r) => ({
    competencia: r.competencia,
    skVendedor: Number(r.sk_vendedor),
    valorBonus: dinheiro(r.valor_bonus),
    pedidos: Number(r.pedidos),
    clientes: Number(r.clientes),
    valorVendido: dinheiro(r.valor_vendido),
    fechadoPorNome: r.fechado_por_nome ?? null,
    fechadoEm: r.fechado_em instanceof Date ? r.fechado_em.toISOString() : r.fechado_em,
  }))
}

/**
 * Fecha um mes ja encerrado para os vendedores do escopo do gerente: congela o bonus apurado
 * (vira credito na conta corrente). Vendedores ja fechados naquele mes sao ignorados.
 */
export async function fecharMes(
  empresaId,
  mes,
  {
    lojaScope,
    usuarioNome = null,
    agora = new Date(),
    query = queryTenantByEmpresaId,
    buscarMetricas = buscarMetricasAnoEquipe,
    buscarVendedores = listarVendedoresDoEscopo,
    buscarConfigs = listarConfigsVendedor,
  } = {}
) {
  const competencia = validarMes(mes)
  if (competencia >= mesAtualChave(agora)) {
    throw new BonusError("So e possivel fechar meses ja encerrados.", 400)
  }
  const ano = Number(competencia.slice(0, 4))

  const [metricasPorVendedor, vendedores, configs] = await Promise.all([
    buscarMetricas(empresaId, ano, lojaScope),
    buscarVendedores(empresaId, lojaScope),
    buscarConfigs(empresaId),
  ])

  let fechados = 0
  let jaFechados = 0
  let totalBonus = 0
  for (const [sk] of vendedores) {
    const config = configs.get(sk) ?? configPadrao()
    const m = metricasPorVendedor.get(sk)?.get(competencia) ?? { pedidos: 0, clientes: 0, valor: 0 }
    const bonus = calcularBonusMes(m, undefined, indicadoresDaConfig(config)).total
    const resultado = await query(
      empresaId,
      `INSERT IGNORE INTO bonus_fechamentos
         (competencia, sk_vendedor, valor_bonus, pedidos, clientes, valor_vendido, fechado_por_nome)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [competencia, sk, bonus, m.pedidos, m.clientes, m.valor, usuarioNome]
    )
    if (Number(resultado?.affectedRows) > 0) {
      fechados += 1
      totalBonus += bonus
    } else {
      jaFechados += 1
    }
  }
  return { competencia, fechados, jaFechados, totalBonus: dinheiro(totalBonus) }
}

/** Reabre o mes enquanto nenhum pagamento foi registrado depois do fechamento. */
export async function reabrirMes(
  empresaId,
  mes,
  { vendedoresEscopo, query = queryTenantByEmpresaId } = {}
) {
  const competencia = validarMes(mes)
  const skEscopo = [...(vendedoresEscopo ?? [])].map(Number)
  if (!skEscopo.length) return { competencia, reabertos: 0 }
  const marcas = skEscopo.map(() => "?").join(", ")

  const bloqueados = await query(
    empresaId,
    `SELECT DISTINCT f.sk_vendedor
       FROM bonus_fechamentos f
       JOIN bonus_lancamentos l
         ON l.sk_vendedor = f.sk_vendedor AND l.cancelado_em IS NULL
        AND l.tipo = 'PAGAMENTO' AND l.criado_em >= f.fechado_em
      WHERE f.competencia = ? AND f.sk_vendedor IN (${marcas})`,
    [competencia, ...skEscopo]
  )
  if (bloqueados.length) {
    throw new BonusError(
      `Ha pagamento registrado depois do fechamento para ${bloqueados.length} vendedor(es). Cancele os pagamentos antes de reabrir o mes.`,
      409
    )
  }

  const resultado = await query(
    empresaId,
    `DELETE FROM bonus_fechamentos WHERE competencia = ? AND sk_vendedor IN (${marcas})`,
    [competencia, ...skEscopo]
  )
  return { competencia, reabertos: Number(resultado?.affectedRows ?? 0) }
}

// ---------------------------------------------------------------------------------------------
// Lancamentos manuais (pagamentos e ajustes)
// ---------------------------------------------------------------------------------------------

export function validarLancamento(entrada, agora = new Date()) {
  const skVendedor = Number(entrada?.skVendedor)
  if (!Number.isInteger(skVendedor) || skVendedor <= 0) throw new BonusError("Vendedor invalido.", 400)

  const tipo = String(entrada?.tipo ?? "").toUpperCase()
  if (!["PAGAMENTO", "AJUSTE"].includes(tipo)) throw new BonusError("Tipo de lancamento invalido.", 400)

  const bruto = dinheiro(entrada?.valor)
  if (!bruto || Math.abs(bruto) > VALOR_MAXIMO) throw new BonusError("Informe um valor valido.", 400)
  // Pagamento sempre reduz o saldo; ajuste respeita o sinal informado (+ credito / - debito).
  const valor = tipo === "PAGAMENTO" ? -Math.abs(bruto) : bruto

  const hoje = `${agora.getFullYear()}-${pad2(agora.getMonth() + 1)}-${pad2(agora.getDate())}`
  const dataLancamento = String(entrada?.dataLancamento ?? hoje).trim()
  if (!DATA_RE.test(dataLancamento) || Number.isNaN(Date.parse(`${dataLancamento}T12:00:00`))) {
    throw new BonusError("dataLancamento deve estar no formato AAAA-MM-DD.", 400)
  }
  const descricao = String(entrada?.descricao ?? "").trim().slice(0, 300) || null
  if (tipo === "AJUSTE" && !descricao) throw new BonusError("Descreva o motivo do ajuste.", 400)

  return { skVendedor, tipo, valor, dataLancamento, descricao }
}

export async function registrarLancamento(
  empresaId,
  entrada,
  { usuarioId = null, usuarioNome = null, vendedoresEscopo, query = queryTenantByEmpresaId } = {}
) {
  const dados = validarLancamento(entrada)
  if (vendedoresEscopo && !vendedoresEscopo.has(dados.skVendedor)) {
    throw new BonusError("Vendedor fora do escopo de lojas do gerente.", 403)
  }
  const resultado = await query(
    empresaId,
    `INSERT INTO bonus_lancamentos (sk_vendedor, tipo, valor, data_lancamento, descricao, origem, criado_por, criado_por_nome)
     VALUES (?, ?, ?, ?, ?, 'MANUAL', ?, ?)`,
    [dados.skVendedor, dados.tipo, dados.valor, dados.dataLancamento, dados.descricao, usuarioId, usuarioNome]
  )
  return { id: Number(resultado.insertId), ...dados }
}

export async function cancelarLancamento(
  empresaId,
  id,
  { usuarioId = null, vendedoresEscopo, query = queryTenantByEmpresaId } = {}
) {
  const idNum = Number(id)
  if (!Number.isInteger(idNum) || idNum <= 0) throw new BonusError("Lancamento invalido.", 400)
  const rows = await query(empresaId, "SELECT id, sk_vendedor FROM bonus_lancamentos WHERE id = ? AND cancelado_em IS NULL", [idNum])
  if (!rows[0]) throw new BonusError("Lancamento nao encontrado.", 404)
  if (vendedoresEscopo && !vendedoresEscopo.has(Number(rows[0].sk_vendedor))) {
    throw new BonusError("Vendedor fora do escopo de lojas do gerente.", 403)
  }
  await query(empresaId, "UPDATE bonus_lancamentos SET cancelado_em = NOW(), cancelado_por = ? WHERE id = ?", [usuarioId, idNum])
  return { id: idNum }
}

// ---------------------------------------------------------------------------------------------
// Extrato (conta corrente)
// ---------------------------------------------------------------------------------------------

/** Junta e ordena as movimentacoes, calculando o saldo corrido. Pura (testavel). */
export function montarLinhasExtrato({ fechamentos = [], adiantamentos = [], lancamentos = [] }) {
  const linhas = []

  for (const f of fechamentos) {
    linhas.push({
      chave: `F-${f.competencia}`,
      data: ultimoDiaDoMes(f.competencia),
      tipo: "BONUS",
      descricao: `Bônus de ${f.competencia.slice(5)}/${f.competencia.slice(0, 4)}`,
      competencia: f.competencia,
      valor: dinheiro(f.valorBonus),
      origem: "APURACAO",
      id: null,
      cancelavel: false,
    })
  }
  for (const a of adiantamentos) {
    linhas.push({
      chave: `A-${a.id}`,
      data: a.dataAdiantamento,
      tipo: "ADIANTAMENTO",
      descricao: a.observacao ? `Adiantamento — ${a.observacao}` : "Adiantamento",
      competencia: a.mesDesconto,
      valor: -dinheiro(a.valor),
      origem: "MANUAL",
      id: a.id,
      cancelavel: false,
    })
  }
  for (const l of lancamentos) {
    linhas.push({
      chave: `L-${l.id}`,
      data: l.dataLancamento,
      tipo: l.tipo,
      descricao: l.descricao ?? (l.tipo === "PAGAMENTO" ? "Pagamento" : "Ajuste"),
      competencia: null,
      valor: dinheiro(l.valor),
      origem: l.origem,
      id: l.id,
      cancelavel: true,
    })
  }

  // Na mesma data o credito vem antes dos debitos.
  linhas.sort((a, b) => a.data.localeCompare(b.data) || Math.sign(b.valor) - Math.sign(a.valor) || a.chave.localeCompare(b.chave))

  let saldo = 0
  for (const linha of linhas) {
    saldo = dinheiro(saldo + linha.valor)
    linha.saldo = saldo
  }
  return { linhas, saldo }
}

async function listarLancamentos(empresaId, skVendedores, query) {
  if (!skVendedores.length) return []
  const rows = await query(
    empresaId,
    `SELECT id, sk_vendedor, tipo, valor, data_lancamento, descricao, origem, criado_por_nome, criado_em
       FROM bonus_lancamentos
      WHERE cancelado_em IS NULL AND sk_vendedor IN (${skVendedores.map(() => "?").join(", ")})`,
    skVendedores.map(Number)
  )
  return rows.map((r) => ({
    id: Number(r.id),
    skVendedor: Number(r.sk_vendedor),
    tipo: r.tipo,
    valor: dinheiro(r.valor),
    dataLancamento: dataIso(r.data_lancamento),
    descricao: r.descricao ?? null,
    origem: r.origem ?? "MANUAL",
    criadoPorNome: r.criado_por_nome ?? null,
  }))
}

/** Extrato de um vendedor: saldo corrido + o que ainda esta em apuracao (nao fechado). */
export async function buscarExtrato(
  empresaId,
  skVendedor,
  {
    lojaScope,
    agora = new Date(),
    query = queryTenantByEmpresaId,
    buscarMetricas = buscarMetricasAnoVendedor,
    buscarConfigs = listarConfigsVendedor,
  } = {}
) {
  const sk = Number(skVendedor)
  if (!Number.isInteger(sk) || sk <= 0) throw new BonusError("Vendedor invalido.", 400)

  const [fechamentos, adiantamentos, lancamentos, configs] = await Promise.all([
    listarFechamentos(empresaId, { skVendedores: [sk], query }),
    listarAdiantamentos(empresaId, { skVendedores: [sk] }),
    listarLancamentos(empresaId, [sk], query),
    buscarConfigs(empresaId),
  ])

  const { linhas, saldo } = montarLinhasExtrato({ fechamentos, adiantamentos, lancamentos })

  // Em apuracao: meses do ano corrente ja iniciados e ainda nao fechados.
  const config = configs.get(sk) ?? configPadrao()
  const ano = agora.getFullYear()
  const mesAtual = mesAtualChave(agora)
  const fechadas = new Set(fechamentos.map((f) => f.competencia))
  const metricas = await buscarMetricas(empresaId, sk, ano, lojaScope)
  const emApuracao = []
  for (let mes = 1; mes <= agora.getMonth() + 1; mes += 1) {
    const chave = `${ano}-${pad2(mes)}`
    if (fechadas.has(chave)) continue
    const bonus = calcularBonusMes(metricas.get(chave) ?? {}, undefined, indicadoresDaConfig(config)).total
    emApuracao.push({ competencia: chave, bonus, parcial: chave === mesAtual })
  }

  return {
    skVendedor: sk,
    config,
    saldo,
    linhas,
    emApuracao,
    mesesFechados: [...fechadas].sort(),
  }
}

/** Visao do gerente: saldo e situacao de fechamento de cada vendedor do escopo. */
export async function buscarContaCorrenteEquipe(
  empresaId,
  lojaScope,
  { agora = new Date(), query = queryTenantByEmpresaId, buscarVendedores = listarVendedoresDoEscopo } = {}
) {
  const vendedores = await buscarVendedores(empresaId, lojaScope)
  const sks = [...vendedores.keys()]
  const [fechamentos, adiantamentos, lancamentos] = await Promise.all([
    listarFechamentos(empresaId, { skVendedores: sks, query }),
    listarAdiantamentos(empresaId, { skVendedores: sks }),
    listarLancamentos(empresaId, sks, query),
  ])

  const porVendedor = (itens, chave = "skVendedor") => {
    const mapa = new Map()
    for (const item of itens) {
      if (!mapa.has(item[chave])) mapa.set(item[chave], [])
      mapa.get(item[chave]).push(item)
    }
    return mapa
  }
  const f = porVendedor(fechamentos)
  const a = porVendedor(adiantamentos)
  const l = porVendedor(lancamentos)

  const lista = sks.map((sk) => {
    const { saldo } = montarLinhasExtrato({ fechamentos: f.get(sk) ?? [], adiantamentos: a.get(sk) ?? [], lancamentos: l.get(sk) ?? [] })
    return { skVendedor: sk, nome: vendedores.get(sk), saldo }
  })
  lista.sort((x, y) => y.saldo - x.saldo || String(x.nome).localeCompare(String(y.nome)))

  return {
    vendedores: lista,
    totalAPagar: dinheiro(lista.filter((v) => v.saldo > 0).reduce((s, v) => s + v.saldo, 0)),
    totalDevedor: dinheiro(lista.filter((v) => v.saldo < 0).reduce((s, v) => s + v.saldo, 0)),
    mesesFechados: [...new Set(fechamentos.map((x) => x.competencia))].sort().reverse(),
    totalVendedores: sks.length,
    // Quantos vendedores do escopo ja estao fechados em cada mes (para o botao "Fechar mes").
    fechadosPorMes: Object.fromEntries(
      [...new Set(fechamentos.map((x) => x.competencia))].map((mes) => [mes, fechamentos.filter((x) => x.competencia === mes).length])
    ),
  }
}

// ---------------------------------------------------------------------------------------------
// Exportacao
// ---------------------------------------------------------------------------------------------

export async function gerarExtratoXlsx({ nomeVendedor, extrato }) {
  const wb = new ExcelJS.Workbook()
  wb.created = new Date()
  const ws = wb.addWorksheet("Extrato")

  ws.addRow([`Extrato de bônus — ${nomeVendedor ?? `Vendedor ${extrato.skVendedor}`}`]).font = { bold: true, size: 14 }
  ws.addRow([`Saldo atual: ${extrato.saldo.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`])
  ws.addRow([])

  const cabecalho = ws.addRow(["Data", "Tipo", "Descrição", "Competência", "Valor (R$)", "Saldo (R$)"])
  cabecalho.font = { bold: true }
  const rotulos = { BONUS: "Bônus", ADIANTAMENTO: "Adiantamento", PAGAMENTO: "Pagamento", AJUSTE: "Ajuste" }
  for (const l of extrato.linhas) {
    ws.addRow([
      l.data.split("-").reverse().join("/"),
      rotulos[l.tipo] ?? l.tipo,
      l.descricao,
      l.competencia ? `${l.competencia.slice(5)}/${l.competencia.slice(0, 4)}` : "",
      l.valor,
      l.saldo,
    ])
  }
  ws.getColumn(1).width = 12
  ws.getColumn(2).width = 14
  ws.getColumn(3).width = 46
  ws.getColumn(4).width = 13
  ws.getColumn(5).width = 14
  ws.getColumn(6).width = 14
  ws.getColumn(5).numFmt = '#,##0.00;[Red]-#,##0.00'
  ws.getColumn(6).numFmt = '#,##0.00;[Red]-#,##0.00'

  return wb.xlsx.writeBuffer()
}
