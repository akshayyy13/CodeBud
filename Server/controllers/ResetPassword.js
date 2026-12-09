const bcrypt = require("bcryptjs");
const crypto = require("node:crypto");
const User = require("../models/User");
const mailSender = require("../utils/mailSender");
const { getClientUrl } = require("../config/clientUrl");

const resetLifetimeMs = 15 * 60 * 1000;
const resetRequested = {
  success: true,
  message: "If an account exists for that address, a reset link will be sent.",
};

function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

exports.resetPasswordToken = async (req, res) => {
  try {
    const email = req.body?.email;
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ success: false, message: "Enter an email address" });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const url = new URL(`/update-password/${token}`, getClientUrl());
    const resetPasswordTokenHash = tokenHash(token);
    const user = await User.findOneAndUpdate(
      { email: email.trim() },
      {
        $set: { resetPasswordTokenHash, resetPasswordExpires: new Date(Date.now() + resetLifetimeMs) },
        $unset: { token: 1 },
      }
    ).select("email");

    if (user) {
      try {
        await mailSender(user.email, "Password Reset Link", `<a href="${url.href}">Reset your password</a>`);
      } catch (error) {
        await User.updateOne(
          { _id: user._id, resetPasswordTokenHash },
          { $unset: { resetPasswordTokenHash: 1, resetPasswordExpires: 1 } }
        );
        console.error("Could not deliver password reset email:", error.message);
      }
    }

    return res.json(resetRequested);
  } catch (error) {
    console.error("Could not request password reset:", error.message);
    return res.status(500).json({ success: false, message: "Could not request a password reset" });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { password, confirmPassword, token } = req.body || {};
    if (typeof password !== "string" || !password.length || Buffer.byteLength(password) > 72 ||
        password !== confirmPassword) {
      return res.status(400).json({ success: false, message: "Enter matching passwords of at most 72 bytes" });
    }
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({ success: false, message: "Reset link is invalid or expired" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.findOneAndUpdate(
      { resetPasswordTokenHash: tokenHash(token), resetPasswordExpires: { $gt: new Date() } },
      {
        $set: { password: hashedPassword },
        $unset: { token: 1, resetPasswordTokenHash: 1, resetPasswordExpires: 1 },
      }
    ).select("_id");
    if (!user) {
      return res.status(400).json({ success: false, message: "Reset link is invalid or expired" });
    }

    return res.json({ success: true, message: "Password reset successfully" });
  } catch (error) {
    console.error("Could not reset password:", error.message);
    return res.status(500).json({ success: false, message: "Could not reset password" });
  }
};
