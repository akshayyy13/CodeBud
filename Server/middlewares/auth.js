const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");

exports.auth = async (req, res, next) => {
  const authorization = req.get("Authorization");
  const token = authorization
    ? /^Bearer\s+(\S+)$/i.exec(authorization)?.[1]
    : req.cookies?.token || req.body?.token;

  if (typeof token !== "string" || !token) {
    return res.status(401).json({ success: false, message: "A valid authentication token is required" });
  }

  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ success: false, message: "Authentication token is invalid or expired" });
  }
  if (!mongoose.isObjectIdOrHexString(claims?.id)) {
    return res.status(401).json({ success: false, message: "Authentication token is invalid" });
  }

  try {
    const user = await User.findById(claims.id).select("email accountType active").lean();
    if (!user || user.active === false) {
      return res.status(401).json({ success: false, message: "Account is unavailable" });
    }
    req.user = { id: String(user._id), email: user.email, accountType: user.accountType };
    return next();
  } catch (error) {
    console.error("Could not verify account:", error.message);
    return res.status(500).json({ success: false, message: "Could not verify account" });
  }
};

function requireRole(accountType) {
  return (req, res, next) => {
    if (req.user?.accountType !== accountType) {
      return res.status(403).json({ success: false, message: `This route requires the ${accountType} role` });
    }
    return next();
  };
}

exports.isStudent = requireRole("Student");
exports.isInstructor = requireRole("Instructor");
exports.isAdmin = requireRole("Admin");
