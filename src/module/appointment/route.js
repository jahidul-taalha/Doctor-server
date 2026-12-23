import express from "express";
import {
  getAppointmentAvailability,
  createAppointmentBooking,
  getMyAppointments,
  getAllAppointmentsAdmin,
  getAppointmentDetails,
  updateAppointmentStatusController,
} from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyRole } from "../../middleware/verifyRole.js";

const router = express.Router();

router.get("/availability/:doctorId", getAppointmentAvailability);
router.post("/", verifyToken, verifyRole("patient"), createAppointmentBooking);
router.get("/my", verifyToken, getMyAppointments);
router.get("/", verifyToken, verifyRole("admin"), getAllAppointmentsAdmin);
router.get("/:id", verifyToken, getAppointmentDetails);
router.patch("/:id/status", verifyToken, updateAppointmentStatusController);

export default router;
