import express from "express";
import {
  registerPatient,
  loginUser,
  getCurrentUser,
  logoutUser,
} from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import googleRoutes from "./googleRoute.js";

const router = express.Router();

router.post("/register", registerPatient);
router.post("/login", loginUser);
router.post("/logout", logoutUser);
router.use("/google", googleRoutes);

router.get("/me", verifyToken, getCurrentUser);

export default router;
