import toast from "react-hot-toast";
import { apiConnector } from "../apiconnector";
import rzpLogo from "../../assets/Logo/codebudhd.png";
import { setPaymentLoading } from "../../slices/courseSlice";
import { resetCart } from "../../slices/cartSlice";
import { studentEndpoints } from "../apis";


const { COURSE_PAYMENT_API, COURSE_VERIFY_API } = studentEndpoints;
const captureRetryDelays = [1000, 2000, 4000, 8000];

function loadScript(src) {
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = src;

    script.onload = () => {
      resolve(true);
    };
    script.onerror = () => {
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

export async function buyCourse(
  token,
  courses,
  userDetails,
  navigate,
  dispatch
) {
  const toastId = toast.loading("Loading...");
  try {
    //load the script
    const res = await loadScript(
      "https://checkout.razorpay.com/v1/checkout.js"
    );

    if (!res) {
      toast.error("RazorPay SDK failed to load");
      return;
    }
    //initiate the order
    const orderResponse = await apiConnector(
      "POST",
      COURSE_PAYMENT_API,
      { courses },
      {
        Authorization: `Bearer ${token}`,
      }
    );
      // console.log("Order Response ->",orderResponse)
    if (!orderResponse.data.success) {
      throw new Error(orderResponse.data.message);
    }

    //options
    const options = {
      key: orderResponse.data.key,
      currency: orderResponse.data.message.currency,
      amount: `${orderResponse.data.message.amount}`,
      order_id: orderResponse.data.message.id,
      name: "CodeBud",
      description: "Thank You for Purchasing the Course",
      image: rzpLogo,
      prefill: {
        name: `${userDetails.firstName}`,
        email: userDetails.email,
      },
      handler: (response) => verifyPayment(response, token, navigate, dispatch),
    };
    //miss hogya tha
    const paymentObject = new window.Razorpay(options);
    paymentObject.open();
    paymentObject.on("payment.failed", function (response) {
      toast.error("oops, payment failed");
    });
    // navigate("/dashboard/enrolled-courses");
  } catch (error) {
    toast.error("Could not make Payment");
  } finally {
    toast.dismiss(toastId);
  }
}

async function verifyPayment(bodyData, token, navigate, dispatch) {
  dispatch(setPaymentLoading(true));
  try {
    await verifyWithCaptureRetry(bodyData, token);
    toast.success("Payment successful");
    navigate("/dashboard/enrolled-courses");
    dispatch(resetCart());
  } catch (error) {
    const pending = error.response?.data?.code === "PAYMENT_CAPTURE_PENDING";
    toast.error(pending
      ? "Payment capture is still pending. Contact support before paying again."
      : "Could not verify payment");
  } finally {
    dispatch(setPaymentLoading(false));
  }
}

async function verifyWithCaptureRetry(bodyData, token) {
  for (const delay of [...captureRetryDelays, null]) {
    try {
      const response = await apiConnector("POST", COURSE_VERIFY_API, bodyData, {
        Authorization: `Bearer ${token}`,
      });
      if (!response.data.success) {
        throw new Error(response.data.message);
      }
      return;
    } catch (error) {
      if (delay === null || error.response?.data?.code !== "PAYMENT_CAPTURE_PENDING") {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
