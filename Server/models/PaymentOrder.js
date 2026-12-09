const mongoose = require("mongoose");

const paymentOrderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true },
    paymentId: { type: String, unique: true, sparse: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, required: true },
    courseIds: [{ type: mongoose.Schema.Types.ObjectId, required: true }],
    amount: { type: Number, required: true },
    currency: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "completed"],
      default: "pending",
      required: true,
    },
  },
  { timestamps: true, autoIndex: true }
);

module.exports = mongoose.model("PaymentOrder", paymentOrderSchema);
