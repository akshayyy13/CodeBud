const mongoose = require("mongoose");
const Category = require("../models/Category");
const Course = require("../models/Course");
const { cardFields, cardPopulation, withEnrollmentCount } = require("../utils/publicCourse");

exports.createCategory = async (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name) {
      return res
        .status(400)
        .json({ success: false, message: "All fields are required" });
    }
    const CategorysDetails = await Category.create({
      name: name,
      description: description,
    });
    return res.status(200).json({
      success: true,
      message: "Categorys Created Successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: true,
      message: error.message,
    });
  }
};

exports.showAllCategories = async (req, res) => {
  try {
    const [categories, publishedCourses] = await Promise.all([
      Category.find({}).lean(),
      Course.find({ status: "Published" }, "category").lean(),
    ]);
    return res.json({
      success: true,
      data: categories.map((category) => ({
        ...category,
        courses: findCategoryCourses(category, publishedCourses).map((course) => course._id),
      })),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Preserve old category references for courses saved before the category field was set.
function findCategoryCourses(category, publishedCourses) {
  const legacyIds = new Set((category.courses ?? []).map(String));
  return publishedCourses.filter(
    (course) => course.category
      ? String(course.category) === String(category._id)
      : legacyIds.has(String(course._id))
  );
}

exports.categoryPageDetails = async (req, res) => {
  try {
    const { categoryId } = req.body || {};
    if (!mongoose.isObjectIdOrHexString(categoryId)) {
      return res.status(400).json({ success: false, message: "Invalid category ID" });
    }

    const selected = await Category.findById(categoryId).lean();
    if (!selected) {
      return res.status(404).json({ success: false, message: "Category not found" });
    }

    const [categories, courses] = await Promise.all([
      Category.find({ _id: { $ne: categoryId } }).sort({ name: 1, _id: 1 }).lean(),
      Course.find({ status: "Published" }, cardFields).populate(cardPopulation).lean(),
    ]);
    const publishedCourses = courses.map(withEnrollmentCount).sort(
      (a, b) => b.enrollmentCount - a.enrollmentCount ||
        new Date(b.createdAt || 0) - new Date(a.createdAt || 0) ||
        String(a._id).localeCompare(String(b._id))
    );

    const selectedCategory = { ...selected, courses: findCategoryCourses(selected, publishedCourses) };
    let differentCategory = null;
    for (const category of categories) {
      const recommendations = findCategoryCourses(category, publishedCourses);
      if (recommendations.length) {
        differentCategory = { ...category, courses: recommendations };
        break;
      }
    }

    return res.json({
      success: true,
      data: {
        selectedCategory,
        differentCategory,
        mostSellingCourses: publishedCourses.slice(0, 10),
      },
    });
  } catch (error) {
    console.error("Could not load category:", error.message);
    return res.status(500).json({ success: false, message: "Could not load category" });
  }
};
