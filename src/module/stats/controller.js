import { getPublicStats, getPatientStats, getDoctorStats, getAdminStats } from "./model.js";

const toSafeAppointment = (appointment) => ({
  id: appointment._id.toString(),
  patientId: appointment.patientId?.toString?.() || "",
  doctorId: appointment.doctorId?.toString?.() || "",
  patientName: appointment.patientName,
  doctorName: appointment.doctorName,
  specialization: appointment.specialization,
  consultationFee: appointment.consultationFee,
  appointmentDate: appointment.appointmentDate,
  slot: appointment.slot,
  status: appointment.status,
  createdAt: appointment.createdAt,
});

const toSafePayment = (payment) => ({
  id: payment._id.toString(),
  appointmentId: payment.appointmentId?.toString?.() || "",
  patientId: payment.patientId?.toString?.() || "",
  amount: payment.amount,
  amountBdt: typeof payment.amount === "number" ? payment.amount / 100 : null,
  currency: payment.currency,
  status: payment.status,
  stripeSessionId: payment.stripeSessionId,
  createdAt: payment.createdAt,
  paidAt: payment.paidAt || null,
});

export const getPublicStatsController = async (req, res) => {
  try {
    const stats = await getPublicStats();
    return res.status(200).json({ success: true, stats });
  } catch (error) {
    console.error("Get public stats failed:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

export const getDashboardStatsController = async (req, res) => {
  try {
    const role = req.user.role;
    let stats;

    if (role === "patient") {
      stats = await getPatientStats(req.user.id);
      stats.recentAppointments = (stats.recentAppointments || []).map(toSafeAppointment);
    } else if (role === "doctor") {
      stats = await getDoctorStats(req.user.id);
      stats.recentAppointments = (stats.recentAppointments || []).map(toSafeAppointment);
    } else if (role === "admin") {
      stats = await getAdminStats();
      stats.recentAppointments = (stats.recentAppointments || []).map(toSafeAppointment);
      stats.recentPayments = (stats.recentPayments || []).map(toSafePayment);
      stats.verifiedRevenueBdt = typeof stats.verifiedRevenue === "number" ? stats.verifiedRevenue / 100 : null;
    } else {
      return res.status(403).json({ success: false, message: "Unauthorized role" });
    }

    return res.status(200).json({ success: true, role, stats });
  } catch (error) {
    console.error("Get dashboard stats failed:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};
