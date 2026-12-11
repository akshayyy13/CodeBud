const mongoose = require("mongoose");
const { cardFields, cardPopulation, withEnrollmentCount } = require("../utils/publicCourse");
const Course = require("../models/Course");
const Category = require("../models/Category");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const User = require("../models/User");
const { uploadImageToCloudinary } = require("../utils/imageUploader");
const CourseProgress = require("../models/CourseProgress");
const { convertSecondsToDuration } = require("../utils/secToDuration");

// Function to create a new course
exports.createCourse = async (req, res) => {
  try {
    // Get user ID from request object
    const userId = req.user.id;

    // Get all required fields from request body
    let {
      courseName,
      courseDescription,
      whatYouWillLearn,
      price,
      tag: _tag,
      category,
      status,
      instructions: _instructions,
    } = req.body;
    // Get thumbnail image from request files
    const thumbnail = req.files.thumbnailImage;

    // Convert the tag and instructions from stringified Array to Array
    const tag = JSON.parse(_tag);
    const instructions = JSON.parse(_instructions);


    // Check if any of the required fields are missing
    if (
      !courseName ||
      !courseDescription ||
      !whatYouWillLearn ||
      !price ||
      !tag.length ||
      !thumbnail ||
      !category ||
      !instructions.length
    ) {
      return res.status(400).json({
        success: false,
        message: "All Fields are Mandatory",
      });
    }
    if (!status || status === undefined) {
      status = "Draft";
    }
    // Check if the user is an instructor
    const instructorDetails = await User.findById(userId, {
      accountType: "Instructor",
    });

    if (!instructorDetails) {
      return res.status(404).json({
        success: false,
        message: "Instructor Details Not Found",
      });
    }

    // Check if the tag given is valid
    const categoryDetails = await Category.findById(category);
    if (!categoryDetails) {
      return res.status(404).json({
        success: false,
        message: "Category Details Not Found",
      });
    }
    // Upload the Thumbnail to Cloudinary
    const thumbnailImage = await uploadImageToCloudinary(
      thumbnail,
      process.env.FOLDER_NAME
    );
    // Create a new course with the given details
    const newCourse = await Course.create({
      courseName,
      courseDescription,
      instructor: instructorDetails._id,
      whatYouWillLearn: whatYouWillLearn,
      price,
      tag,
      category: categoryDetails._id,
      thumbnail: thumbnailImage.secure_url,
      status: status,
      instructions,
    });

    // Add the new course to the User Schema of the Instructor
    await User.findByIdAndUpdate(
      {
        _id: instructorDetails._id,
      },
      {
        $push: {
          courses: newCourse._id,
        },
      },
      { returnDocument: "after" }
    );
    // Add the new course to the Categories
    const categoryDetails2 = await Category.findByIdAndUpdate(
      { _id: category },
      {
        $push: {
          courses: newCourse._id,
        },
      },
      { returnDocument: "after" }
    );
    // Return the new course and a success message
    res.status(200).json({
      success: true,
      data: newCourse,
      message: "Course Created Successfully",
    });
  } catch (error) {
    // Handle any errors that occur during the creation of the course
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Failed to create course",
      error: error.message,
    });
  }
};
// Edit Course Details
exports.editCourse = async (req, res) => {
  try {
    const course = req.ownedCourse;
    const editableFields = [
      "courseName",
      "courseDescription",
      "whatYouWillLearn",
      "price",
      "tag",
      "category",
      "instructions",
      "status",
    ];

    for (const field of editableFields) {
      const value = req.body[field];
      if (value === undefined) {
        continue;
      }
      if (field === "tag" || field === "instructions") {
        let values = value;
        if (typeof value === "string") {
          try {
            values = JSON.parse(value);
          } catch {
            values = null;
          }
        }
        if (!Array.isArray(values) || !values.every((item) => typeof item === "string")) {
          return res.status(400).json({ success: false, message: `Invalid ${field}` });
        }
        course[field] = values;
      } else {
        course[field] = value;
      }
    }

    const thumbnail = req.files?.thumbnailImage;
    if (thumbnail) {
      const uploadedThumbnail = await uploadImageToCloudinary(thumbnail, process.env.FOLDER_NAME);
      course.thumbnail = uploadedThumbnail.secure_url;
    }

    await course.save();

    const updatedCourse = await Course.findById(course._id)
      .populate(instructorDetails)
      .populate("category")
      .populate("ratingAndReviews")
      .populate({
        path: "courseContent",
        populate: {
          path: "subSection",
        },
      })
      .exec();

    res.json({
      success: true,
      message: "Course updated successfully",
      data: updatedCourse,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};
// Get Course List
exports.getAllCourses = async (req, res) => {
  try {
    const courses = await Course.find({ status: "Published" }, cardFields)
      .populate(cardPopulation)
      .lean();

    return res.json({ success: true, data: courses.map(withEnrollmentCount) });
  } catch (error) {
    console.log(error);
    return res.status(404).json({
      success: false,
      message: `Can't Fetch Course Data`,
      error: error.message,
    });
  }
};

const instructorDetails = {
  path: "instructor",
  select: "firstName lastName image additionalDetails",
  populate: { path: "additionalDetails", select: "about" },
};

function getCourseDuration(course) {
  let seconds = 0;
  for (const section of course.courseContent ?? []) {
    for (const lecture of section.subSection ?? []) {
      seconds += parseInt(lecture.timeDuration, 10) || 0;
    }
  }
  return convertSecondsToDuration(seconds);
}

exports.getCourseDetails = async (req, res) => {
  try {
    const { courseId } = req.body || {};
    if (!mongoose.isObjectIdOrHexString(courseId)) {
      return res.status(400).json({ success: false, message: "Invalid course ID" });
    }

    const courseDetails = await Course.findOne({ _id: courseId, status: "Published" })
      .populate(instructorDetails)
      .populate("category", "name description")
      .populate("ratingAndReviews", "rating -_id")
      .populate({
        path: "courseContent",
        populate: { path: "subSection", select: "-videoUrl" },
      })
      .lean();

    if (!courseDetails) {
      return res.status(404).json({ success: false, message: "Course not found" });
    }

    return res.status(200).json({
      success: true,
      data: {
        courseDetails: withEnrollmentCount({
          ...courseDetails,
          courseContent: courseDetails.courseContent ?? [],
          ratingAndReviews: courseDetails.ratingAndReviews ?? [],
        }),
        totalDuration: getCourseDuration(courseDetails),
      },
    });
  } catch (error) {
    console.error("Could not load public course details:", error.message);
    return res.status(500).json({ success: false, message: "Could not load course details" });
  }
};

exports.getCourseEnrollment = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!mongoose.isObjectIdOrHexString(courseId)) {
      return res.status(400).json({ success: false, message: "Invalid course ID" });
    }

    const enrollment = await Course.exists({
      _id: courseId,
      status: "Published",
      studentsEnrolled: req.user.id,
    });
    return res.json({ success: true, enrolled: Boolean(enrollment) });
  } catch (error) {
    console.error("Could not check enrollment:", error.message);
    return res.status(500).json({ success: false, message: "Could not check enrollment" });
  }
};

exports.getFullCourseDetails = async (req, res) => {
  try {
    const { courseId } = req.body || {};
    const { id: userId, accountType } = req.user;
    if (!mongoose.isObjectIdOrHexString(courseId)) {
      return res.status(400).json({ success: false, message: "Invalid course ID" });
    }

    let access;
    if (accountType === "Instructor") {
      access = { instructor: userId };
    } else if (accountType === "Student") {
      access = { status: "Published", studentsEnrolled: userId };
    } else {
      return res.status(403).json({ success: false, message: "Course access denied" });
    }

    const courseDetails = await Course.findOne({ _id: courseId, ...access })
      .populate(instructorDetails)
      .populate("category")
      .populate("ratingAndReviews")
      .populate({
        path: "courseContent",
        populate: { path: "subSection" },
      });

    if (!courseDetails) {
      return res.status(404).json({ success: false, message: "Course not found or unavailable" });
    }

    const progress = accountType === "Student"
      ? await CourseProgress.findOne({ courseID: courseId, userId }).select("completedVideos")
      : null;

    return res.status(200).json({
      success: true,
      data: {
        courseDetails,
        totalDuration: getCourseDuration(courseDetails),
        completedVideos: progress?.completedVideos ?? [],
      },
    });
  } catch (error) {
    console.error("Could not load full course details:", error.message);
    return res.status(500).json({ success: false, message: "Could not load course details" });
  }
};

exports.getInstructorCourses = async (req, res) => {
  try {
    const instructorCourses = await Course.find({ instructor: req.user.id })
      .sort({ createdAt: -1 })
      .populate({
        path: "courseContent",
        select: "subSection",
        populate: { path: "subSection", select: "timeDuration" },
      });
    const courses = instructorCourses.map((course) => {
      const totalDuration = getCourseDuration(course);
      course.depopulate("courseContent");
      return { ...course.toObject(), totalDuration };
    });
    res.status(200).json({
      success: true,
      data: courses,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve instructor courses",
      error: error.message,
    });
  }
};
// Delete the Course
exports.deleteCourse = async (req, res) => {
  try {
    const course = req.ownedCourse;
    const courseId = course._id;

    // Unenroll students from the course
    const studentsEnrolled = course.studentsEnrolled;
    for (const studentId of studentsEnrolled) {
      await User.findByIdAndUpdate(studentId, {
        $pull: { courses: courseId },
      });
    }

    // Delete sections and sub-sections
    const courseSections = course.courseContent;
    for (const sectionId of courseSections) {
      // Delete sub-sections of the section
      const section = await Section.findById(sectionId);
      if (section) {
        const subSections = section.subSection;
        for (const subSectionId of subSections) {
          await SubSection.findByIdAndDelete(subSectionId);
        }
      }

      // Delete the section
      await Section.findByIdAndDelete(sectionId);
    }

    // Delete the course
    await Course.findByIdAndDelete(courseId);

    return res.status(200).json({
      success: true,
      message: "Course deleted successfully",
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};
