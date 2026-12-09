const bcrypt = require("bcryptjs");
const User = require("../models/User");
const OTP = require("../models/OTP");
const jwt = require("jsonwebtoken");
const { randomInt } = require("node:crypto");
const mongoose = require("mongoose");
const mailSender = require("../utils/mailSender");
const { passwordUpdated } = require("../mail/templates/passwordUpdate");
const Profile = require("../models/Profile");
require("dotenv").config();

const otpLifetimeMs = 5 * 60 * 1000;

function validEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

exports.signup = async (req, res) => {
  try {
    const { firstName, lastName, email, password, confirmPassword, accountType, otp } = req.body || {};
    if (
      typeof firstName !== "string" || !firstName.trim() ||
      typeof lastName !== "string" || !lastName.trim() ||
      !validEmail(email) ||
      typeof password !== "string" || !password.length || Buffer.byteLength(password) > 72 ||
      password !== confirmPassword ||
      !["Student", "Instructor"].includes(accountType) ||
      typeof otp !== "string" || !/^\d{6}$/.test(otp)
    ) {
      return res.status(400).json({ success: false, message: "Check your signup details and verification code" });
    }

    const address = email.trim();
    await User.init();
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await mongoose.connection.transaction(async (session) => {
      if (await User.exists({ email: address }).session(session)) {
        return { status: 409, message: "User already exists. Please sign in to continue." };
      }

      const latestOtp = await OTP.findOne({ email: address })
        .sort({ createdAt: -1, _id: -1 })
        .session(session);
      if (!latestOtp || latestOtp.otp !== otp || Date.now() - latestOtp.createdAt >= otpLifetimeMs) {
        return { status: 400, message: "The OTP is invalid or expired" };
      }
      await OTP.deleteMany({ email: address }).session(session);

      const [profile] = await Profile.create([{
        gender: null, dateOfBirth: null, about: null, contactNumber: null,
      }], { session });
      const [user] = await User.create([{
        firstName,
        lastName,
        email: address,
        password: hashedPassword,
        accountType,
        approved: accountType !== "Instructor",
        additionalDetails: profile._id,
        image: `https://api.dicebear.com/5.x/initials/svg?seed=${encodeURIComponent(firstName + " " + lastName)}`,
      }], { session });
      return {
        status: 200,
        message: "User registered successfully",
        user: {
          _id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          accountType: user.accountType,
          approved: user.approved,
        },
      };
    });

    return res.status(result.status).json({
      success: result.status === 200,
      message: result.message,
      user: result.user,
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) {
      return res.status(409).json({ success: false, message: "User already exists. Please sign in to continue." });
    }
    console.error("Could not register user:", error.message);
    return res.status(500).json({ success: false, message: "User cannot be registered. Please try again." });
  }
};

// Login controller for authenticating users
exports.login = async (req, res) => {
  try {
    // Get email and password from request body
    const { email, password } = req.body || {};

    // Check if email or password is missing
    if (!validEmail(email) || typeof password !== "string" || !password.length) {
      // Return 400 Bad Request status code with error message
      return res.status(400).json({
        success: false,
        message: `Please Fill up All the Required Fields`,
      });
    }

    // Find user with provided email
    const user = await User.findOne({ email: email.trim() }).select("+password").populate("additionalDetails");

    // If user not found with provided email
    if (!user || user.active === false) {
      // Return 401 Unauthorized status code with error message
      return res.status(401).json({
        success: false,
        message: `User is not Registered with Us Please SignUp to Continue`,
      });
    }

    // Generate JWT token and Compare Password
    if (await bcrypt.compare(password, user.password)) {
      const token = jwt.sign(
        { email: user.email, id: user._id, accountType: user.accountType },
        process.env.JWT_SECRET,
        {
          expiresIn: "24h",
        }
      );

      user.token = undefined;
      user.resetPasswordExpires = undefined;
      user.password = undefined;
      // Set cookie for token and return success response
      const options = {
        expires: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
      };
      res.cookie("token", token, options).status(200).json({
        success: true,
        token,
        user,
        message: `User Login Success`,
      });
    } else {
      return res.status(401).json({
        success: false,
        message: `Password is incorrect`,
      });
    }
  } catch (error) {
    console.error("Could not sign in:", error.message);
    return res.status(500).json({
      success: false,
      message: `Login Failure Please Try Again`,
    });
  }
};
exports.sendotp = async (req, res) => {
  try {
    const email = req.body?.email;
    if (!validEmail(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address" });
    }
    const address = email.trim();
    if (await User.exists({ email: address })) {
      return res.status(409).json({ success: false, message: "User is already registered" });
    }

    const otp = String(randomInt(1_000_000)).padStart(6, "0");
    await OTP.create({ email: address, otp });
    return res.json({ success: true, message: "OTP sent successfully" });
  } catch (error) {
    console.error("Could not send signup OTP:", error.message);
    return res.status(503).json({ success: false, message: "Could not send OTP. Try again later." });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { oldPassword, newPassword, confirmNewPassword } = req.body || {};
    if (
      typeof oldPassword !== "string" ||
      typeof newPassword !== "string" || !newPassword.length ||
      Buffer.byteLength(newPassword) > 72 ||
      (confirmNewPassword !== undefined && newPassword !== confirmNewPassword)
    ) {
      return res.status(400).json({ success: false, message: "Enter a valid current and new password" });
    }

    const user = await User.findById(req.user.id).select("+password");
    if (!user || !(await bcrypt.compare(oldPassword, user.password))) {
      return res.status(401).json({ success: false, message: "The password is incorrect" });
    }

    const password = await bcrypt.hash(newPassword, 10);
    const updated = await User.updateOne(
      { _id: user.id, password: user.password },
      { $set: { password }, $unset: { token: 1, resetPasswordExpires: 1, resetPasswordTokenHash: 1 } }
    );
    if (!updated.matchedCount) {
      return res.status(409).json({ success: false, message: "Password changed. Please try again." });
    }

    try {
      await mailSender(user.email, "Password updated", passwordUpdated(user.email, user.firstName));
    } catch (error) {
      console.error("Could not notify user of password change:", error.message);
    }

    return res.json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    console.error("Could not update password:", error.message);
    return res.status(500).json({ success: false, message: "Could not update password" });
  }
};
