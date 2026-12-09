import express from "express"
import { getMeuBonus, getBonusEquipe, postAdiantamento, deleteAdiantamento } from "../controllers/bonusController.js"
import { requireAuth } from "../middleware/auth.js"
import { requireFeature } from "../middleware/requireFeature.js"

const router = express.Router()

// Dinamica de bonus (Safra): so organizacoes com FEATURE_BONUS_HABILITADA = 1.
router.get("/bonus/meu", requireAuth, requireFeature("BONUS"), getMeuBonus)
router.get("/bonus/equipe", requireAuth, requireFeature("BONUS"), getBonusEquipe)
router.post("/bonus/adiantamentos", requireAuth, requireFeature("BONUS"), postAdiantamento)
router.delete("/bonus/adiantamentos/:id", requireAuth, requireFeature("BONUS"), deleteAdiantamento)

export default router
