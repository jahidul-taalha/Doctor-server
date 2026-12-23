import express from "express";
import { createCheckoutSession, getPaymentStatus } from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyRole } from "../../middleware/verifyRole.js";

const router = express.Router();

router.post("/create-checkout-session", verifyToken, verifyRole("patient"), createCheckoutSession);
router.get("/appointment/:appointmentId", verifyToken, getPaymentStatus);

export default router;
