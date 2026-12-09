const mongoose = require("mongoose");
const mailSender = require("../utils/mailSender");
const emailTemplate = require("../mail/templates/emailVerificationTemplate");
const OTPSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
  },
  otp: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 60 * 5, // The document will be automatically deleted after 5 minutes of its creation time
  },
});

OTPSchema.index({ email: 1, createdAt: -1 });
OTPSchema.pre("save", async function () {
  if (this.isNew) {
    await mailSender(this.email, "Verification Email", emailTemplate(this.otp));
  }
});

module.exports = mongoose.model("OTP", OTPSchema);
