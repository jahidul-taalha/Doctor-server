import {
  createDoctor,
  findDoctorById,
  findDoctorByUserId,
  listDoctors,
  updateDoctorById,
  deleteDoctorById,
} from "./model.js";
import { isValidObjectId, getPagination } from "../../utils/validation.js";

const FORBIDDEN_FIELDS = ["userId", "role", "isBlocked", "password", "approvalStatus", "isActive", "isDemo", "doctorRequest"];
const SORT_FIELDS = new Set(["consultationFee", "experience", "name", "createdAt"]);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toSafeDoctor = (doctor) => ({
  id: doctor._id.toString(),
  userId: doctor.userId.toString(),
  name: doctor.name,
  specialization: doctor.specialization,
  qualifications: doctor.qualifications,
  experience: doctor.experience,
  consultationFee: doctor.consultationFee,
  availability: doctor.availability,
  bio: doctor.bio,
  profileImage: doctor.profileImage,
  ...(doctor.isDemo ? { isDemo: true } : {}),
  createdAt: doctor.createdAt,
  updatedAt: doctor.updatedAt,
});

const validateString = (value, label, max, min = 0) => {
  if (typeof value !== "string") {
    return { error: `${label} must be a string` };
  }

  const trimmed = value.trim();

  if (trimmed.length < min || trimmed.length > max) {
    return { error: `${label} must be between ${min} and ${max} characters` };
  }

  return { value: trimmed };
};

const validateQualifications = (value) => {
  const items = typeof value === "string" ? [value] : value;

  if (!Array.isArray(items) || items.length > 10) {
    return { error: "Qualifications must be a string or an array of at most 10 strings" };
  }

  const cleaned = [];

  for (const item of items) {
    const result = validateString(item, "Each qualification", 200, 1);

    if (result.error) {
      return result;
    }

    cleaned.push(result.value);
  }

  return { value: cleaned };
};

const validateAvailability = (value) => {
  if (Array.isArray(value)) {
    if (value.length > 14) {
      return { error: "Availability array cannot have more than 14 entries" };
    }

    const cleaned = [];

    for (const slot of value) {
      const result = validateString(slot, "Each availability slot", 100, 1);

      if (result.error) {
        return result;
      }

      cleaned.push(result.value);
    }

    return { value: cleaned };
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value);

    if (entries.length > 7) {
      return { error: "Availability object cannot have more than 7 days" };
    }

    const cleaned = {};

    for (const [day, slots] of entries) {
      if (!Array.isArray(slots) || slots.length > 10) {
        return { error: `Availability for ${day} must be an array of at most 10 slots` };
      }

      const dayResult = validateString(day, "Availability day", 20, 1);

      if (dayResult.error) {
        return dayResult;
      }

      cleaned[dayResult.value] = [];

      for (const slot of slots) {
        const slotResult = validateString(slot, "Each availability slot", 100, 1);

        if (slotResult.error) {
          return slotResult;
        }

        cleaned[dayResult.value].push(slotResult.value);
      }
    }

    return { value: cleaned };
  }

  return { error: "Availability must be an array of slots or a day-to-slots object" };
};

const validateDoctorFields = (body = {}, isCreate = false) => {
  if (FORBIDDEN_FIELDS.some((field) => Object.hasOwn(body, field))) {
    return { error: "userId, role, block status and password are not allowed here" };
  }

  const data = {};

  if (Object.hasOwn(body, "name") || isCreate) {
    const result = validateString(body.name ?? "", "Name", 100, 2);

    if (result.error) {
      return result;
    }

    data.name = result.value;
  }

  if (Object.hasOwn(body, "specialization") || isCreate) {
    const result = validateString(body.specialization, "Specialization", 100, 2);

    if (result.error) {
      return result;
    }

    data.specialization = result.value;
  }

  if (Object.hasOwn(body, "consultationFee") || isCreate) {
    if (
      typeof body.consultationFee !== "number" ||
      !Number.isFinite(body.consultationFee) ||
      body.consultationFee < 0 ||
      body.consultationFee > 1000000
    ) {
      return { error: "Consultation fee must be a number between 0 and 1000000" };
    }

    data.consultationFee = body.consultationFee;
  }

  if (Object.hasOwn(body, "experience")) {
    if (
      typeof body.experience !== "number" ||
      !Number.isFinite(body.experience) ||
      body.experience < 0 ||
      body.experience > 70
    ) {
      return { error: "Experience must be a number between 0 and 70" };
    }

    data.experience = body.experience;
  }

  if (Object.hasOwn(body, "qualifications")) {
    const result = validateQualifications(body.qualifications);

    if (result.error) {
      return result;
    }

    data.qualifications = result.value;
  }

  if (Object.hasOwn(body, "availability")) {
    const result = validateAvailability(body.availability);

    if (result.error) {
      return result;
    }

    data.availability = result.value;
  }

  if (Object.hasOwn(body, "bio")) {
    const result = validateString(body.bio, "Bio", 2000);

    if (result.error) {
      return result;
    }

    data.bio = result.value;
  }

  if (Object.hasOwn(body, "profileImage")) {
    const result = validateString(body.profileImage, "Profile image", 500);

    if (result.error) {
      return result;
    }

    data.profileImage = result.value;
  }

  if (isCreate) {
    data.qualifications ??= [];
    data.experience ??= 0;
    data.availability ??= [];
    data.bio ??= "";
    data.profileImage ??= "";
  } else if (Object.keys(data).length === 0) {
    return { error: "No valid doctor fields provided" };
  }

  return { data };
};

const createDoctorProfile = async (req, res) => {
  try {
    const existing = await findDoctorByUserId(req.user.id);

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "Doctor profile already exists for this account",
      });
    }

    const { data, error } = validateDoctorFields(
      { name: req.user.name, ...(req.body ?? {}) },
      true
    );

    if (error) {
      return res.status(400).json({
        success: false,
        message: error,
      });
    }

    const doctor = await createDoctor({ ...data, userId: req.user.id });

    return res.status(201).json({
      success: true,
      message: "Doctor profile created successfully",
      doctor: toSafeDoctor(doctor),
    });
  } catch (error) {
    if (error.code === 11000 || error.codeName === "DuplicateKey") {
      return res.status(409).json({
        success: false,
        message: "Doctor profile already exists for this account",
      });
    }

    console.error("Create doctor profile failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const isPubliclyVisibleDoctor = (doctor) => {
  const approvalOk = doctor.approvalStatus === "approved" || doctor.approvalStatus === undefined;
  const activeOk = doctor.isActive === true || doctor.isActive === undefined;
  return approvalOk && activeOk;
};

const getDoctors = async (req, res) => {
  try {
    const { search, specialization, sortBy, order } = req.query;
    const andFilters = [
      { $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }] },
      { $or: [{ isActive: true }, { isActive: { $exists: false } }] },
    ];
    const filter = { $and: andFilters };

    if (typeof search === "string" && search.trim()) {
      const q = escapeRegex(search.trim());
      andFilters.push({
        $or: [
          { name: { $regex: q, $options: "i" } },
          { specialization: { $regex: q, $options: "i" } },
        ],
      });
    }

    if (typeof specialization === "string" && specialization.trim()) {
      andFilters.push({
        specialization: {
          $regex: `^${escapeRegex(specialization.trim())}$`,
          $options: "i",
        },
      });
    }

    const sortField = SORT_FIELDS.has(sortBy) ? sortBy : "createdAt";
    const direction = order === "asc" ? 1 : -1;
    const sort = { [sortField]: direction };
    const { page, limit } = getPagination(req.query);
    const { doctors, total } = await listDoctors({
      filter,
      sort,
      skip: (page - 1) * limit,
      limit,
    });

    return res.status(200).json({
      success: true,
      doctors: doctors.map(toSafeDoctor),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Get doctors failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getMyDoctorProfile = async (req, res) => {
  try {
    const doctor = await findDoctorByUserId(req.user.id);

    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor profile not found",
      });
    }

    return res.status(200).json({
      success: true,
      doctor: toSafeDoctor(doctor),
    });
  } catch (error) {
    console.error("Get my doctor profile failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const getDoctorDetails = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid doctor ID",
      });
    }

    const doctor = await findDoctorById(id);

    if (!doctor || !isPubliclyVisibleDoctor(doctor)) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found",
      });
    }

    return res.status(200).json({
      success: true,
      doctor: toSafeDoctor(doctor),
    });
  } catch (error) {
    console.error("Get doctor details failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const updateDoctorProfile = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid doctor ID",
      });
    }

    const existing = await findDoctorById(id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found",
      });
    }

    if (existing.userId.toString() !== req.user.id && req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "You can only update your own doctor profile",
      });
    }

    const { data, error } = validateDoctorFields(req.body ?? {}, false);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error,
      });
    }

    const doctor = await updateDoctorById(id, data);

    return res.status(200).json({
      success: true,
      message: "Doctor profile updated successfully",
      doctor: toSafeDoctor(doctor),
    });
  } catch (error) {
    console.error("Update doctor profile failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

const deleteDoctorProfile = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid doctor ID",
      });
    }

    const deletedCount = await deleteDoctorById(id);

    if (deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Doctor not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Doctor profile deleted successfully",
    });
  } catch (error) {
    console.error("Delete doctor profile failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export {
  createDoctorProfile,
  getDoctors,
  getMyDoctorProfile,
  getDoctorDetails,
  updateDoctorProfile,
  deleteDoctorProfile,
};
