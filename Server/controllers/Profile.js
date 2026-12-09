const mongoose = require("mongoose");
const Course = require("../models/Course");
const CourseProgress = require("../models/CourseProgress");
const Profile = require("../models/Profile");
const User = require("../models/User");

const { uploadImageToCloudinary } = require("../utils/imageUploader");
const { convertSecondsToDuration } = require("../utils/secToDuration");
exports.updateProfile = async (req, res) => {
  try {
    const { dateOfBirth = "", about = "", contactNumber } = req.body;
    const id = req.user.id;

    const userDetails = await User.findById(id).select("-password -token -resetPasswordExpires");
    const profileId = userDetails.additionalDetails;
    const profileDetails = await Profile.findById(profileId);

    profileDetails.dateOfBirth = dateOfBirth;
    profileDetails.about = about;
    profileDetails.contactNumber = contactNumber;
    await profileDetails.save();
    return res.status(200).json({
      success: true,
      message: "Profile Updated Successfully",
      profileDetails,
      userDetails,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Update Profile Process Failed",
    });
  }
};
exports.deleteAccount = async (req, res) => {
  try {
    const userId = req.user.id;
    const deleted = await mongoose.connection.transaction(async (session) => {
      const user = await User.findByIdAndDelete(userId).session(session);
      if (!user) return false;

      await Course.updateMany(
        { studentsEnrolled: userId },
        { $pull: { studentsEnrolled: userId } },
        { session }
      );
      await CourseProgress.deleteMany({ userId }).session(session);
      if (user.additionalDetails) {
        await Profile.findByIdAndDelete(user.additionalDetails).session(session);
      }
      return true;
    });

    if (!deleted) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    res.clearCookie("token");
    return res.json({ success: true, message: "User deleted successfully" });
  } catch (error) {
    console.error("Could not delete account:", error.message);
    return res.status(500).json({ success: false, message: "Could not delete account" });
  }
};
exports.getAllUserDetails = async (req, res) => {
  try {
    const id = req.user.id;

    const userDetails = await User.findById(id)
      .select("-password -token -resetPasswordExpires")
      .populate("additionalDetails")
      .exec();
    return res.status(200).json({
      success: true,
      message: "User Data fetched Successfully",
      userDetails,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};
exports.getEnrolledCourses = async (req, res) => {
  try {
    const userId = req.user.id;
    const userDetails = await User.findOne({
      _id: userId,
    })
      .populate({
        path: "courses",
        match: { status: "Published", studentsEnrolled: userId },
        populate: {
          path: "courseContent",
          populate: {
            path: "subSection",
            select: "_id timeDuration",
          },
        },
      })
      .exec();

    if (!userDetails) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    const { courses } = userDetails.toObject();
    const progressRecords = await CourseProgress.find({
      courseID: { $in: courses.map((course) => course._id) },
      userId,
    }).select("courseID completedVideos").lean();

    const completedByCourse = new Map();
    for (const { courseID, completedVideos } of progressRecords) {
      const courseKey = String(courseID);
      const completed = completedByCourse.get(courseKey) ?? new Set();
      for (const lectureId of completedVideos ?? []) completed.add(String(lectureId));
      completedByCourse.set(courseKey, completed);
    }

    for (const course of courses) {
      const lectures = course.courseContent.flatMap((section) => section.subSection);
      const seconds = lectures.reduce((sum, lecture) => sum + (parseInt(lecture.timeDuration, 10) || 0), 0);
      const completed = completedByCourse.get(String(course._id));
      const lectureIds = new Set(lectures.map((lecture) => String(lecture._id)));
      const completedCount = [...lectureIds].filter((id) => completed?.has(id)).length;

      course.totalDuration = convertSecondsToDuration(seconds);
      course.progressPercentage = lectureIds.size
        ? Math.round((completedCount / lectureIds.size) * 10_000) / 100
        : 0;
    }

    return res.status(200).json({ success: true, data: courses });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};
exports.updateDisplayPicture = async (req, res) => {
  try {
    const displayPicture = req.files.displayPicture;
    const userId = req.user.id;
    const image = await uploadImageToCloudinary(
      displayPicture,
      process.env.FOLDER_NAME,
      1000,
      1000
    );
    const updatedProfile = await User.findByIdAndUpdate(
      { _id: userId },
      { image: image.secure_url },
      { returnDocument: "after" }
    );
    res.send({
      success: true,
      message: `Image Updated successfully`,
      data: updatedProfile,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};


exports.instructorDashboard = async (req, res) => {
  try {
    const courseDetails = await Course.find({ instructor: req.user.id });

    const courseData = courseDetails.map((course) => {
      const totalStudentsEnrolled = course.studentsEnrolled.length;
      const totalAmountGenerated = totalStudentsEnrolled * course.price;

      // Create a new object with the additional fields
      const courseDataWithStats = {
        _id: course._id,
        courseName: course.courseName,
        courseDescription: course.courseDescription,
        // Include other course properties as needed
        totalStudentsEnrolled,
        totalAmountGenerated,
      };

      return courseDataWithStats;
    });

    res.status(200).json({ courses: courseData });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server Error" });
  }
};