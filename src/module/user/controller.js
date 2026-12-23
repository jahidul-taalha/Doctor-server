import {
  getAllUsers,
  findUserByIdSafe,
  updateUserById,
} from "./model.js";
import { upsertDoctorProfileForApprovedUser, setDoctorActiveByUserId } from "../doctor/model.js";
import { isValidObjectId, toSafeUser, getPagination } from "../../utils/validation.js";

const ALLOWED_ROLES = new Set(["patient", "doctor", "admin"]);
const FORBIDDEN_PROFILE_FIELDS = ["role", "isBlocked", "email", "password"];

const validateProfileUpdate = (body = {}) => {
  if (FORBIDDEN_PROFILE_FIELDS.some((field) => Object.hasOwn(body, field))) {
    return { error: "Role, block status, email and password cannot be updated here" };
  }

  const data = {};

  if (Object.hasOwn(body, "name")) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
      return { error: "Name must be between 2 and 100 characters" };
    }
    data.name = body.name.trim();
  }

  if (Object.hasOwn(body, "phone")) {
    if (typeof body.phone !== "string" || body.phone.trim().length > 30) {
      return { error: "Phone must be a string of at most 30 characters" };
    }
    data.phone = body.phone.trim();
  }

  if (Object.hasOwn(body, "address")) {
    if (typeof body.address !== "string" || body.address.trim().length > 300) {
      return { error: "Address must be a string of at most 300 characters" };
    }
    data.address = body.address.trim();
  }

  if (Object.hasOwn(body, "profileImage")) {
    if (typeof body.profileImage !== "string" || body.profileImage.trim().length > 500) {
      return { error: "Profile image must be a string of at most 500 characters" };
    }
    data.profileImage = body.profileImage.trim();
  }

  if (Object.keys(data).length === 0) {
    return { error: "No valid profile fields provided" };
  }

  return { data };
};

const getAllUsersController = async (req, res) => {
  try {
    const { page, limit } = getPagination(req.query);
    const { users, total } = await getAllUsers({ skip: (page - 1) * limit, limit });

    return res.status(200).json({
      success: true,
      users: users.map(toSafeUser),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get all users failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getUserDetails = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
      });
    }

    if (req.user.id !== id && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "You can only view your own profile",
      });
    }

    const user = await findUserByIdSafe(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      user: toSafeUser(user),
    });
  } catch (error) {
    console.error("Get user details failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const updateOwnProfile = async (req, res) => {
  try {
    const { data, error } = validateProfileUpdate(req.body);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error,
      });
    }

    const user = await updateUserById(req.user.id, data);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: toSafeUser(user),
    });
  } catch (error) {
    console.error("Update profile failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body ?? {};

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
      });
    }

    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot change your own role",
      });
    }

    if (!ALLOWED_ROLES.has(role)) {
      return res.status(400).json({
        success: false,
        message: "Role must be one of patient, doctor or admin",
      });
    }

    const existingUser = await findUserByIdSafe(id);

    if (!existingUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const updates = { role };
    if (role === "doctor") {
      updates.doctorRequest = "approved";
    } else if (existingUser.doctorRequest === "pending") {
      // keep pending state unless explicitly approved by making doctor; no-op otherwise
    }

    const user = await updateUserById(id, updates);

    if (role === "doctor") {
      await upsertDoctorProfileForApprovedUser({ userId: id, name: user?.name || existingUser.name });
    }

    return res.status(200).json({
      success: true,
      message: "User role updated successfully",
      user: toSafeUser(user),
    });
  } catch (error) {
    console.error("Update user role failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const setBlockStatus = (isBlocked) => async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID",
      });
    }

    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot block or unblock your own account",
      });
    }

    const existingUser = await findUserByIdSafe(id);

    if (!existingUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const user = await updateUserById(id, { isBlocked });

    if (existingUser.role === "doctor") {
      await setDoctorActiveByUserId(id, !isBlocked);
    }

    return res.status(200).json({
      success: true,
      message: isBlocked ? "User blocked successfully" : "User unblocked successfully",
      user: toSafeUser(user),
    });
  } catch (error) {
    console.error("Update block status failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const blockUser = setBlockStatus(true);
const unblockUser = setBlockStatus(false);

export {
  getAllUsersController,
  getUserDetails,
  updateOwnProfile,
  updateUserRole,
  blockUser,
  unblockUser,
};
