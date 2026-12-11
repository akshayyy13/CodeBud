/* eslint-disable */
import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { markLectureAsComplete } from "../../../services/operations/courseDetailsAPI";
import { updateCompletedLectures } from "../../../slices/viewCourseSlice";
import { BigPlayButton, Player } from "video-react";
import "video-react/dist/video-react.css";
// import {AiFillPlayCircle} from "react-icons/ai"
import IconBtn from "../../common/IconBtn";
import CompletionQuiz from "./CompletionQuiz";

const VideoDetails = () => {
  const { courseId, sectionId, subSectionId } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const location = useLocation();
  const playerRef = useRef();
  const { token } = useSelector((state) => state.auth);
  const { courseSectionData, courseEntireData, completedLectures } =
    useSelector((state) => state.viewCourse);

  const [videoData, setVideoData] = useState([]);
  const [previewSource, setPreviewSource] = useState("");
  const [videoEnded, setVideoEnded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [quizScope, setQuizScope] = useState(null);
  const isLectureComplete = completedLectures.includes(subSectionId);
  const allLectures = courseSectionData.flatMap((section) => section.subSection);
  const remainingLectures = allLectures.filter((lecture) => !completedLectures.includes(lecture._id));
  const isCourseComplete = allLectures.length > 0 && remainingLectures.length === 0;

  useEffect(() => {
    setQuizScope(null);
  }, [courseId, subSectionId]);

  useEffect(() => {
    const setVideoSpecificDetails = async () => {
      if (!courseSectionData.length) return;
      if (!courseId && !sectionId && !subSectionId) {
        navigate("/dashboard/enrolled-courses");
      } else {
        //let's assume k all 3 fields are present

        // console.log("Course Section data -> ",courseSectionData,sectionId)
        const filteredData = courseSectionData.filter(
          (course) => course._id === sectionId,
        );
        // console.log("Filttered data -> ",filteredData?.[0].subSection.filter((data)=>data._id===sub))
        const filteredVideoData = filteredData?.[0].subSection.filter(
          (data) => data._id === subSectionId,
        );

        setVideoData(filteredVideoData[0]);
        setVideoEnded(false);
      }
    };
    setVideoSpecificDetails();
  }, [courseSectionData, courseEntireData, location.pathname]);

  const isFirstVideo = () => {
    const currentSectionIndex = courseSectionData.findIndex(
      (data) => data._id === sectionId,
    );

    const currentSubSectionIndex = courseSectionData[
      currentSectionIndex
    ].subSection.findIndex((data) => data._id === subSectionId);
    if (currentSectionIndex === 0 && currentSubSectionIndex === 0) {
      return true;
    } else {
      return false;
    }
  };

  const isLastVideo = () => {
    const currentSectionIndex = courseSectionData.findIndex(
      (data) => data._id === sectionId,
    );

    const noOfSubSections =
      courseSectionData[currentSectionIndex].subSection.length;

    const currentSubSectionIndex = courseSectionData[
      currentSectionIndex
    ].subSection.findIndex((data) => data._id === subSectionId);

    if (
      currentSectionIndex === courseSectionData.length - 1 &&
      currentSubSectionIndex === noOfSubSections - 1
    ) {
      return true;
    } else {
      return false;
    }
  };

  const goToNextVideo = () => {
    // console.log("hi")
    const currentSectionIndex = courseSectionData.findIndex(
      (data) => data._id === sectionId,
    );

    const noOfSubSections =
      courseSectionData[currentSectionIndex].subSection.length;

    const currentSubSectionIndex = courseSectionData[
      currentSectionIndex
    ].subSection.findIndex((data) => data._id === subSectionId);
    // console.log("current subsection Index : ",currentSubSectionIndex , noOfSubSections)
    if (currentSubSectionIndex !== noOfSubSections - 1) {
      //same section ki next video me jao
      const nextSubSectionId =
        courseSectionData[currentSectionIndex].subSection[
          currentSubSectionIndex + 1
        ]._id;
      //next video pr jao
      console.log(nextSubSectionId);
      navigate(
        `/view-course/${courseId}/section/${sectionId}/sub-section/${nextSubSectionId}`,
      );
    } else {
      //different section ki first video
      const nextSectionId = courseSectionData[currentSectionIndex + 1]._id;
      const nextSubSectionId =
        courseSectionData[currentSectionIndex + 1].subSection[0]._id;
      ///iss voide par jao
      navigate(
        `/view-course/${courseId}/section/${nextSectionId}/sub-section/${nextSubSectionId}`,
      );
    }
  };

  const goToPrevVideo = () => {
    const currentSectionIndex = courseSectionData.findIndex(
      (data) => data._id === sectionId,
    );

    const noOfSubSections =
      courseSectionData[currentSectionIndex].subSection.length;

    const currentSubSectionIndex = courseSectionData[
      currentSectionIndex
    ].subSection.findIndex((data) => data._id === subSectionId);

    if (currentSubSectionIndex !== 0) {
      //same section , prev video
      const prevSubSectionId =
        courseSectionData[currentSectionIndex].subSection[
          currentSubSectionIndex - 1
        ]._id;
      //iss video par chalge jao
      // console.log('prev sub id',prevSubSectionId)
      navigate(
        `/view-course/${courseId}/section/${sectionId}/sub-section/${prevSubSectionId}`,
      );
    } else {
      //different section , last video
      const prevSectionId = courseSectionData[currentSectionIndex - 1]._id;
      const prevSubSectionLength =
        courseSectionData[currentSectionIndex - 1].subSection.length;
      const prevSubSectionId =
        courseSectionData[currentSectionIndex - 1].subSection[
          prevSubSectionLength - 1
        ]._id;
      //iss video par chalge jao
      navigate(
        `/view-course/${courseId}/section/${prevSectionId}/sub-section/${prevSubSectionId}`,
      );
    }
  };

  const handleLectureCompletion = async () => {
    setLoading(true);
    const res = await markLectureAsComplete(
      { courseId: courseId, subSectionId: subSectionId },
      token,
    );
    if (res) {
      dispatch(updateCompletedLectures(subSectionId));
      const completesCourse = remainingLectures.length === 1 && remainingLectures[0]._id === subSectionId;
      setQuizScope(completesCourse ? "course" : "lecture");
    }
    setLoading(false);
  };

  return (
    <div className="flex flex-col gap-5 text-white">
      {!videoData ? (
        <img
          src={previewSource}
          alt="Preview"
          className="h-full w-full rounded-md object-cover"
        />
      ) : (
        <Player
          ref={playerRef}
          aspectRatio="16:9"
          playsInline
          onEnded={() => setVideoEnded(true)}
          src={videoData?.videoUrl}
        >
          <BigPlayButton position="center" />
          {/* Render When Video Ends */}
          {videoEnded && (
            <div
              style={{
                backgroundImage:
                  "linear-gradient(to top, rgb(0, 0, 0), rgba(0,0,0,0.7), rgba(0,0,0,0.5), rgba(0,0,0,0.1)",
              }}
              className="full absolute inset-0 z-[100] grid h-full place-content-center font-inter"
            >
              {!completedLectures.includes(subSectionId) && (
                <IconBtn
                  disabled={loading}
                  onclick={() => handleLectureCompletion()}
                  text={!loading ? "Mark As Completed" : "Loading..."}
                  customClasses="text-xl max-w-max px-4 mx-auto"
                />
              )}
              <IconBtn
                disabled={loading}
                onclick={() => {
                  if (playerRef?.current) {
                    // set the current time of the video to 0
                    playerRef?.current?.seek(0);
                    setVideoEnded(false);
                  }
                }}
                text="Rewatch"
                customClasses="text-xl max-w-max px-4 mx-auto mt-2"
              />
              <div className="mt-10 flex min-w-[250px] justify-center gap-x-4 text-xl">
                {!isFirstVideo() && (
                  <button
                    disabled={loading}
                    onClick={goToPrevVideo}
                    className="blackButton"
                  >
                    Prev
                  </button>
                )}
                {!isLastVideo() && (
                  <button
                    disabled={loading}
                    onClick={goToNextVideo}
                    className="blackButton"
                  >
                    Next
                  </button>
                )}
              </div>
            </div>
          )}
        </Player>
      )}

      <h1 className="mt-4 text-3xl font-semibold">{videoData?.title}</h1>
      <p className="pt-2 pb-6">{videoData?.description}</p>
      {(isLectureComplete || isCourseComplete) && (
        <div className="flex flex-wrap gap-3">
          {isLectureComplete && <button type="button" className="blackButton" onClick={() => setQuizScope("lecture")}>Lecture quiz</button>}
          {isCourseComplete && <button type="button" className="blackButton" onClick={() => setQuizScope("course")}>Course quiz</button>}
        </div>
      )}
      {quizScope && (
        <CompletionQuiz
          key={quizScope}
          courseId={courseId}
          subSectionId={quizScope === "lecture" ? subSectionId : undefined}
          token={token}
          onClose={() => setQuizScope(null)}
          onSwitchQuiz={isCourseComplete && isLectureComplete
            ? () => setQuizScope(quizScope === "lecture" ? "course" : "lecture")
            : undefined}
        />
      )}
    </div>
  );

  //   return (
  //     <div>
  //       {
  //         !videoData ? (<div>
  //                         No Data Found
  //                     </div>)
  //         : (
  //             <Player
  //                 ref = {playerRef}
  //                 aspectRatio="16:9"
  //                 playsInline
  //                 onEnded={() => setVideoEnded(true)}
  //                 src={videoData?.videoUrl}
  //                  >

  //                 <AiFillPlayCircle  />

  //                 {
  //                     videoEnded && (
  //                         <div>
  //                             {
  //                                 !completedLectures.includes(subSectionId) && (
  //                                     <IconBtn
  //                                         disabled={loading}
  //                                         onclick={() => handleLectureCompletion()}
  //                                         text={!loading ? "Mark As Completed" : "Loading..."}
  //                                     />
  //                                 )
  //                             }

  //                             <IconBtn
  //                                 disabled={loading}
  //                                 onclick={() => {
  //                                     if(playerRef?.current) {
  //                                         playerRef.current?.seek(0);
  //                                         setVideoEnded(false);
  //                                     }
  //                                 }}
  //                                 text="Rewatch"
  //                                 customClasses="text-xl"
  //                             />

  //                             <div>
  //                                 {!isFirstVideo() && (
  //                                     <button
  //                                     disabled={loading}
  //                                     onClick={goToPrevVideo}
  //                                     className='blackButton'
  //                                     >
  //                                         Prev
  //                                     </button>
  //                                 )}
  //                                 {!isLastVideo() && (
  //                                     <button
  //                                     disabled={loading}
  //                                     onClick={goToNextVideo}
  //                                     className='blackButton'>
  //                                         Next
  //                                     </button>
  //                                 )}
  //                             </div>
  //                         </div>
  //                     )
  //                 }
  //             </Player>
  //         )
  //       }
  //       <h1>
  //         {videoData?.title}
  //       </h1>
  //       <p>
  //         {videoData?.description}
  //       </p>
  //     </div>
  //   )
};

export default VideoDetails;
