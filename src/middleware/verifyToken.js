import jwt from "jsonwebtoken";
import { COOKIE_NAME } from "../utils/cookie.js";
import { findUserById } from "../module/auth/model.js";

const ALLOWED_ROLES = new Set(["patient", "doctor", "admin"]);

const parseCookies = (header = "") => {
  const cookies = {};

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");

    if (separator < 1) {
      continue;
    }

    const key = part.slice(0, separator).trim();
    const rawValue = part.slice(separator + 1).trim();

    if (!key || Object.prototype.hasOwnProperty.call(cookies, key)) {
      continue;
    }

    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }

  return cookies;
};

const verifyToken = async (req, res, next) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[COOKIE_NAME];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error("verifyToken failed: JWT_SECRET is not configured");

      return res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }

    let payload;

    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
      if (error.name === "TokenExpiredError") {
        return res.status(401).json({
          success: false,
          message: "Session expired. Please login again.",
        });
      }

      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    if (
      typeof payload?.userId !== "string" ||
      !ALLOWED_ROLES.has(payload.role) ||
      typeof payload.email !== "string"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    const user = await findUserById(payload.userId);

    if (!user || !ALLOWED_ROLES.has(user.role)) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    if (user.isBlocked === true) {
      return res.status(403).json({
        success: false,
        message: "Your account has been blocked. Please contact support.",
      });
    }

    req.user = {
      id: user._id.toString(),
      userId: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    return next();
  } catch (error) {
    console.error("verifyToken failed:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export { parseCookies, verifyToken };
