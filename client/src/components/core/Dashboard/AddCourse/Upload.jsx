import { useEffect, useState } from "react"
import { useDropzone } from "react-dropzone"
import { FiUploadCloud } from "react-icons/fi"
import { Player } from "video-react"
import "video-react/dist/video-react.css"

export default function Upload({
  name,
  label,
  register,
  setValue,
  errors,
  video = false,
  viewData = null,
  editData = null,
}) {
  const [previewSource, setPreviewSource] = useState(viewData || editData || "")
  const [fileError, setFileError] = useState("")
  const formats = video ? "MP4" : "JPG, JPEG, or PNG"

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept: video
      ? { "video/mp4": [".mp4"] }
      : { "image/jpeg": [".jpeg", ".jpg"], "image/png": [".png"] },
    multiple: false,
    disabled: Boolean(viewData),
    noClick: true,
    noKeyboard: true,
    onDrop: ([file], rejections) => {
      if (!file) {
        if (rejections.length) setFileError("Select one " + formats + " file.")
        return
      }

      setFileError("")
      const reader = new FileReader()
      reader.onload = () => {
        setPreviewSource(reader.result)
        setValue(name, file, { shouldValidate: true, shouldDirty: true })
      }
      reader.onerror = () => setFileError("Could not read the selected file.")
      reader.readAsDataURL(file)
    },
  })

  useEffect(() => {
    register(name, { required: true })
  }, [name, register])

  const background = isDragActive ? "bg-richblack-600" : "bg-richblack-700"

  return (
    <div className="flex flex-col space-y-2">
      <label className="text-sm text-richblack-5" htmlFor={name}>
        {label} {!viewData && <sup className="text-pink-200">*</sup>}
      </label>
      <div
        className={background + " flex min-h-[250px] items-center justify-center rounded-md border-2 border-dotted border-richblack-500"}
        {...getRootProps()}
      >
        {previewSource ? (
          <div className="flex w-full flex-col p-6">
            {video ? (
              <Player aspectRatio="16:9" playsInline src={previewSource} />
            ) : (
              <img
                src={previewSource}
                alt="Preview"
                className="h-full w-full rounded-md object-cover"
              />
            )}
            {!viewData && (
              <button
                type="button"
                onClick={() => {
                  setPreviewSource("")
                  setValue(name, null, { shouldDirty: true })
                }}
                className="mt-3 text-richblack-400 underline"
              >
                Cancel
              </button>
            )}
          </div>
        ) : (
          <>
            <input {...getInputProps({ id: name })} />
            <button
              type="button"
              onClick={open}
              aria-label={"Browse for " + label}
              className="flex min-h-[250px] w-full cursor-pointer flex-col items-center justify-center p-6"
            >
              <span className="grid aspect-square w-14 place-items-center rounded-full bg-pure-greys-800">
                <FiUploadCloud className="text-2xl text-yellow-50" />
              </span>
              <span className="mt-2 max-w-[200px] text-center text-sm text-richblack-200">
                Drag and drop an {video ? "MP4 video" : "image"}, or click to{" "}
                <span className="font-semibold text-yellow-50">Browse</span>
              </span>
              <span className="mt-3 text-xs text-richblack-200">{formats}</span>
              <span className="mt-2 text-xs text-richblack-200">
                Aspect ratio 16:9 · Recommended size 1024 × 576
              </span>
            </button>
          </>
        )}
      </div>
      {fileError && (
        <span role="alert" className="text-xs text-pink-200">{fileError}</span>
      )}
      {!fileError && errors[name] && (
        <span className="ml-2 text-xs tracking-wide text-pink-200">
          {label} is required
        </span>
      )}
    </div>
  )
}
