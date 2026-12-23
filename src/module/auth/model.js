import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const USERS_COLLECTION = "users";

const getUsersCollection = () => getDB().collection(USERS_COLLECTION);

const normalizeEmail = (email) => email.trim().toLowerCase();

let emailIndexPromise;

const ensureUserEmailIndex = () => {
  if (!emailIndexPromise) {
    emailIndexPromise = getUsersCollection()
      .createIndex({ email: 1 }, { unique: true, name: "uniq_users_email" })
      .catch((error) => {
        emailIndexPromise = undefined;
        throw error;
      });
  }

  return emailIndexPromise;
};

const findUserByEmail = async (email) => {
  return getUsersCollection().findOne({ email: normalizeEmail(email) });
};

const findUserById = async (userId) => {
  if (!ObjectId.isValid(userId)) {
    return null;
  }

  return getUsersCollection().findOne(
    { _id: new ObjectId(userId) },
    { projection: { name: 1, email: 1, role: 1, isBlocked: 1 } }
  );
};

const createUser = async ({ name, email, password, role = "patient", doctorRequest }) => {
  await ensureUserEmailIndex();

  const now = new Date();

  const user = {
    name,
    email: normalizeEmail(email),
    password,
    role,
    ...(doctorRequest ? { doctorRequest } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const result = await getUsersCollection().insertOne(user);

  return getUsersCollection().findOne({ _id: result.insertedId });
};

export { normalizeEmail, ensureUserEmailIndex, findUserByEmail, findUserById, createUser };
