const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const Course = require("../models/Course");

exports.createSection = async (req, res) => {
  try {
    const { sectionName, courseId } = req.body;
    if (!sectionName || !courseId) {
      return res.status(401).json({
        success: false,
        message: "Missing Details",
      });
    }
    const newSection = await Section.create({
      sectionName,
    });
    const updatedCourseDetails = await Course.findOneAndUpdate(
      { _id: courseId, instructor: req.user.id },
      {
        $push: {
          courseContent: newSection._id,
        },
      },
      { returnDocument: "after" }
    )
      .populate({
        path: "courseContent",
        populate: { path: "subSection" },
      })
      .exec();
    if (!updatedCourseDetails) {
      await Section.findByIdAndDelete(newSection._id);
      return res.status(404).json({ success: false, message: "Course not found" });
    }

    return res.status(200).json({
      success: true,
      message: "Section Created Successfully",
      updatedCourseDetails,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

exports.updateSection = async (req, res) => {
  try {
    const { sectionName, sectionId, courseId } = req.body;
    const section = await Section.findByIdAndUpdate(
      sectionId,
      { sectionName },
      { returnDocument: "after" }
    );
    if (!section) {
      return res.status(404).json({ success: false, message: "Section not found" });
    }

    const course = await Course.findById(courseId)
      .populate({
        path: "courseContent",
        populate: {
          path: "subSection",
        },
      })
      .exec();

    res.status(200).json({
      success: true,
      message: section,
      data: course,
    });
  } catch (error) {
    console.error("Error updating section:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};


exports.deleteSection = async (req, res) => {
  try {
    const { sectionId, courseId } = req.body;
    const section = await Section.findById(sectionId);
    if (!section) {
      return res.status(404).json({
        success: false,
        message: "Section not Found",
      });
    }

    const courseWithSection = await Course.findOneAndUpdate(
      { _id: courseId, instructor: req.user.id, courseContent: sectionId },
      { $pull: { courseContent: sectionId } }
    );
    if (!courseWithSection) {
      return res.status(404).json({ success: false, message: "Section not found" });
    }

    //delete sub section
    await SubSection.deleteMany({ _id: { $in: section.subSection } });

    await Section.findByIdAndDelete(sectionId);

    //find the updated course and return
    const course = await Course.findById(courseId)
      .populate({
        path: "courseContent",
        populate: {
          path: "subSection",
        },
      })
      .exec();

    res.status(200).json({
      success: true,
      message: "Section deleted",
      data: course,
    });
  } catch (error) {
    console.error("Error deleting section:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};   
