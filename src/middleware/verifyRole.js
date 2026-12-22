const ALLOWED_ROLES = new Set(["patient", "doctor", "admin"]);

const verifyRole = (...roles) => {
  const allowedRoles = roles.flat().filter((role) => ALLOWED_ROLES.has(role));

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to access this resource",
      });
    }

    return next();
  };
};

export { verifyRole };
