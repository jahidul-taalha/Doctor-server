import { ObjectId } from "mongodb";

const isValidObjectId = (id) =>
  typeof id === "string" &&
  /^[a-fA-F0-9]{24}$/.test(id) &&
  ObjectId.isValid(id) &&
  new ObjectId(id).toString() === id.toLowerCase();

const toSafeUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  isBlocked: user.isBlocked === true,
  ...(user.doctorRequest !== undefined ? { doctorRequest: user.doctorRequest } : {}),
  ...(user.phone !== undefined ? { phone: user.phone } : {}),
  ...(user.address !== undefined ? { address: user.address } : {}),
  ...(user.profileImage !== undefined ? { profileImage: user.profileImage } : {}),
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const getPagination = (query = {}) => {
  const page = Number.parseInt(query.page, 10);
  const limit = Number.parseInt(query.limit, 10);

  return {
    page: Number.isFinite(page) && page > 0 ? page : 1,
    limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 50) : 10,
  };
};

export { isValidObjectId, toSafeUser, getPagination };
