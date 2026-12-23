import express from "express";
import { createCheckoutSession, getPaymentStatus, getMyPayments, getAllPayments } from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyRole } from "../../middleware/verifyRole.js";

const router = express.Router();

router.post("/create-checkout-session", verifyToken, verifyRole("patient"), createCheckoutSession);
router.get("/my", verifyToken, verifyRole("patient"), getMyPayments);
router.get("/", verifyToken, verifyRole("admin"), getAllPayments);
router.get("/appointment/:appointmentId", verifyToken, getPaymentStatus);

export default router;
