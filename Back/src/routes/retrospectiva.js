import express from "express"
import { getMinhaRetrospectiva } from "../controllers/retrospectivaController.js"
import { requireAuth } from "../middleware/auth.js"

const router = express.Router()
router.get("/retrospectiva/meu", requireAuth, getMinhaRetrospectiva)
export default router
