import jwt from "jsonwebtoken";
import { ensureUserEmailIndex, findUserByEmail } from "./model.js";
import {
  ensureGoogleIdIndex,
  findUserByGoogleId,
  linkGoogleId,
  createGooglePatient,
} from "./googleModel.js";
import { verifyGoogleIdToken } from "../../utils/googleToken.js";
import {
  COOKIE_NAME,
  JWT_EXPIRES_IN,
  getCookieOptions,
} from "../../utils/cookie.js";

const ALLOWED_ROLES = new Set(["patient", "doctor", "admin"]);
const IDENTITY_CONFLICT = "Google identity conflict";

const deriveName = (googleName, email) => {
  const trimmed = typeof googleName === "string" ? googleName.trim() : "";

  if (trimmed.length >= 2) {
    return trimmed.slice(0, 100);
  }

  const localPart = email
    .split("@")[0]
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .trim();

  return (localPart.length >= 2 ? localPart : "Patient").slice(0, 100);
};

const issueGoogleSession = (res, user) => {
  const token = jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
      email: user.email,
    },
    process.env.JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );

  res.cookie(COOKIE_NAME, token, getCookieOptions());

  return res.status(200).json({
    success: true,
    message: "Google login successful",
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
};

const resolveGoogleUser = async ({ googleId, email, name }) => {
  const [userByGoogleId, userByEmail] = await Promise.all([
    findUserByGoogleId(googleId),
    findUserByEmail(email),
  ]);

  if (
    userByGoogleId &&
    userByEmail &&
    userByGoogleId._id.toString() !== userByEmail._id.toString()
  ) {
    throw new Error(IDENTITY_CONFLICT);
  }

  if (userByGoogleId) {
    return userByGoogleId;
  }

  if (userByEmail) {
    if (userByEmail.googleId && userByEmail.googleId !== googleId) {
      throw new Error(IDENTITY_CONFLICT);
    }

    if (!userByEmail.googleId) {
      const linked = await linkGoogleId(userByEmail._id.toString(), googleId);

      if (!linked) {
        throw new Error(IDENTITY_CONFLICT);
      }

      return linked;
    }

    return userByEmail;
  }

  try {
    return await createGooglePatient({
      name: deriveName(name, email),
      email,
      googleId,
    });
  } catch (error) {
    // A concurrent email/password registration may have created the same email.
    if (error.code === 11000 || error.codeName === "DuplicateKey") {
      const existing = await findUserByEmail(email);

      if (existing) {
        if (existing.googleId && existing.googleId !== googleId) {
          throw new Error(IDENTITY_CONFLICT);
        }

        return existing.googleId
          ? existing
          : (await linkGoogleId(existing._id.toString(), googleId)) || existing;
      }
    }

    throw error;
  }
};

const googleLogin = async (req, res) => {
  try {
    const { credential } = req.body ?? {};

    if (typeof credential !== "string" || !credential.trim()) {
      return res.status(400).json({
        success: false,
        message: "Google credential is required",
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      console.error("Google login failed: GOOGLE_CLIENT_ID is not configured");

      return res.status(500).json({
        success: false,
        message: "Google authentication is not configured",
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error("Google login failed: JWT_SECRET is not configured");

      return res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }

    let identity;

    try {
      identity = await verifyGoogleIdToken(credential.trim());
    } catch {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired Google credential",
      });
    }

    await Promise.all([ensureUserEmailIndex(), ensureGoogleIdIndex()]);

    const user = await resolveGoogleUser(identity);

    if (!user || !ALLOWED_ROLES.has(user.role)) {
      return res.status(401).json({
        success: false,
        message: "Invalid Google credential",
      });
    }

    if (user.isBlocked === true) {
      return res.status(403).json({
        success: false,
        message: "Your account has been blocked. Please contact support.",
      });
    }

    return issueGoogleSession(res, user);
  } catch (error) {
    if (error.message === IDENTITY_CONFLICT) {
      return res.status(401).json({
        success: false,
        message: "This Google account cannot be linked to an existing user",
      });
    }

    console.error("Google login failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export { googleLogin };
