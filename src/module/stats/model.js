import { getDB } from "../../config/db.js";
import { ObjectId } from "mongodb";

const users = () => getDB().collection("users");
const doctors = () => getDB().collection("doctors");
const appointments = () => getDB().collection("appointments");
const payments = () => getDB().collection("payments");

const getTodayUTC = () => {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export const getPublicStats = async () => {
  const today = getTodayUTC();
  const [totalDoctors, specializations, totalPatients, servedAppointments, upcomingSlots] = await Promise.all([
    doctors().countDocuments({}),
    doctors().distinct("specialization"),
    users().countDocuments({ role: "patient", isBlocked: { $ne: true } }),
    appointments().countDocuments({ status: { $in: ["paid", "approved", "completed"] } }),
    appointments().countDocuments({ status: { $in: ["pending", "paid", "approved"] }, appointmentDate: { $gte: today } }),
  ]);

  return {
    totalDoctors,
    totalSpecializations: specializations.filter((s) => typeof s === "string" && s.trim()).length,
    totalPatients,
    servedAppointments,
    upcomingAppointments: upcomingSlots,
  };
};

export const getPatientStats = async (patientId) => {
  const pid = new ObjectId(patientId);
  const today = getTodayUTC();

  const [totalAppointments, upcomingAppointments, completedAppointments, pendingPayments, spentAgg, recentAppointments] = await Promise.all([
    appointments().countDocuments({ patientId: pid }),
    appointments().countDocuments({
      patientId: pid,
      status: { $in: ["pending", "paid", "approved"] },
      appointmentDate: { $gte: today },
    }),
    appointments().countDocuments({ patientId: pid, status: "completed" }),
    appointments().countDocuments({ patientId: pid, status: "pending" }),
    payments().aggregate([
      { $match: { patientId: pid, status: "paid" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]).toArray(),
    appointments().find({ patientId: pid }, { sort: { createdAt: -1 }, limit: 5 }).toArray(),
  ]);

  const spent = spentAgg[0] || { total: 0, count: 0 };

  return {
    totalAppointments,
    upcomingAppointments,
    completedAppointments,
    pendingPayments,
    verifiedPaymentsCount: spent.count,
    totalSpent: spent.total,
    recentAppointments,
  };
};

export const getDoctorStats = async (doctorUserId) => {
  const did = new ObjectId(doctorUserId);
  const today = getTodayUTC();

  const doctor = await doctors().findOne({ userId: did });
  const doctorId = doctor?._id;

  const [totalAppointments, pendingRequests, todayAppointments, completedAppointments, revenueAgg, recentAppointments] = await Promise.all([
    appointments().countDocuments({ doctorUserId: did }),
    appointments().countDocuments({ doctorUserId: did, status: { $in: ["pending", "paid"] } }),
    appointments().countDocuments({ doctorUserId: did, appointmentDate: today, status: { $in: ["pending", "paid", "approved", "completed"] } }),
    appointments().countDocuments({ doctorUserId: did, status: "completed" }),
    doctorId
      ? payments().aggregate([
          { $match: { doctorId, status: "paid" } },
          { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
        ]).toArray()
      : Promise.resolve([]),
    appointments().find({ doctorUserId: did }, { sort: { createdAt: -1 }, limit: 5 }).toArray(),
  ]);

  const revenue = revenueAgg[0] || { total: 0, count: 0 };

  return {
    hasProfile: Boolean(doctor),
    totalAppointments,
    pendingRequests,
    todayAppointments,
    completedAppointments,
    verifiedPaymentsCount: revenue.count,
    verifiedRevenue: revenue.total,
    recentAppointments,
  };
};

export const getAdminStats = async () => {
  const [totalUsers, totalPatients, totalDoctorsUsers, totalDoctorProfiles, totalAppointments, statusAgg, revenueAgg, recentAppointments, recentPayments] = await Promise.all([
    users().countDocuments({}),
    users().countDocuments({ role: "patient" }),
    users().countDocuments({ role: "doctor" }),
    doctors().countDocuments({}),
    appointments().countDocuments({}),
    appointments().aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]).toArray(),
    payments().aggregate([
      { $match: { status: "paid" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]).toArray(),
    appointments().find({}, { sort: { createdAt: -1 }, limit: 6 }).toArray(),
    payments().find({}, { sort: { createdAt: -1 }, limit: 6 }).toArray(),
  ]);

  const revenue = revenueAgg[0] || { total: 0, count: 0 };
  const statusCounts = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));

  return {
    totalUsers,
    totalPatients,
    totalDoctors: totalDoctorProfiles,
    totalDoctorUsers: totalDoctorsUsers,
    totalAppointments,
    appointmentStatusCounts: {
      pending: statusCounts.pending || 0,
      paid: statusCounts.paid || 0,
      approved: statusCounts.approved || 0,
      completed: statusCounts.completed || 0,
      cancelled: statusCounts.cancelled || 0,
    },
    verifiedPaymentsCount: revenue.count,
    verifiedRevenue: revenue.total,
    recentAppointments,
    recentPayments,
  };
};
