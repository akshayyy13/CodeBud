
import frameImage from "../../../assets/Images/frame.png";
import SignupForm from "./SignupForm";
import LoginForm from "./LoginForm";
import { FcGoogle } from "react-icons/fc";
import { useSelector } from "react-redux";

const Template = ({ title, desc1, desc2, image, formType }) => {
  const { loading } = useSelector((state) => state.auth);
  return (
    <div>
      {loading ? (
        <div className=" min-h-screen flex justify-center items-center">
          <div className="spinner "></div>
        </div>
      ) : (
        <div className="mx-auto grid w-11/12 max-w-[1160px] grid-cols-1 items-start gap-y-10 py-8 sm:py-12 lg:grid-cols-2 lg:gap-x-12">
          <div className="mx-auto w-full min-w-0 max-w-[450px]">
            <h1 className="text-richblack-5 font-semibold text-[1.875rem] leading-[2.375rem]">
              {title}
            </h1>

            <p className="text-[1.125rem] leading[1.625rem] mt-4">
              <span className="text-richblack-100">{desc1}</span>
              <br />
              <span className="text-blue-100 italic">{desc2}</span>
            </p>

            {formType === "signup" ? <SignupForm /> : <LoginForm />}

            <div className="flex w-full items-center my-4 gap-x-2">
              <div className="w-full h-[1px] bg-richblack-700"></div>
              <p className="text-richblack-700 font-medium leading[1.375rem]">
                OR
              </p>
              <div className="w-full h-[1px] bg-richblack-700"></div>
            </div>

            <button
              className="w-full flex justify-center items-center rounded-[8px] font-medium text-richblack-100
            border border-richblack-700 px-[12px] py-[8px] gap-x-2 mt-6 "
            >
              <FcGoogle />
              <p className=" text-white">Sign Up with Google</p>
            </button>
          </div>

          <div className="mx-auto grid w-full max-w-[450px] pb-3 pr-3 sm:pb-5 sm:pr-5">
            <img
              src={frameImage}
              alt=""
              aria-hidden="true"
              width={558}
              height={504}
              loading="lazy"
              className="col-start-1 row-start-1 h-auto w-full translate-x-3 translate-y-3 sm:translate-x-5 sm:translate-y-5"
            />
            <img
              src={image}
              alt="Students"
              width={558}
              height={504}
              loading="lazy"
              className="relative col-start-1 row-start-1 h-auto w-full"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default Template;
