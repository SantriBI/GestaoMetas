import { queryOracleByEmpresaId } from "../../db/oracle-tenants.js"
import { SQL_FROM_COCKPIT, SQL_METRICAS, condicaoLojaCockpit, mesAtualChave } from "../bonus/bonusService.js"
import { mesAnterior, montarRetrospectiva, proximoMes, resumirMes } from "./retrospectivaRegras.js"

const MES_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

export class RetrospectivaError extends Error {
  constructor(message, statusCode = 400) {
    super(message)
    this.statusCode = statusCode
  }
}

function normalizeRow(row) {
  return Object.fromEntries(Object.entries(row ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
}

function num(v) {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}

/** Mes da retrospectiva: o informado ou o mes anterior ao corrente. Nunca o corrente/futuro. */
export function resolverMes(mes, agora = new Date()) {
  const atual = mesAtualChave(agora)
  const alvo = mes ? String(mes).trim() : mesAnterior(atual)
  if (!MES_RE.test(alvo)) throw new RetrospectivaError("mes deve estar no formato AAAA-MM.", 400)
  if (alvo >= atual) throw new RetrospectivaError("A retrospectiva so existe para meses encerrados.", 400)
  return alvo
}

const filtroMeses = `
      AND dti.DATA >= TO_DATE(:retro_ini, 'YYYY-MM-DD')
      AND dti.DATA <  TO_DATE(:retro_fim, 'YYYY-MM-DD')`

export async function buscarRetrospectiva(
  empresaId,
  skVendedor,
  { mes, lojaScope, agora = new Date(), query = queryOracleByEmpresaId, resolverLoja = condicaoLojaCockpit, buscarBonus = null } = {}
) {
  if (!empresaId) throw new RetrospectivaError("empresa_id e obrigatorio.", 400)
  const sk = Number(skVendedor)
  if (!Number.isInteger(sk) || sk <= 0) throw new RetrospectivaError("Usuario nao vinculado a um vendedor.", 400)

  const chave = resolverMes(mes, agora)
  const anterior = mesAnterior(chave)
  const ini = `${anterior}-01`
  const fim = `${proximoMes(chave)}-01`
  const iniAtual = `${chave}-01`

  const loja = await resolverLoja(empresaId, lojaScope, "retro_loja")
  const lojaEquipe = await resolverLoja(empresaId, lojaScope, "retro_eq_loja")
  const binds = { retro_sk: sk, retro_ini: ini, retro_fim: fim, ...loja.binds }

  // Totais mensais (clientes distintos por mes) e serie diaria do vendedor: 2 meses, 1 ida ao cockpit cada.
  const [mensais, diarias] = await Promise.all([
    query(
      empresaId,
      `SELECT TO_CHAR(dti.DATA, 'YYYY-MM') AS mes, ${SQL_METRICAS}
       ${SQL_FROM_COCKPIT}
       WHERE cockpit.SK_VENDEDOR = :retro_sk ${filtroMeses} AND ${loja.clause}
       GROUP BY TO_CHAR(dti.DATA, 'YYYY-MM')`,
      binds
    ),
    query(
      empresaId,
      `SELECT TO_CHAR(dti.DATA, 'YYYY-MM-DD') AS dia, ${SQL_METRICAS}
       ${SQL_FROM_COCKPIT}
       WHERE cockpit.SK_VENDEDOR = :retro_sk ${filtroMeses} AND ${loja.clause}
       GROUP BY TO_CHAR(dti.DATA, 'YYYY-MM-DD')`,
      binds
    ),
  ])

  const metricasPorMes = new Map(mensais.map((r) => {
    const x = normalizeRow(r)
    return [x.mes, { pedidos: num(x.pedidos), clientes: num(x.clientes), valor: num(x.valor) }]
  }))
  const serie = diarias.map((r) => {
    const x = normalizeRow(r)
    return { dia: x.dia, valor: num(x.valor), pedidos: num(x.pedidos) }
  })

  const resumoAtual = resumirMes(chave, metricasPorMes.get(chave), serie.filter((d) => d.dia.startsWith(chave)))
  const resumoAnterior = resumirMes(anterior, metricasPorMes.get(anterior), serie.filter((d) => d.dia.startsWith(anterior)))

  // Complementos: se falharem, a retrospectiva segue sem eles.
  const [meta, ranking, bonus] = await Promise.all([
    buscarMeta(empresaId, sk, chave, query).catch((e) => (console.error("[retrospectiva] meta:", e.message), null)),
    buscarRanking(empresaId, sk, iniAtual, `${proximoMes(chave)}-01`, lojaEquipe, query).catch((e) => (console.error("[retrospectiva] ranking:", e.message), null)),
    buscarBonus ? buscarBonus(chave).catch(() => null) : null,
  ])

  const retrospectiva = montarRetrospectiva({
    mes: chave,
    atual: resumoAtual,
    anterior: resumoAnterior.valor > 0 || resumoAnterior.pedidos > 0 ? resumoAnterior : null,
    meta,
    ranking,
    bonus,
  })
  return { ...retrospectiva, serieDiaria: serie.filter((d) => d.dia.startsWith(chave)).sort((a, b) => a.dia.localeCompare(b.dia)) }
}

async function buscarMeta(empresaId, sk, chave, query) {
  const exata = await query(
    empresaId,
    `SELECT NVL(SUM(meta.VL_META), 0) AS meta_mes
       FROM fato_meta meta JOIN dim_data dti ON dti.DATANUM = meta.SK_DATA
      WHERE meta.SK_VENDEDOR = :retro_m_sk AND TO_CHAR(dti.DATA, 'YYYY-MM') = :retro_m_mes`,
    { retro_m_sk: sk, retro_m_mes: chave }
  )
  const valor = num(normalizeRow(exata[0]).meta_mes)
  if (valor > 0) return { valor, herdada: false }

  // Mesma regra de "meta herdada" do ranking: ultima meta cadastrada ate o mes.
  const herdada = await query(
    empresaId,
    `SELECT NVL(SUM(meta.VL_META), 0) AS meta_mes
       FROM fato_meta meta JOIN dim_data dti ON dti.DATANUM = meta.SK_DATA
      WHERE meta.SK_VENDEDOR = :retro_h_sk
        AND TO_CHAR(dti.DATA, 'YYYY-MM') = (
          SELECT MAX(TO_CHAR(d2.DATA, 'YYYY-MM')) FROM fato_meta m2 JOIN dim_data d2 ON d2.DATANUM = m2.SK_DATA
           WHERE m2.SK_VENDEDOR = :retro_h_sk2 AND TO_CHAR(d2.DATA, 'YYYY-MM') <= :retro_h_mes)`,
    { retro_h_sk: sk, retro_h_sk2: sk, retro_h_mes: chave }
  )
  const valorHerdado = num(normalizeRow(herdada[0]).meta_mes)
  return valorHerdado > 0 ? { valor: valorHerdado, herdada: true } : null
}

async function buscarRanking(empresaId, sk, ini, fim, loja, query) {
  const rows = await query(
    empresaId,
    `SELECT cockpit.SK_VENDEDOR AS sk_vendedor,
            ROUND(NVL(SUM(CASE WHEN UPPER(tipo_orcamento.TIPO_SINTETICO) = 'DEV'
                               THEN NVL(cockpit.VALOR_LIQUIDO_ITEM, 0) * -1
                               ELSE NVL(cockpit.VALOR_LIQUIDO_ITEM, 0) END), 0), 2) AS valor
       ${SQL_FROM_COCKPIT}
      WHERE cockpit.SK_VENDEDOR <> -1
        AND dti.DATA >= TO_DATE(:retro_r_ini, 'YYYY-MM-DD')
        AND dti.DATA <  TO_DATE(:retro_r_fim, 'YYYY-MM-DD')
        AND ${loja.clause}
      GROUP BY cockpit.SK_VENDEDOR`,
    { retro_r_ini: ini, retro_r_fim: fim, ...loja.binds }
  )
  const lista = rows.map((r) => {
    const x = normalizeRow(r)
    return { sk: Number(x.sk_vendedor), valor: num(x.valor) }
  }).filter((v) => v.valor > 0).sort((a, b) => b.valor - a.valor)

  const indice = lista.findIndex((v) => v.sk === sk)
  if (indice < 0) return null
  const media = lista.reduce((s, v) => s + v.valor, 0) / lista.length
  return {
    posicao: indice + 1,
    total: lista.length,
    mediaTime: Math.round(media * 100) / 100,
    diferencaParaProximo: indice > 0 ? Math.round((lista[indice - 1].valor - lista[indice].valor) * 100) / 100 : 0,
  }
}
