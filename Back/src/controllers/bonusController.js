import {
  BonusError,
  buscarBonusEquipe,
  buscarMeuBonus,
  cancelarAdiantamento,
  listarVendedoresDoEscopo,
  registrarAdiantamento,
} from "../services/bonus/bonusService.js"
import { verificarSeUsuarioEhGerente } from "../services/parametrosPremiacaoService.js"
import { getScopedLojaScope } from "../services/requestScope.js"

function handleError(res, error, fallbackMessage) {
  if (error instanceof BonusError) {
    return res.status(error.statusCode).json({ error: error.message })
  }
  console.error(fallbackMessage, error)
  return res.status(500).json({ error: fallbackMessage })
}

export function createBonusController(deps = {}) {
  const {
    buscarMeu = buscarMeuBonus,
    buscarEquipe = buscarBonusEquipe,
    registrar = registrarAdiantamento,
    cancelar = cancelarAdiantamento,
    listarVendedores = listarVendedoresDoEscopo,
    verificarGerente = verificarSeUsuarioEhGerente,
    resolverLojaScope = getScopedLojaScope,
  } = deps

  // Revalida o papel de gerente e o escopo de loja no servidor (nunca confia no
  // empresa_acesso do frontend) - mesmo padrao de /premiacao/equipe.
  async function autorizarGerente(req, res) {
    const empresaId = req.auth?.empresa_id ?? null
    const ehGerente = await verificarGerente(empresaId, req.auth?.id_usuario ?? null, {
      cpf: req.auth?.cpf ?? null,
      role: req.auth?.role ?? null,
    })
    if (!ehGerente) {
      res.status(403).json({ error: "Apenas gerentes podem acessar o bonus da equipe." })
      return null
    }

    const lojaScope = await resolverLojaScope(req)
    if (lojaScope.error) {
      res.status(lojaScope.error.status).json({ error: lojaScope.error.message })
      return null
    }

    return { empresaId, lojaScope }
  }

  async function getMeuBonus(req, res) {
    try {
      const empresaId = req.auth?.empresa_id ?? null
      // required:false - vendedor em varias lojas ve o bonus somado (a regra e por vendedor/mes).
      const lojaScope = await resolverLojaScope(req, { required: false })
      if (lojaScope.error) return res.status(lojaScope.error.status).json({ error: lojaScope.error.message })

      const data = await buscarMeu(empresaId, req.auth?.sk_vendedor ?? null, {
        ano: req.query?.ano ?? null,
        lojaScope,
      })
      return res.json({ data })
    } catch (error) {
      return handleError(res, error, "Erro ao buscar o bonus do vendedor.")
    }
  }

  async function getBonusEquipe(req, res) {
    try {
      const contexto = await autorizarGerente(req, res)
      if (!contexto) return

      const data = await buscarEquipe(contexto.empresaId, contexto.lojaScope, {
        ano: req.query?.ano ?? null,
        mes: req.query?.mes ?? null,
      })
      return res.json({ data })
    } catch (error) {
      return handleError(res, error, "Erro ao buscar o bonus da equipe.")
    }
  }

  async function postAdiantamento(req, res) {
    try {
      const contexto = await autorizarGerente(req, res)
      if (!contexto) return

      const vendedoresEscopo = new Set((await listarVendedores(contexto.empresaId, contexto.lojaScope)).keys())
      const criado = await registrar(contexto.empresaId, req.body ?? {}, {
        usuarioId: req.auth?.id_usuario ?? null,
        usuarioNome: req.auth?.nome ?? null,
        vendedoresEscopo,
      })
      return res.status(201).json({ data: criado })
    } catch (error) {
      return handleError(res, error, "Erro ao registrar o adiantamento.")
    }
  }

  async function deleteAdiantamento(req, res) {
    try {
      const contexto = await autorizarGerente(req, res)
      if (!contexto) return

      const vendedoresEscopo = new Set((await listarVendedores(contexto.empresaId, contexto.lojaScope)).keys())
      const removido = await cancelar(contexto.empresaId, req.params?.id, {
        usuarioId: req.auth?.id_usuario ?? null,
        vendedoresEscopo,
      })
      return res.json({ data: removido })
    } catch (error) {
      return handleError(res, error, "Erro ao cancelar o adiantamento.")
    }
  }

  return { getMeuBonus, getBonusEquipe, postAdiantamento, deleteAdiantamento }
}

export const { getMeuBonus, getBonusEquipe, postAdiantamento, deleteAdiantamento } = createBonusController()
