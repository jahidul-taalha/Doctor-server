import { ObjectId } from "mongodb";
import { findDoctorById } from "../doctor/model.js";
import {
  ACTIVE_STATUSES,
  createAppointment,
  findAppointmentById,
  listAppointments,
  findActiveAppointmentForSlot,
  updateAppointmentStatus,
} from "./model.js";
import { isValidObjectId, getPagination } from "../../utils/validation.js";

const STATUS_VALUES = new Set(["pending", "paid", "approved", "completed", "cancelled"]);
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const SLOT_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MAX_REASON_LENGTH = 500;

const toSafeAppointment = (appointment) => ({
  id: appointment._id.toString(),
  patientId: appointment.patientId.toString(),
  doctorId: appointment.doctorId.toString(),
  doctorUserId: appointment.doctorUserId.toString(),
  patientName: appointment.patientName,
  patientEmail: appointment.patientEmail,
  doctorName: appointment.doctorName,
  specialization: appointment.specialization,
  consultationFee: appointment.consultationFee,
  appointmentDate: appointment.appointmentDate,
  slot: appointment.slot,
  reason: appointment.reason || "",
  status: appointment.status,
  createdAt: appointment.createdAt,
  updatedAt: appointment.updatedAt,
});

const getTodayUTC = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const parseDateOnly = (value) => {
  if (typeof value !== "string" || !DATE_REGEX.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
};

const formatDateOnly = (date) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const isPastDateTime = (dateValue, slot) => {
  const [hour, minute] = slot.split(":").map(Number);
  const appointmentDateTime = new Date(`${dateValue}T${slot}:00Z`);
  return appointmentDateTime.getTime() < Date.now();
};

const normalizeSlots = (slots) => {
  if (!Array.isArray(slots)) {
    return [];
  }

  const cleaned = [];

  for (const slot of slots) {
    if (typeof slot !== "string") {
      continue;
    }

    const trimmed = slot.trim();

    if (SLOT_REGEX.test(trimmed) && !cleaned.includes(trimmed)) {
      cleaned.push(trimmed);
    }
  }

  return cleaned.sort();
};

const getSlotsForDate = (availability, dateValue) => {
  const date = parseDateOnly(dateValue);

  if (!date) {
    return [];
  }

  if (Array.isArray(availability)) {
    return normalizeSlots(availability);
  }

  if (availability && typeof availability === "object") {
    const dayName = DAY_NAMES[date.getUTCDay()];
    return normalizeSlots(availability[dayName] || []);
  }

  return [];
};

const buildAvailabilityWindow = (availability, days = 14) => {
  const start = getTodayUTC();
  const window = [];

  for (let i = 0; i < days; i += 1) {
    const current = new Date(start);
    current.setUTCDate(start.getUTCDate() + i);
    const date = formatDateOnly(current);
    const slots = getSlotsForDate(availability, date).filter(
      (slot) => !isPastDateTime(date, slot)
    );

    if (slots.length > 0) {
      window.push({ date, day: DAY_NAMES[current.getUTCDay()], slots });
    }
  }

  return window;
};

const isPubliclyVisibleDoctor = (doctor) => {
  const approvalOk = doctor.approvalStatus === "approved" || doctor.approvalStatus === undefined;
  const activeOk = doctor.isActive === true || doctor.isActive === undefined;
  return approvalOk && activeOk;
};

const getDoctorOr404 = async (res, doctorId) => {
  if (!isValidObjectId(doctorId)) {
    res.status(400).json({ success: false, message: "Invalid doctor ID" });
    return null;
  }

  const doctor = await findDoctorById(doctorId);

  if (!doctor || !isPubliclyVisibleDoctor(doctor)) {
    res.status(404).json({ success: false, message: "Doctor not found" });
    return null;
  }

  return doctor;
};

const getAppointmentAvailability = async (req, res) => {
  try {
    const doctor = await getDoctorOr404(res, req.params.doctorId);

    if (!doctor) {
      return undefined;
    }

    const date = req.query.date;

    if (date !== undefined && (typeof date !== "string" || !DATE_REGEX.test(date))) {
      return res.status(400).json({
        success: false,
        message: "Date must be in YYYY-MM-DD format",
      });
    }

    if (typeof date === "string") {
      const parsed = parseDateOnly(date);

      if (!parsed) {
        return res.status(400).json({
          success: false,
          message: "Invalid appointment date",
        });
      }

      const today = getTodayUTC();
      const maxDate = new Date(today);
      maxDate.setUTCDate(today.getUTCDate() + 60);

      if (parsed < today || parsed > maxDate) {
        return res.status(400).json({
          success: false,
          message: "Date must be within the next 60 days",
        });
      }

      const configuredSlots = getSlotsForDate(doctor.availability, date);
      const booked = await listAppointments({
        filter: {
          doctorId: new ObjectId(doctor._id.toString()),
          appointmentDate: date,
          status: { $in: ACTIVE_STATUSES },
        },
        skip: 0,
        limit: 200,
      });

      const bookedSlots = new Set(booked.appointments.map((item) => item.slot));
      const slots = configuredSlots.map((slot) => ({
        time: slot,
        isBooked: bookedSlots.has(slot) || isPastDateTime(date, slot),
      }));

      return res.status(200).json({
        success: true,
        doctorId: doctor._id.toString(),
        date,
        slots,
      });
    }

    const availability = buildAvailabilityWindow(doctor.availability, 14);

    return res.status(200).json({
      success: true,
      doctor: {
        id: doctor._id.toString(),
        name: doctor.name,
        specialization: doctor.specialization,
        consultationFee: doctor.consultationFee,
      },
      availability,
    });
  } catch (error) {
    console.error("Get appointment availability failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const createAppointmentBooking = async (req, res) => {
  try {
    if (req.user.role !== "patient") {
      return res.status(403).json({
        success: false,
        message: "Only patients can book appointments",
      });
    }

    const { doctorId, appointmentDate, slot, reason } = req.body ?? {};

    if (typeof doctorId !== "string" || !isValidObjectId(doctorId)) {
      return res.status(400).json({
        success: false,
        message: "A valid doctorId is required",
      });
    }

    const parsedDate = parseDateOnly(appointmentDate);

    if (!parsedDate) {
      return res.status(400).json({
        success: false,
        message: "Appointment date must be in YYYY-MM-DD format",
      });
    }

    const today = getTodayUTC();
    const maxDate = new Date(today);
    maxDate.setUTCDate(today.getUTCDate() + 60);

    if (parsedDate < today) {
      return res.status(400).json({
        success: false,
        message: "Appointment date cannot be in the past",
      });
    }

    if (parsedDate > maxDate) {
      return res.status(400).json({
        success: false,
        message: "Appointment date must be within the next 60 days",
      });
    }

    if (typeof slot !== "string" || !SLOT_REGEX.test(slot.trim())) {
      return res.status(400).json({
        success: false,
        message: "A valid appointment slot is required",
      });
    }

    const normalizedSlot = slot.trim();

    if (isPastDateTime(appointmentDate, normalizedSlot)) {
      return res.status(400).json({
        success: false,
        message: "Selected appointment time has already passed",
      });
    }

    if (reason !== undefined && (typeof reason !== "string" || reason.trim().length > MAX_REASON_LENGTH)) {
      return res.status(400).json({
        success: false,
        message: `Reason must be a string of at most ${MAX_REASON_LENGTH} characters`,
      });
    }

    const doctor = await findDoctorById(doctorId);

    if (!doctor || !isPubliclyVisibleDoctor(doctor)) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found",
      });
    }

    const allowedSlots = getSlotsForDate(doctor.availability, appointmentDate);

    if (!allowedSlots.includes(normalizedSlot)) {
      return res.status(400).json({
        success: false,
        message: "Selected slot is not available for this doctor",
      });
    }

    // A unique partial index on active doctor/date/slot is the real concurrency guard.
    const existingActive = await findActiveAppointmentForSlot({
      doctorId,
      appointmentDate,
      slot: normalizedSlot,
    });

    if (existingActive) {
      return res.status(409).json({
        success: false,
        message: "This appointment slot has already been booked",
      });
    }

    const appointment = await createAppointment({
      patientId: req.user.id,
      doctorId,
      doctorUserId: doctor.userId.toString(),
      patientName: req.user.name,
      patientEmail: req.user.email,
      doctorName: doctor.name,
      specialization: doctor.specialization,
      consultationFee: doctor.consultationFee,
      appointmentDate,
      slot: normalizedSlot,
      reason: typeof reason === "string" ? reason.trim() : "",
    });

    return res.status(201).json({
      success: true,
      message: "Appointment booked successfully",
      appointment: toSafeAppointment(appointment),
    });
  } catch (error) {
    if (error.code === 11000 || error.codeName === "DuplicateKey") {
      return res.status(409).json({
        success: false,
        message: "This appointment slot has already been booked",
      });
    }

    console.error("Create appointment booking failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getMyAppointments = async (req, res) => {
  try {
    const { page, limit } = getPagination(req.query);
    const filter = {};

    if (req.user.role === "patient") {
      filter.patientId = new ObjectId(req.user.id);
    } else if (req.user.role === "doctor") {
      filter.doctorUserId = new ObjectId(req.user.id);
    } else if (req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to access this resource",
      });
    }

    if (typeof req.query.status === "string" && req.query.status.trim()) {
      const status = req.query.status.trim().toLowerCase();

      if (!STATUS_VALUES.has(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid appointment status filter",
        });
      }

      filter.status = status;
    }

    const { appointments, total } = await listAppointments({
      filter,
      skip: (page - 1) * limit,
      limit,
    });

    return res.status(200).json({
      success: true,
      appointments: appointments.map(toSafeAppointment),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get my appointments failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getAppointmentDetails = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid appointment ID",
      });
    }

    const appointment = await findAppointmentById(id);

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found",
      });
    }

    const isOwnerPatient = appointment.patientId.toString() === req.user.id;
    const isOwnerDoctor = appointment.doctorUserId.toString() === req.user.id;
    const isAdmin = req.user.role === "admin";

    if (!isOwnerPatient && !isOwnerDoctor && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to view this appointment",
      });
    }

    return res.status(200).json({
      success: true,
      appointment: toSafeAppointment(appointment),
    });
  } catch (error) {
    console.error("Get appointment details failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const canTransitionStatus = ({ role, isOwnerPatient, isOwnerDoctor, currentStatus, nextStatus }) => {
  if (role === "admin") {
    // Admin can manage workflow, but "paid" must come from verified Stripe webhook.
    const allowed = {
      pending: new Set(["approved", "cancelled"]),
      paid: new Set(["approved", "cancelled", "completed"]),
      approved: new Set(["completed", "cancelled"]),
      completed: new Set(),
      cancelled: new Set(),
    };
    return allowed[currentStatus]?.has(nextStatus);
  }

  if (role === "patient" && isOwnerPatient) {
    return currentStatus === "pending" && nextStatus === "cancelled";
  }

  if (role === "doctor" && isOwnerDoctor) {
    const allowed = {
      pending: new Set(["approved", "cancelled"]),
      paid: new Set(["approved", "completed", "cancelled"]),
      approved: new Set(["completed", "cancelled"]),
      completed: new Set(),
      cancelled: new Set(),
    };
    return allowed[currentStatus]?.has(nextStatus);
  }

  return false;
};

const updateAppointmentStatusController = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body ?? {};

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid appointment ID",
      });
    }

    if (typeof status !== "string" || !STATUS_VALUES.has(status)) {
      return res.status(400).json({
        success: false,
        message: "A valid appointment status is required",
      });
    }

    const appointment = await findAppointmentById(id);

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: "Appointment not found",
      });
    }

    const isOwnerPatient = appointment.patientId.toString() === req.user.id;
    const isOwnerDoctor = appointment.doctorUserId.toString() === req.user.id;

    if (!isOwnerPatient && !isOwnerDoctor && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to update this appointment",
      });
    }

    if (appointment.status === status) {
      return res.status(200).json({
        success: true,
        message: "Appointment status is already up to date",
        appointment: toSafeAppointment(appointment),
      });
    }

    const allowed = canTransitionStatus({
      role: req.user.role,
      isOwnerPatient,
      isOwnerDoctor,
      currentStatus: appointment.status,
      nextStatus: status,
    });

    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to make this status change",
      });
    }

    const updated = await updateAppointmentStatus(id, status);

    return res.status(200).json({
      success: true,
      message: "Appointment status updated successfully",
      appointment: toSafeAppointment(updated),
    });
  } catch (error) {
    console.error("Update appointment status failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export {
  getAppointmentAvailability,
  createAppointmentBooking,
  getMyAppointments,
  getAppointmentDetails,
  updateAppointmentStatusController,
};

export const getAllAppointmentsAdmin = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required" });
    }

    const { page, limit } = getPagination(req.query);
    const filter = {};

    if (typeof req.query.status === "string" && req.query.status.trim()) {
      const status = req.query.status.trim().toLowerCase();
      if (!STATUS_VALUES.has(status)) {
        return res.status(400).json({ success: false, message: "Invalid appointment status filter" });
      }
      filter.status = status;
    }

    if (typeof req.query.doctorId === "string" && req.query.doctorId.trim()) {
      if (!isValidObjectId(req.query.doctorId.trim())) {
        return res.status(400).json({ success: false, message: "Invalid doctorId filter" });
      }
      filter.doctorId = new ObjectId(req.query.doctorId.trim());
    }

    if (typeof req.query.patientId === "string" && req.query.patientId.trim()) {
      if (!isValidObjectId(req.query.patientId.trim())) {
        return res.status(400).json({ success: false, message: "Invalid patientId filter" });
      }
      filter.patientId = new ObjectId(req.query.patientId.trim());
    }

    const { appointments, total } = await listAppointments({
      filter,
      skip: (page - 1) * limit,
      limit,
    });

    return res.status(200).json({
      success: true,
      appointments: appointments.map(toSafeAppointment),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Get all appointments failed:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};
