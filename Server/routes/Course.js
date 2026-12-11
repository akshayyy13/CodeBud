const express = require("express");
const router = express.Router();
const { auth, isInstructor,isAdmin, isStudent } = require("../middlewares/auth");
const {
  requireCourseOwner,
  requireCourseSectionOwner,
  requireSectionOwner,
  requireSubSectionOwner,
} = require("../middlewares/courseOwnership");
const {
  createCourse,
  getAllCourses,
  getCourseDetails,
  getCourseEnrollment,
  getFullCourseDetails,
  editCourse,
  getInstructorCourses,
  deleteCourse,
} = require("../controllers/Course");
const { createSection, updateSection, deleteSection } = require("../controllers/Section");
const { createSubSection, updateSubSection, deleteSubSection } = require("../controllers/SubSection");
const { createCategory, showAllCategories, categoryPageDetails } = require("../controllers/Category");
const { createRating, getAverageRating, getAllRatingAndReviews } = require("../controllers/RatingAndReview");
const { updateCourseProgress } = require("../controllers/courseProgress");
const { getTranscript, queueTranscript } = require("../controllers/Transcript");
const { completionQuiz } = require("../controllers/CompletionQuiz");




router.post("/createCourse",auth,isInstructor,createCourse);
router.get("/getAllCourses", getAllCourses);
router.post("/getCourseDetails", getCourseDetails);
router.get("/:courseId/enrollment", auth, isStudent, getCourseEnrollment);
router.post("/getFullCourseDetails", auth, getFullCourseDetails);
router.post("/editCourse", auth, isInstructor, requireCourseOwner, editCourse);
router.delete("/deleteCourse", auth, isInstructor, requireCourseOwner, deleteCourse);


router.get("/getInstructorCourses", auth, isInstructor, getInstructorCourses);

router.post("/addSection", auth, isInstructor, requireCourseOwner, createSection);
router.put("/updateSection", auth, isInstructor, requireCourseSectionOwner, updateSection);
router.delete("/deleteSection", auth, isInstructor, requireCourseSectionOwner, deleteSection);

router.post("/addSubSection", auth, isInstructor, requireSectionOwner, createSubSection);
router.put("/updateSubSection", auth, isInstructor, requireSubSectionOwner, updateSubSection);
router.delete("/deleteSubSection", auth, isInstructor, requireSubSectionOwner, deleteSubSection);
router.post("/getSubSectionTranscript", auth, isInstructor, requireSubSectionOwner, getTranscript);
router.post("/transcribeSubSection", auth, isInstructor, requireSubSectionOwner, queueTranscript);


// category routes only by admin
router.post("/createCategory",auth,isAdmin,createCategory);
router.get("/showAllCategories",showAllCategories)
router.post("/getCategoryPageDetails",categoryPageDetails);

router.post("/createRating", auth, isStudent, createRating);
router.get("/getAverageRating",getAverageRating)
router.get("/getReviews",getAllRatingAndReviews)

router.post("/updateCourseProgress", auth, isStudent, updateCourseProgress);
router.post("/completionQuiz", auth, isStudent, completionQuiz);


module.exports = router




