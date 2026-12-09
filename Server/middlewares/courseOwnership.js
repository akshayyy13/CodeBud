const mongoose = require("mongoose");
const Course = require("../models/Course");
const Section = require("../models/Section");

function requireOwnership(findResource) {
  return async (req, res, next) => {
    try {
      const course = await findResource(req.body || {});
      if (!course) {
        return res.status(404).json({ success: false, message: "Course content not found" });
      }
      if (!course.instructor?.equals(req.user.id)) {
        return res.status(403).json({ success: false, message: "You do not own this course" });
      }

      req.ownedCourse = course;
      return next();
    } catch (error) {
      if (error instanceof InvalidContentId) {
        return res.status(400).json({ success: false, message: error.message });
      }
      console.error("Could not verify course ownership:", error.message);
      return res.status(500).json({ success: false, message: "Could not verify course ownership" });
    }
  };
}

class InvalidContentId extends Error {}

function contentId(body, field) {
  const id = body[field];
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) {
    throw new InvalidContentId(`Invalid ${field}`);
  }
  return id;
}

exports.requireCourseOwner = requireOwnership((body) =>
  Course.findById(contentId(body, "courseId"))
);

exports.requireCourseSectionOwner = requireOwnership((body) =>
  Course.findOne({
    _id: contentId(body, "courseId"),
    courseContent: contentId(body, "sectionId"),
  }).select("instructor")
);

function requireSectionOwner(requireSubSection) {
  return requireOwnership(async (body) => {
    const sectionId = contentId(body, "sectionId");
    const sectionFilter = { _id: sectionId };
    if (requireSubSection) {
      sectionFilter.subSection = contentId(body, "subSectionId");
    }
    if (!(await Section.exists(sectionFilter))) {
      return null;
    }
    return Course.findOne({ courseContent: sectionId }).select("instructor");
  });
}

exports.requireSectionOwner = requireSectionOwner(false);
exports.requireSubSectionOwner = requireSectionOwner(true);
