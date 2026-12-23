import Stripe from "stripe";
import { ObjectId } from "mongodb";
import { isValidObjectId } from "../../utils/validation.js";
import { findAppointmentById, markAppointmentPaidIfPending } from "../appointment/model.js";
import {
  createPayment,
  findPaymentBySessionId,
  findLatestPaymentForAppointment,
  findPendingPaymentForAppointment,
  updatePaymentBySessionId,
  hasProcessedEvent,
  listPayments,
} from "./model.js";
import { getPagination } from "../../utils/validation.js";

const CURRENCY = "bdt";

let stripeClient;

const getStripe = () => {
  if (stripeClient) return stripeClient;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  stripeClient = new Stripe(key);
  return stripeClient;
};

export const setStripeClientForTests = (client) => {
  stripeClient = client;
};

const getClientUrl = () => (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/+$/, "");

const toAmountInMinorUnits = (fee) => Math.round(Number(fee) * 100);

const isStripeSessionOpen = (session) =>
  session && session.status === "open" && session.payment_status !== "paid";

const buildCheckoutSession = async (stripe, appointment) => {
  const amount = toAmountInMinorUnits(appointment.consultationFee);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("INVALID_AMOUNT");
  }

  const clientUrl = getClientUrl();

  return stripe.checkout.sessions.create({
    mode: "payment",
    success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}&appointment_id=${appointment._id.toString()}`,
    cancel_url: `${clientUrl}/payment/cancel?appointment_id=${appointment._id.toString()}`,
    client_reference_id: appointment._id.toString(),
    customer_email: appointment.patientEmail,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: CURRENCY,
          unit_amount: amount,
          product_data: {
            name: `Doctor consultation - ${appointment.doctorName}`,
            description: `${appointment.specialization} | ${appointment.appointmentDate} ${appointment.slot} (UTC)`,
          },
        },
      },
    ],
    metadata: {
      appointmentId: appointment._id.toString(),
      patientId: appointment.patientId.toString(),
      doctorId: appointment.doctorId.toString(),
    },
  });
};

export const createCheckoutSession = async (req, res) => {
  try {
    if (req.user.role !== "patient") {
      return res.status(403).json({ success: false, message: "Only patients can pay for appointments" });
    }

    const stripe = getStripe();
    if (!stripe) {
      return res.status(500).json({ success: false, message: "Stripe is not configured" });
    }

    const { appointmentId } = req.body ?? {};
    if (typeof appointmentId !== "string" || !isValidObjectId(appointmentId)) {
      return res.status(400).json({ success: false, message: "A valid appointmentId is required" });
    }

    const appointment = await findAppointmentById(appointmentId);
    if (!appointment) {
      return res.status(404).json({ success: false, message: "Appointment not found" });
    }

    if (appointment.patientId.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: "You can only pay for your own appointment" });
    }

    if (appointment.status === "cancelled") {
      return res.status(400).json({ success: false, message: "Cancelled appointments cannot be paid for" });
    }

    if (appointment.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: appointment.status === "paid"
          ? "This appointment has already been paid for"
          : "This appointment is not eligible for payment",
      });
    }

    const amount = toAmountInMinorUnits(appointment.consultationFee);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: "Appointment fee is invalid" });
    }

    const existingPending = await findPendingPaymentForAppointment(appointmentId);
    if (existingPending) {
      try {
        const existingSession = await stripe.checkout.sessions.retrieve(existingPending.stripeSessionId);
        if (isStripeSessionOpen(existingSession) && existingSession.url) {
          return res.status(200).json({
            success: true,
            message: "Existing checkout session retrieved",
            url: existingSession.url,
            sessionId: existingSession.id,
          });
        }

        if (existingSession.payment_status === "paid") {
          return res.status(409).json({
            success: false,
            message: "Payment already completed. Please refresh your appointments.",
          });
        }

        await updatePaymentBySessionId(existingPending.stripeSessionId, { status: "expired" });
      } catch {
        await updatePaymentBySessionId(existingPending.stripeSessionId, { status: "expired" });
      }
    }

    const session = await buildCheckoutSession(stripe, appointment);

    await createPayment({
      appointmentId,
      patientId: req.user.id,
      doctorId: appointment.doctorId.toString(),
      stripeSessionId: session.id,
      stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : null,
      amount,
      currency: CURRENCY,
      status: "pending",
    });

    return res.status(200).json({
      success: true,
      message: "Checkout session created",
      url: session.url,
      sessionId: session.id,
    });
  } catch (error) {
    console.error("Create checkout session failed:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const markPaymentAndAppointmentPaid = async ({ session, eventId }) => {
  const stripeSessionId = session.id;
  const payment = await findPaymentBySessionId(stripeSessionId);

  if (!payment) {
    return { ok: false, reason: "payment_not_found" };
  }

  if (eventId && (await hasProcessedEvent(stripeSessionId, eventId))) {
    return { ok: true, duplicate: true };
  }

  const metaAppointmentId = session.metadata?.appointmentId;
  const metaPatientId = session.metadata?.patientId;
  if (!metaAppointmentId || !metaPatientId) {
    return { ok: false, reason: "missing_metadata" };
  }

  if (
    payment.appointmentId.toString() !== metaAppointmentId ||
    payment.patientId.toString() !== metaPatientId
  ) {
    return { ok: false, reason: "metadata_mismatch" };
  }

  if (session.currency?.toLowerCase() !== payment.currency || session.amount_total !== payment.amount) {
    await updatePaymentBySessionId(stripeSessionId, { status: "amount_mismatch" }, eventId);
    return { ok: false, reason: "amount_mismatch" };
  }

  if (session.payment_status !== "paid") {
    return { ok: false, reason: "not_paid" };
  }

  const appointment = await findAppointmentById(payment.appointmentId.toString());
  if (!appointment) {
    await updatePaymentBySessionId(stripeSessionId, { status: "appointment_missing" }, eventId);
    return { ok: false, reason: "appointment_missing" };
  }

  if (appointment.status === "cancelled") {
    await updatePaymentBySessionId(stripeSessionId, { status: "cancelled_appointment" }, eventId);
    return { ok: false, reason: "appointment_cancelled" };
  }

  // Only pending -> paid. If already paid/approved/completed, keep idempotent.
  if (appointment.status === "pending") {
    await markAppointmentPaidIfPending(payment.appointmentId.toString());
  }

  await updatePaymentBySessionId(
    stripeSessionId,
    {
      status: "paid",
      stripePaymentIntentId:
        typeof session.payment_intent === "string" ? session.payment_intent : payment.stripePaymentIntentId,
      paidAt: new Date(),
    },
    eventId
  );

  return { ok: true };
};

export const stripeWebhookHandler = async (req, res) => {
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripe || !webhookSecret) {
    return res.status(500).json({ success: false, message: "Stripe webhook is not configured" });
  }

  const signature = req.headers["stripe-signature"];
  if (!signature || typeof signature !== "string") {
    return res.status(400).json({ success: false, message: "Missing Stripe signature" });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
  } catch (error) {
    console.error("Stripe webhook signature verification failed:", error.message);
    return res.status(400).json({ success: false, message: "Invalid Stripe webhook signature" });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const result = await markPaymentAndAppointmentPaid({ session, eventId: event.id });
        if (!result.ok && !result.duplicate) {
          console.warn("Checkout completed but not applied:", result.reason, session.id);
        }
        break;
      }
      case "checkout.session.expired": {
        const session = event.data.object;
        const payment = await findPaymentBySessionId(session.id);
        if (payment && payment.status === "pending") {
          await updatePaymentBySessionId(session.id, { status: "expired" }, event.id);
        } else if (payment && event.id) {
          await updatePaymentBySessionId(session.id, {}, event.id);
        }
        break;
      }
      case "checkout.session.async_payment_failed": {
        const session = event.data.object;
        const payment = await findPaymentBySessionId(session.id);
        if (payment && payment.status !== "paid") {
          await updatePaymentBySessionId(session.id, { status: "failed" }, event.id);
        }
        break;
      }
      default:
        break;
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error("Stripe webhook processing failed:", error);
    return res.status(500).json({ success: false, message: "Webhook processing failed" });
  }
};

export const getPaymentStatus = async (req, res) => {
  try {
    const { appointmentId } = req.params;
    if (!isValidObjectId(appointmentId)) {
      return res.status(400).json({ success: false, message: "Invalid appointment ID" });
    }

    const appointment = await findAppointmentById(appointmentId);
    if (!appointment) {
      return res.status(404).json({ success: false, message: "Appointment not found" });
    }

    const isOwner = appointment.patientId.toString() === req.user.id;
    const isDoctor = appointment.doctorUserId.toString() === req.user.id;
    const isAdmin = req.user.role === "admin";
    if (!isOwner && !isDoctor && !isAdmin) {
      return res.status(403).json({ success: false, message: "You do not have permission to view this payment" });
    }

    const payment = await findLatestPaymentForAppointment(appointmentId);

    return res.status(200).json({
      success: true,
      appointment: {
        id: appointment._id.toString(),
        status: appointment.status,
        consultationFee: appointment.consultationFee,
        doctorName: appointment.doctorName,
        appointmentDate: appointment.appointmentDate,
        slot: appointment.slot,
      },
      payment: payment
        ? {
            id: payment._id.toString(),
            status: payment.status,
            amount: payment.amount,
            currency: payment.currency,
            stripeSessionId: payment.stripeSessionId,
            createdAt: payment.createdAt,
            updatedAt: payment.updatedAt,
            paidAt: payment.paidAt || null,
          }
        : null,
    });
  } catch (error) {
    console.error("Get payment status failed:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const toSafePayment = (payment) => ({
  id: payment._id.toString(),
  appointmentId: payment.appointmentId?.toString?.() || "",
  patientId: payment.patientId?.toString?.() || "",
  doctorId: payment.doctorId?.toString?.() || "",
  stripeSessionId: payment.stripeSessionId,
  stripePaymentIntentId: payment.stripePaymentIntentId || null,
  amount: payment.amount,
  amountBdt: typeof payment.amount === "number" ? payment.amount / 100 : null,
  currency: payment.currency,
  status: payment.status,
  createdAt: payment.createdAt,
  updatedAt: payment.updatedAt,
  paidAt: payment.paidAt || null,
});

export const getMyPayments = async (req, res) => {
  try {
    if (req.user.role !== "patient") {
      return res.status(403).json({ success: false, message: "Only patients can view this payment history" });
    }

    const { page, limit } = getPagination(req.query);
    const { payments, total } = await listPayments({
      filter: { patientId: new ObjectId(req.user.id) },
      skip: (page - 1) * limit,
      limit,
    });

    return res.status(200).json({
      success: true,
      payments: payments.map(toSafePayment),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Get my payments failed:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

export const getAllPayments = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ success: false, message: "Admin access required" });
    }

    const { page, limit } = getPagination(req.query);
    const filter = {};
    if (typeof req.query.status === "string" && req.query.status.trim()) {
      const status = req.query.status.trim().toLowerCase();
      const allowed = new Set(["pending", "paid", "expired", "failed", "amount_mismatch", "appointment_missing", "cancelled_appointment"]);
      if (!allowed.has(status)) {
        return res.status(400).json({ success: false, message: "Invalid payment status filter" });
      }
      filter.status = status;
    }

    const { payments, total } = await listPayments({
      filter,
      skip: (page - 1) * limit,
      limit,
    });

    return res.status(200).json({
      success: true,
      payments: payments.map(toSafePayment),
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("Get all payments failed:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};
