const RatingAndReview = require("../models/RatingAndReview");
const Course = require("../models/Course");
const mongoose = require("mongoose");

exports.createRating = async (req, res) => {
  try {
    const { rating, review, courseId } = req.body || {};
    const userId = req.user.id;

    if (
      typeof courseId !== "string" ||
      !mongoose.isObjectIdOrHexString(courseId) ||
      typeof rating !== "number" ||
      rating < 0.5 ||
      rating > 5 ||
      !Number.isInteger(rating * 2) ||
      typeof review !== "string" ||
      !review.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Provide a valid course, a star rating, and a review",
      });
    }

    const result = await mongoose.connection.transaction(async (session) => {
      const enrollment = { _id: courseId, studentsEnrolled: userId };
      if (!(await Course.exists(enrollment).session(session))) {
        return { status: 404, message: "Student is not enrolled in the course" };
      }

      const existingReview = await RatingAndReview.exists({ user: userId, course: courseId })
        .session(session);
      if (existingReview) {
        return { status: 409, message: "You have already reviewed this course" };
      }

      const [ratingReview] = await RatingAndReview.create(
        [{ rating, review: review.trim(), course: courseId, user: userId }],
        { session }
      );

      // Concurrent reviews for this course contend on this write. The transaction
      // retries with a fresh view, so it can see a review committed in the meantime.
      await Course.updateOne(enrollment, { $addToSet: { ratingAndReviews: ratingReview._id } })
        .session(session);
      return { status: 200, message: "Rating and review submitted", ratingReview };
    });

    const { status, message, ratingReview } = result;
    return res.status(status).json({ success: status === 200, message, ratingReview });
  } catch (error) {
    console.error("Could not create course review:", error.message);
    return res.status(500).json({ success: false, message: "Could not create rating" });
  }
};

// AverageRating
exports.getAverageRating = async (req, res) => {
  try {
    const courseId = req.body.courseId;

    const result = await RatingAndReview.aggregate([
      {
        $match: { course: new mongoose.Types.ObjectId(courseId) },
      },
      {
        $group: {
          _id: null,
          averageRating: { $avg: "$rating" },
        },
      },
    ]);
    if (result.length > 0) {
      return res.status(200).json({
        success: true,
        averageRating: result[0].averageRating,
      });
    }
    return res.status(200).json({
      success: true,
      message: "Average rating is zero, not ratings given till now",
      averageRating: 0,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// getAllRating
exports.getAllRatingAndReviews = async (req, res) => {
  try {
    const allReviews = await RatingAndReview.find({})
      .sort({ rating: "desc" })
      .populate({
        path: "user",
        select: "firstName lastName email image", // Specify the fields you want to populate from the "Profile" model
      })
      .populate({
        path: "course",
        match: { status: "Published" },
        select: "courseName",
      })
      .exec();

    res.status(200).json({
      success: true,
      data: allReviews.filter(({ course }) => course),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve the rating and review for the course",
      error: error.message,
    });
  }
};
