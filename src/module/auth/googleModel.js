import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";
import { normalizeEmail, ensureUserEmailIndex } from "./model.js";

const USERS_COLLECTION = "users";

const getUsersCollection = () => getDB().collection(USERS_COLLECTION);

let googleIdIndexPromise;

const ensureGoogleIdIndex = () => {
  if (!googleIdIndexPromise) {
    googleIdIndexPromise = getUsersCollection()
      .createIndex(
        { googleId: 1 },
        {
          unique: true,
          name: "uniq_users_google_id",
          partialFilterExpression: { googleId: { $type: "string" } },
        }
      )
      .catch((error) => {
        googleIdIndexPromise = undefined;
        throw error;
      });
  }

  return googleIdIndexPromise;
};

const findUserByGoogleId = async (googleId) =>
  getUsersCollection().findOne({ googleId });

const findUserByEmail = async (email) =>
  getUsersCollection().findOne({ email: normalizeEmail(email) });

/**
 * Links a Google ID only when the account has no different Google ID linked.
 * Never modifies role, password or block status.
 */
const linkGoogleId = async (userId, googleId) => {
  await ensureGoogleIdIndex();

  return getUsersCollection().findOneAndUpdate(
    {
      _id: new ObjectId(userId),
      $or: [
        { googleId: { $exists: false } },
        { googleId: null },
        { googleId },
      ],
    },
    { $set: { googleId, updatedAt: new Date() } },
    { returnDocument: "after" }
  );
};

/**
 * New Google users are always created as patients with no password hash,
 * so they cannot log in via the email/password endpoint until they set one.
 */
const createGooglePatient = async ({ name, email, googleId }) => {
  await Promise.all([ensureUserEmailIndex(), ensureGoogleIdIndex()]);

  const now = new Date();
  const user = {
    name,
    email: normalizeEmail(email),
    role: "patient",
    googleId,
    createdAt: now,
    updatedAt: now,
  };

  const result = await getUsersCollection().insertOne(user);

  return getUsersCollection().findOne({ _id: result.insertedId });
};

export {
  ensureGoogleIdIndex,
  findUserByGoogleId,
  findUserByEmail,
  linkGoogleId,
  createGooglePatient,
};
