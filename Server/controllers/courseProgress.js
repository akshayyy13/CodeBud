const mongoose = require("mongoose");
const Course = require("../models/Course");
const CourseProgress = require("../models/CourseProgress");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");

exports.updateCourseProgress = async (req, res) => {
  try {
    const { courseId, subSectionId } = req.body || {};
    const userId = req.user.id;
    if (
      typeof courseId !== "string" ||
      !mongoose.isObjectIdOrHexString(courseId) ||
      typeof subSectionId !== "string" ||
      !mongoose.isObjectIdOrHexString(subSectionId)
    ) {
      return res.status(400).json({ success: false, error: "Invalid course or subsection ID" });
    }

    const course = await Course.findOne({ _id: courseId, studentsEnrolled: userId })
      .select("courseContent")
      .lean();
    if (!course) {
      return res.status(404).json({ success: false, error: "Student is not enrolled in the course" });
    }

    const section = await Section.exists({
      _id: { $in: course.courseContent },
      subSection: subSectionId,
    });
    if (!section || !(await SubSection.exists({ _id: subSectionId }))) {
      return res.status(404).json({ success: false, error: "Subsection not found in this course" });
    }

    const progressFilter = { courseID: courseId, userId };
    const progress = await CourseProgress.findOne(progressFilter).select("_id").lean();
    if (!progress) {
      return res.status(404).json({ success: false, message: "Course Progress does not exist" });
    }

    const update = await CourseProgress.updateOne(
      { _id: progress._id, completedVideos: { $ne: subSectionId } },
      { $addToSet: { completedVideos: subSectionId } }
    );
    if (!update.modifiedCount) {
      return res.status(400).json({ success: false, error: "Subsection already completed" });
    }

    return res.status(200).json({ success: true, message: "Course Progress Updated Successfully" });
  } catch (error) {
    console.error("Could not update course progress:", error.message);
    return res.status(500).json({ success: false, error: "Could not update course progress" });
  }
};
