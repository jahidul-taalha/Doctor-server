import { ObjectId } from "mongodb";
import { getDB } from "../../config/db.js";

const USERS_COLLECTION = "users";
const SAFE_USER_PROJECTION = { projection: { password: 0 } };

const getUsersCollection = () => getDB().collection(USERS_COLLECTION);

const getAllUsers = async ({ skip, limit }) => {
  const collection = getUsersCollection();
  const [users, total] = await Promise.all([
    collection
      .find({}, { ...SAFE_USER_PROJECTION, sort: { createdAt: -1 }, skip, limit })
      .toArray(),
    collection.countDocuments({}),
  ]);

  return { users, total };
};

const findUserByIdSafe = async (userId) =>
  getUsersCollection().findOne({ _id: new ObjectId(userId) }, SAFE_USER_PROJECTION);

const updateUserById = async (userId, fields) =>
  getUsersCollection().findOneAndUpdate(
    { _id: new ObjectId(userId) },
    { $set: { ...fields, updatedAt: new Date() } },
    { ...SAFE_USER_PROJECTION, returnDocument: "after" }
  );

export { getAllUsers, findUserByIdSafe, updateUserById };
