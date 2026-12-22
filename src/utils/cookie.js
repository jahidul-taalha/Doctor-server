const COOKIE_NAME = "medibridge_token";
const JWT_EXPIRES_IN = /^\d+[smhd]$/.test(process.env.JWT_EXPIRES_IN || "")
  ? process.env.JWT_EXPIRES_IN
  : "7d";

const getExpirationMs = (expiresIn) => {
  const match = /^(\d+)([smhd])$/.exec(expiresIn);
  const units = { s: 1000, m: 60 * 1000, h: 3600 * 1000, d: 86400 * 1000 };

  if (!match) {
    return 7 * units.d;
  }

  return Number(match[1]) * units[match[2]];
};

const getBaseCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true" || isProduction,
    sameSite: process.env.COOKIE_SAME_SITE || (isProduction ? "none" : "lax"),
    path: "/",
  };
};

const getCookieOptions = () => ({
  ...getBaseCookieOptions(),
  maxAge: getExpirationMs(JWT_EXPIRES_IN),
});

const getClearCookieOptions = () => getBaseCookieOptions();

export { COOKIE_NAME, JWT_EXPIRES_IN, getCookieOptions, getClearCookieOptions };
