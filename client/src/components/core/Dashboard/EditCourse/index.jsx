import { useEffect, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { useParams } from "react-router-dom"

import {

  getFullDetailsOfCourse,
} from "../../../../services/operations/courseDetailsAPI"
import { setCourse, setEditCourse } from "../../../../slices/courseSlice"
import RenderSteps from "../AddCourse/RenderSteps"

export default function EditCourse() {
  const dispatch = useDispatch()
  const { courseId } = useParams()
  const { course } = useSelector((state) => state.course)
  const [request, setRequest] = useState(null)
  const { token } = useSelector((state) => state.auth)

  useEffect(() => {
    let active = true

    async function loadCourse() {
      const result = await getFullDetailsOfCourse(courseId, token)
      if (!active) return
      if (result?.courseDetails) {
        dispatch(setEditCourse(true))
        dispatch(setCourse(result.courseDetails))
      }
      setRequest({
        courseId,
        token,
        error: result?.courseDetails ? null : result?.message || "Course unavailable",
      })
    }

    loadCourse()
    return () => {
      active = false
    }
  }, [courseId, token, dispatch])

  if (request?.courseId !== courseId || request?.token !== token) {
    return (
      <div className="grid flex-1 place-items-center">
        <div className="spinner"></div>
      </div>
    )
  }

  return (
    <div>
      <h1 className="mb-14 text-3xl font-medium text-richblack-5">
        Edit Course
      </h1>
      <div className="mx-auto max-w-[600px]">
        {!request.error && course?._id === courseId ? (
          <RenderSteps />
        ) : (
          <p className="mt-14 text-center text-3xl font-semibold text-richblack-100">
            {request.error || "Course unavailable"}
          </p>
        )}
      </div>
    </div>
  )
}