import express from "express"
import { getMeuBonus, getBonusEquipe, postAdiantamento, deleteAdiantamento } from "../controllers/bonusController.js"
import {
  deleteFechamento,
  deleteLancamento,
  exportarMeuExtrato,
  getContaCorrenteEquipe,
  getExtratoVendedor,
  getMeuExtrato,
  postFecharMes,
  postLancamento,
  putConfigVendedor,
} from "../controllers/bonusExtratoController.js"
import { requireAuth } from "../middleware/auth.js"
import { requireFeature } from "../middleware/requireFeature.js"

const router = express.Router()

// Dinamica de bonus (Safra): so organizacoes com FEATURE_BONUS_HABILITADA = 1.
router.get("/bonus/meu", requireAuth, requireFeature("BONUS"), getMeuBonus)
router.get("/bonus/equipe", requireAuth, requireFeature("BONUS"), getBonusEquipe)
router.post("/bonus/adiantamentos", requireAuth, requireFeature("BONUS"), postAdiantamento)
router.delete("/bonus/adiantamentos/:id", requireAuth, requireFeature("BONUS"), deleteAdiantamento)

const bonus = [requireAuth, requireFeature("BONUS")]
router.get("/bonus/extrato/meu", ...bonus, getMeuExtrato)
router.get("/bonus/extrato/meu/exportar", ...bonus, exportarMeuExtrato)
router.get("/bonus/conta-corrente", ...bonus, getContaCorrenteEquipe)
router.get("/bonus/extrato/vendedor/:sk", ...bonus, getExtratoVendedor)
router.post("/bonus/fechamentos", ...bonus, postFecharMes)
router.delete("/bonus/fechamentos/:mes", ...bonus, deleteFechamento)
router.post("/bonus/lancamentos", ...bonus, postLancamento)
router.delete("/bonus/lancamentos/:id", ...bonus, deleteLancamento)
router.put("/bonus/config", ...bonus, putConfigVendedor)

export default router
