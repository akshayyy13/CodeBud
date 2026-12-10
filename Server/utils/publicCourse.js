const cardFields = "courseName price thumbnail instructor ratingAndReviews studentsEnrolled createdAt category";
const cardPopulation = [
  { path: "instructor", select: "firstName lastName image -_id" },
  { path: "ratingAndReviews", select: "rating -_id" },
];

function withEnrollmentCount({ studentsEnrolled, ...course }) {
  return { ...course, enrollmentCount: studentsEnrolled?.length ?? 0 };
}

module.exports = { cardFields, cardPopulation, withEnrollmentCount };
