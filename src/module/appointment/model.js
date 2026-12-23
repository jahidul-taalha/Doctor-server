import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const APPOINTMENTS_COLLECTION = "appointments";
const ACTIVE_STATUSES = ["pending", "paid", "approved", "completed"];

const getAppointmentsCollection = () => getDB().collection(APPOINTMENTS_COLLECTION);

let indexesPromise;

const ensureAppointmentIndexes = () => {
  if (!indexesPromise) {
    const collection = getAppointmentsCollection();

    indexesPromise = Promise.all([
      collection.createIndex(
        { doctorId: 1, appointmentDate: 1, slot: 1 },
        {
          unique: true,
          name: "uniq_active_doctor_slot",
          partialFilterExpression: { status: { $in: ACTIVE_STATUSES } },
        }
      ),
      collection.createIndex(
        { patientId: 1, createdAt: -1 },
        { name: "idx_appointment_patient_created" }
      ),
      collection.createIndex(
        { doctorUserId: 1, createdAt: -1 },
        { name: "idx_appointment_doctor_user_created" }
      ),
      collection.createIndex({ createdAt: -1 }, { name: "idx_appointment_created" }),
      collection.createIndex({ status: 1, createdAt: -1 }, { name: "idx_appointment_status_created" }),
    ]).catch((error) => {
      indexesPromise = undefined;
      throw error;
    });
  }

  return indexesPromise;
};

const toObjectId = (id) => new ObjectId(id);

const createAppointment = async (data) => {
  await ensureAppointmentIndexes();

  const now = new Date();
  const doc = {
    ...data,
    patientId: toObjectId(data.patientId),
    doctorId: toObjectId(data.doctorId),
    doctorUserId: toObjectId(data.doctorUserId),
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  const result = await getAppointmentsCollection().insertOne(doc);
  return getAppointmentsCollection().findOne({ _id: result.insertedId });
};

const findAppointmentById = async (appointmentId) =>
  getAppointmentsCollection().findOne({ _id: toObjectId(appointmentId) });

const listAppointments = async ({ filter, skip, limit }) => {
  const collection = getAppointmentsCollection();
  const [appointments, total] = await Promise.all([
    collection
      .find(filter, { sort: { appointmentDate: 1, slot: 1, createdAt: -1 }, skip, limit })
      .toArray(),
    collection.countDocuments(filter),
  ]);

  return { appointments, total };
};

const findActiveAppointmentForSlot = async ({ doctorId, appointmentDate, slot }) =>
  getAppointmentsCollection().findOne({
    doctorId: toObjectId(doctorId),
    appointmentDate,
    slot,
    status: { $in: ACTIVE_STATUSES },
  });

const updateAppointmentStatus = async (appointmentId, status) =>
  getAppointmentsCollection().findOneAndUpdate(
    { _id: toObjectId(appointmentId) },
    { $set: { status, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

const markAppointmentPaidIfPending = async (appointmentId) =>
  getAppointmentsCollection().findOneAndUpdate(
    { _id: toObjectId(appointmentId), status: "pending" },
    { $set: { status: "paid", updatedAt: new Date() } },
    { returnDocument: "after" }
  );

export {
  ACTIVE_STATUSES,
  ensureAppointmentIndexes,
  createAppointment,
  findAppointmentById,
  listAppointments,
  findActiveAppointmentForSlot,
  updateAppointmentStatus,
  markAppointmentPaidIfPending,
};
