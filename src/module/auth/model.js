import { getDB } from "../../config/db.js";

const USERS_COLLECTION = "users";

const getUsersCollection = () => getDB().collection(USERS_COLLECTION);

const normalizeEmail = (email) => email.trim().toLowerCase();

const findUserByEmail = async (email) => {
  return getUsersCollection().findOne({ email: normalizeEmail(email) });
};

const createUser = async ({ name, email, password, role = "patient" }) => {
  const now = new Date();

  const user = {
    name,
    email: normalizeEmail(email),
    password,
    role,
    createdAt: now,
    updatedAt: now,
  };

  const result = await getUsersCollection().insertOne(user);

  return getUsersCollection().findOne({ _id: result.insertedId });
};

export { findUserByEmail, createUser };
