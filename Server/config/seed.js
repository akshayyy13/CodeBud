const mongoose = require("mongoose");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const Category = require("../models/Category");

const seedCategories = async () => {
  try {
    const dbUrl =
      ["docker", "production"].includes(process.env.NODE_ENV)
        ? process.env.MONGODB_URL
        : process.env.MONGODB_URL_LOCAL;

    await mongoose.connect(dbUrl);

    // Avoid duplicate seeding
    const existing = await Category.find();
    if (existing.length > 0) {
      console.log("⚠️ Categories already exist");
      process.exit();
    }

    await Category.insertMany([
      {
        name: "FullStack Development",
        description: "Programming and development courses",
      },
      {
        name: "AI/ML",
        description: "Database and AI courses",
      },
      {
        name: "Design",
        description: "UI/UX and graphic design",
      },
      {
        name: "DSA",
        description: "Data Structure and Algorithms",
      },
    ]);

    console.log("✅ Categories seeded successfully");
    process.exit();
  } catch (err) {
    console.error("❌ Seeding failed:", err);
    process.exit(1);
  }
};

seedCategories();
