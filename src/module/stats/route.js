import express from "express";
import { getPublicStatsController, getDashboardStatsController } from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";

const router = express.Router();

router.get("/public", getPublicStatsController);
router.get("/dashboard", verifyToken, getDashboardStatsController);

export default router;
