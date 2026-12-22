import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const DOCTORS_COLLECTION = "doctors";

const getDoctorsCollection = () => getDB().collection(DOCTORS_COLLECTION);

let indexesPromise;

const ensureDoctorIndexes = () => {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      getDoctorsCollection().createIndex({ userId: 1 }, { unique: true, name: "uniq_doctor_user" }),
      getDoctorsCollection().createIndex({ specialization: 1 }, { name: "idx_doctor_specialization" }),
      getDoctorsCollection().createIndex({ consultationFee: 1 }, { name: "idx_doctor_fee" }),
    ]).catch((error) => {
      indexesPromise = undefined;
      throw error;
    });
  }

  return indexesPromise;
};

const createDoctor = async (data) => {
  await ensureDoctorIndexes();

  const now = new Date();
  const result = await getDoctorsCollection().insertOne({
    ...data,
    userId: new ObjectId(data.userId),
    createdAt: now,
    updatedAt: now,
  });

  return getDoctorsCollection().findOne({ _id: result.insertedId });
};

const findDoctorById = async (doctorId) =>
  getDoctorsCollection().findOne({ _id: new ObjectId(doctorId) });

const findDoctorByUserId = async (userId) =>
  getDoctorsCollection().findOne({ userId: new ObjectId(userId) });

const listDoctors = async ({ filter, sort, skip, limit }) => {
  const collection = getDoctorsCollection();
  const [doctors, total] = await Promise.all([
    collection.find(filter, { sort, skip, limit }).toArray(),
    collection.countDocuments(filter),
  ]);

  return { doctors, total };
};

const updateDoctorById = async (doctorId, fields) =>
  getDoctorsCollection().findOneAndUpdate(
    { _id: new ObjectId(doctorId) },
    { $set: { ...fields, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

const deleteDoctorById = async (doctorId) => {
  const result = await getDoctorsCollection().deleteOne({
    _id: new ObjectId(doctorId),
  });

  return result.deletedCount;
};

export {
  ensureDoctorIndexes,
  createDoctor,
  findDoctorById,
  findDoctorByUserId,
  listDoctors,
  updateDoctorById,
  deleteDoctorById,
};
