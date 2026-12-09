/* eslint-disable */
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Outlet, useParams } from "react-router-dom";
import { getFullDetailsOfCourse } from "../services/operations/courseDetailsAPI";
import {
  setCompletedLectures,
  setCourseSectionData,
  setEntireCourseData,
  setTotalNoOfLectures,
} from "../slices/viewCourseSlice";
import VideoDetailsSidebar from "../components/core/ViewCourse/VideoDetailsSidebar";
import CourseReviewModal from "../components/core/ViewCourse/CourseReviewModal";

const ViewCourse = () => {
  const [reviewModal, setReviewModal] = useState(false);
  const [request, setRequest] = useState(null);
  const { courseId } = useParams();
  const { token } = useSelector((state) => state.auth);
  const dispatch = useDispatch();

  useEffect(() => {
    if (!courseId || !token) return;

    let active = true;
    setReviewModal(false);

    async function loadCourse() {
      const result = await getFullDetailsOfCourse(courseId, token);
      if (!active) return;

      const course = result?.courseDetails;
      if (course) {
        dispatch(setCourseSectionData(course.courseContent));
        dispatch(setEntireCourseData(course));
        dispatch(setCompletedLectures(result.completedVideos));
        dispatch(setTotalNoOfLectures(
          course.courseContent.reduce((total, section) => total + section.subSection.length, 0),
        ));
      }
      setRequest({ courseId, token, error: course ? null : result?.message || "Course unavailable" });
    }

    loadCourse();
    return () => {
      active = false;
    };
  }, [courseId, token, dispatch]);

  if (request?.courseId !== courseId || request?.token !== token) {
    return <p className="p-6">Loading course…</p>;
  }
  if (request.error) {
    return <p className="p-6" role="alert">{request.error}</p>;
  }

  return (
    <>
      <div className="relative flex min-h-[calc(100vh-3.5rem)]">
        <VideoDetailsSidebar setReviewModal={setReviewModal} />
        <div className="h-[calc(100vh-3.5rem)] flex-1 overflow-auto">
          <div className="mx-6">
            <Outlet />
          </div>
        </div>
      </div>
      {reviewModal && <CourseReviewModal setReviewModal={setReviewModal} />}
    </>
  );
};

export default ViewCourse;
