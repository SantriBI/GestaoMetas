import { buscarMeuBonus } from "../services/bonus/bonusService.js"
import { RetrospectivaError, buscarRetrospectiva } from "../services/retrospectiva/retrospectivaService.js"
import { getScopedLojaScope } from "../services/requestScope.js"

// Vendedor ve a propria retrospectiva (mes anterior por padrao).
export async function getMinhaRetrospectiva(req, res) {
  try {
    const empresaId = req.auth?.empresa_id ?? null
    const sk = req.auth?.sk_vendedor ?? null
    const lojaScope = await getScopedLojaScope(req, { required: false })
    if (lojaScope.error) return res.status(lojaScope.error.status).json({ error: lojaScope.error.message })

    // Bonus do mes so onde a dinamica esta habilitada.
    const buscarBonus = req.auth?.featureBonusHabilitada
      ? async (chave) => {
          const meu = await buscarMeuBonus(empresaId, sk, { ano: Number(chave.slice(0, 4)), lojaScope })
          const mesBonus = meu.meses.find((m) => m.mes === chave)
          return mesBonus ? { total: mesBonus.bonus.total } : null
        }
      : null

    const data = await buscarRetrospectiva(empresaId, sk, { mes: req.query?.mes ?? null, lojaScope, buscarBonus })
    return res.json({ data })
  } catch (error) {
    if (error instanceof RetrospectivaError) return res.status(error.statusCode).json({ error: error.message })
    console.error("Erro ao montar a retrospectiva:", error)
    return res.status(500).json({ error: "Erro ao montar a retrospectiva." })
  }
}
