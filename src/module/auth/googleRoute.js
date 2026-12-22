import express from "express";
import { googleLogin } from "./googleController.js";

const router = express.Router();

router.post("/", googleLogin);

export default router;
