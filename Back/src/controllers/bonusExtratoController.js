import { BonusError, listarConfigsVendedor, listarVendedoresDoEscopo } from "../services/bonus/bonusService.js"
import {
  buscarContaCorrenteEquipe,
  buscarExtrato,
  cancelarLancamento,
  fecharMes,
  gerarExtratoXlsx,
  reabrirMes,
  registrarLancamento,
  salvarConfig,
} from "../services/bonus/bonusExtratoService.js"
import { verificarSeUsuarioEhGerente } from "../services/parametrosPremiacaoService.js"
import { getScopedLojaScope } from "../services/requestScope.js"

function handleError(res, error, fallbackMessage) {
  if (error instanceof BonusError) return res.status(error.statusCode).json({ error: error.message })
  console.error(fallbackMessage, error)
  return res.status(500).json({ error: fallbackMessage })
}

async function autorizarGerente(req, res) {
  const empresaId = req.auth?.empresa_id ?? null
  const ehGerente = await verificarSeUsuarioEhGerente(empresaId, req.auth?.id_usuario ?? null, {
    cpf: req.auth?.cpf ?? null,
    role: req.auth?.role ?? null,
  })
  if (!ehGerente) {
    res.status(403).json({ error: "Apenas gerentes podem acessar esta funcao." })
    return null
  }
  const lojaScope = await getScopedLojaScope(req)
  if (lojaScope.error) {
    res.status(lojaScope.error.status).json({ error: lojaScope.error.message })
    return null
  }
  const vendedores = await listarVendedoresDoEscopo(empresaId, lojaScope)
  return { empresaId, lojaScope, vendedores, vendedoresEscopo: new Set(vendedores.keys()) }
}

const usuario = (req) => ({ usuarioId: req.auth?.id_usuario ?? null, usuarioNome: req.auth?.nome ?? null })

// Vendedor ve o proprio extrato.
export async function getMeuExtrato(req, res) {
  try {
    const empresaId = req.auth?.empresa_id ?? null
    const lojaScope = await getScopedLojaScope(req, { required: false })
    if (lojaScope.error) return res.status(lojaScope.error.status).json({ error: lojaScope.error.message })
    const data = await buscarExtrato(empresaId, req.auth?.sk_vendedor ?? null, { lojaScope })
    return res.json({ data })
  } catch (error) {
    return handleError(res, error, "Erro ao buscar o extrato.")
  }
}

export async function exportarMeuExtrato(req, res) {
  try {
    const empresaId = req.auth?.empresa_id ?? null
    const lojaScope = await getScopedLojaScope(req, { required: false })
    if (lojaScope.error) return res.status(lojaScope.error.status).json({ error: lojaScope.error.message })
    const extrato = await buscarExtrato(empresaId, req.auth?.sk_vendedor ?? null, { lojaScope })
    return enviarXlsx(res, await gerarExtratoXlsx({ nomeVendedor: req.auth?.nome ?? null, extrato }))
  } catch (error) {
    return handleError(res, error, "Erro ao exportar o extrato.")
  }
}

function enviarXlsx(res, buffer) {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  res.setHeader("Content-Disposition", 'attachment; filename="extrato-bonus.xlsx"')
  return res.send(Buffer.from(buffer))
}

// Gerente.
export async function getContaCorrenteEquipe(req, res) {
  try {
    const ctx = await autorizarGerente(req, res)
    if (!ctx) return
    const [data, configs] = await Promise.all([
      buscarContaCorrenteEquipe(ctx.empresaId, ctx.lojaScope),
      listarConfigsVendedor(ctx.empresaId),
    ])
    return res.json({
      data: { ...data, premiacaoHabilitada: !!req.auth?.featurePremiacaoHabilitada, configs: Object.fromEntries(configs) },
    })
  } catch (error) {
    return handleError(res, error, "Erro ao buscar a conta corrente da equipe.")
  }
}

export async function getExtratoVendedor(req, res) {
  try {
    const ctx = await autorizarGerente(req, res)
    if (!ctx) return
    const sk = Number(req.params.sk)
    if (!ctx.vendedoresEscopo.has(sk)) return res.status(403).json({ error: "Vendedor fora do escopo de lojas do gerente." })
    const extrato = await buscarExtrato(ctx.empresaId, sk, { lojaScope: ctx.lojaScope })
    if (req.query?.formato === "xlsx") {
      return enviarXlsx(res, await gerarExtratoXlsx({ nomeVendedor: ctx.vendedores.get(sk), extrato }))
    }
    return res.json({ data: { ...extrato, nome: ctx.vendedores.get(sk) } })
  } catch (error) {
    return handleError(res, error, "Erro ao buscar o extrato do vendedor.")
  }
}

export async function postFecharMes(req, res) {
  try {
    const ctx = await autorizarGerente(req, res)
    if (!ctx) return
    const data = await fecharMes(ctx.empresaId, req.body?.mes, { lojaScope: ctx.lojaScope, usuarioNome: req.auth?.nome ?? null })
    return res.status(201).json({ data })
  } catch (error) {
    return handleError(res, error, "Erro ao fechar o mes.")
  }
}

export async function deleteFechamento(req, res) {
  try {
    const ctx = await autorizarGerente(req, res)
    if (!ctx) return
    const data = await reabrirMes(ctx.empresaId, req.params.mes, { vendedoresEscopo: ctx.vendedoresEscopo })
    return res.json({ data })
  } catch (error) {
    return handleError(res, error, "Erro ao reabrir o mes.")
  }
}

export async function postLancamento(req, res) {
  try {
    const ctx = await autorizarGerente(req, res)
    if (!ctx) return
    const data = await registrarLancamento(ctx.empresaId, req.body ?? {}, { ...usuario(req), vendedoresEscopo: ctx.vendedoresEscopo })
    return res.status(201).json({ data })
  } catch (error) {
    return handleError(res, error, "Erro ao registrar o lancamento.")
  }
}

export async function deleteLancamento(req, res) {
  try {
    const ctx = await autorizarGerente(req, res)
    if (!ctx) return
    const data = await cancelarLancamento(ctx.empresaId, req.params.id, { ...usuario(req), vendedoresEscopo: ctx.vendedoresEscopo })
    return res.json({ data })
  } catch (error) {
    return handleError(res, error, "Erro ao cancelar o lancamento.")
  }
}

export async function putConfigVendedor(req, res) {
  try {
    const ctx = await autorizarGerente(req, res)
    if (!ctx) return
    const data = await salvarConfig(ctx.empresaId, req.body ?? {}, {
      usuarioNome: req.auth?.nome ?? null,
      vendedoresEscopo: ctx.vendedoresEscopo,
      premiacaoHabilitada: !!req.auth?.featurePremiacaoHabilitada,
    })
    return res.json({ data })
  } catch (error) {
    return handleError(res, error, "Erro ao salvar a configuracao do vendedor.")
  }
}
