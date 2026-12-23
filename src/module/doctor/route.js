import express from "express";
import {
  createDoctorProfile,
  getDoctors,
  getMyDoctorProfile,
  getDoctorDetails,
  updateDoctorProfile,
  deleteDoctorProfile,
} from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyRole } from "../../middleware/verifyRole.js";

const router = express.Router();

router.get("/", getDoctors);
router.get("/me", verifyToken, verifyRole("doctor"), getMyDoctorProfile);
router.get("/:id", getDoctorDetails);

router.post("/", verifyToken, verifyRole("doctor"), createDoctorProfile);
router.put("/:id", verifyToken, updateDoctorProfile);
router.delete("/:id", verifyToken, verifyRole("admin"), deleteDoctorProfile);

export default router;
