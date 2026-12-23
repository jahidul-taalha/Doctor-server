import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const PAYMENTS_COLLECTION = "payments";
const getPaymentsCollection = () => getDB().collection(PAYMENTS_COLLECTION);

let indexesPromise;

const ensurePaymentIndexes = () => {
  if (!indexesPromise) {
    const collection = getPaymentsCollection();

    indexesPromise = Promise.all([
      collection.createIndex({ stripeSessionId: 1 }, { unique: true, name: "uniq_payment_session" }),
      collection.createIndex(
        { stripeEventIds: 1 },
        { name: "idx_payment_event_ids" }
      ),
      collection.createIndex({ appointmentId: 1, createdAt: -1 }, { name: "idx_payment_appointment" }),
      collection.createIndex({ patientId: 1, createdAt: -1 }, { name: "idx_payment_patient" }),
      collection.createIndex({ createdAt: -1 }, { name: "idx_payment_created" }),
      collection.createIndex({ status: 1, createdAt: -1 }, { name: "idx_payment_status_created" }),
    ]).catch((error) => {
      indexesPromise = undefined;
      throw error;
    });
  }

  return indexesPromise;
};

const toObjectId = (id) => new ObjectId(id);

const createPayment = async (data) => {
  await ensurePaymentIndexes();
  const now = new Date();
  const doc = {
    appointmentId: toObjectId(data.appointmentId),
    patientId: toObjectId(data.patientId),
    doctorId: toObjectId(data.doctorId),
    stripeSessionId: data.stripeSessionId,
    stripePaymentIntentId: data.stripePaymentIntentId || null,
    amount: data.amount,
    currency: data.currency,
    status: data.status || "pending",
    stripeEventIds: [],
    createdAt: now,
    updatedAt: now,
  };
  const result = await getPaymentsCollection().insertOne(doc);
  return getPaymentsCollection().findOne({ _id: result.insertedId });
};

const findPaymentBySessionId = async (stripeSessionId) =>
  getPaymentsCollection().findOne({ stripeSessionId });

const findLatestPaymentForAppointment = async (appointmentId) =>
  getPaymentsCollection().findOne(
    { appointmentId: toObjectId(appointmentId) },
    { sort: { createdAt: -1 } }
  );

const findPendingPaymentForAppointment = async (appointmentId) =>
  getPaymentsCollection().findOne(
    { appointmentId: toObjectId(appointmentId), status: "pending" },
    { sort: { createdAt: -1 } }
  );

const updatePaymentBySessionId = async (stripeSessionId, fields, eventId) => {
  await ensurePaymentIndexes();
  const update = { $set: { ...fields, updatedAt: new Date() } };
  if (eventId) {
    update.$addToSet = { stripeEventIds: eventId };
  }
  return getPaymentsCollection().findOneAndUpdate({ stripeSessionId }, update, {
    returnDocument: "after",
  });
};

const recordPaymentEvent = async (stripeSessionId, eventId) => {
  if (!eventId) return null;
  await ensurePaymentIndexes();
  return getPaymentsCollection().findOneAndUpdate(
    { stripeSessionId },
    { $addToSet: { stripeEventIds: eventId }, $set: { updatedAt: new Date() } },
    { returnDocument: "after" }
  );
};

const hasProcessedEvent = async (stripeSessionId, eventId) => {
  if (!eventId) return false;
  const existing = await getPaymentsCollection().findOne({ stripeSessionId, stripeEventIds: eventId });
  return Boolean(existing);
};

const listPayments = async ({ filter = {}, skip = 0, limit = 10 }) => {
  await ensurePaymentIndexes();
  const collection = getPaymentsCollection();
  const [items, total] = await Promise.all([
    collection.find(filter, { sort: { createdAt: -1 }, skip, limit }).toArray(),
    collection.countDocuments(filter),
  ]);
  return { payments: items, total };
};

const sumVerifiedRevenue = async (filter = {}) => {
  await ensurePaymentIndexes();
  const rows = await getPaymentsCollection().aggregate([
    { $match: { ...filter, status: "paid" } },
    { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]).toArray();
  return rows[0] || { total: 0, count: 0 };
};

export {
  ensurePaymentIndexes,
  createPayment,
  findPaymentBySessionId,
  findLatestPaymentForAppointment,
  findPendingPaymentForAppointment,
  updatePaymentBySessionId,
  recordPaymentEvent,
  hasProcessedEvent,
  listPayments,
  sumVerifiedRevenue,
};
