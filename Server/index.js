const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, ".env") });
const express = require('express')

const app = express();

const userRoutes = require("./routes/User")
const profileRoutes = require("./routes/Profile")
const paymentsRoutes = require("./routes/Payments")
const courseRoutes = require("./routes/Course")
const contactUsRoute = require("./routes/Contact");
const database = require("./config/database")
const { getClientUrl } = require("./config/clientUrl");
const { startTranscriptWorker } = require("./utils/transcriptQueue");

const cors =require("cors") //!Search about cors
const {cloudinaryConnect} = require("./config/cloudinary")
const fileUpload = require("express-fileupload")

const cookieParser = require('cookie-parser');


const PORT = process.env.PORT || 4000

app.use(express.json())
app.use(cookieParser())
const allowedOrigins = [getClientUrl()];
if (process.env.NODE_ENV !== "production") {
    allowedOrigins.push("http://localhost:3000", "http://127.0.0.1:3000");
}
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(
    fileUpload({
        useTempFiles:true,
        tempFileDir:"/tmp"
    })
)
cloudinaryConnect();

app.use("/api/v1/auth",userRoutes)
app.use("/api/v1/profile",profileRoutes)
app.use("/api/v1/course",courseRoutes)
app.use("/api/v1/payment",paymentsRoutes)
app.use("/api/v1/reach", contactUsRoute);
// default
app.get("/",(req,res)=>{
    return res.json({
        success:true,
        message:'Your Server is Up running...'
    })
})

database.connect()
    .then(() => {
        app.listen(PORT, () => {
            console.log(`App is running at ${PORT}`)
            startTranscriptWorker();
        })
    })
    .catch((error) => {
        console.error("Database connection failed; server was not started.", error.message)
        process.exit(1)
    })
