import express from "express";
import {
  registerPatient,
  loginUser,
  getCurrentUser,
  logoutUser,
} from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";

const router = express.Router();

router.post("/register", registerPatient);
router.post("/login", loginUser);
router.post("/logout", logoutUser);

router.get("/me", verifyToken, getCurrentUser);

export default router;
