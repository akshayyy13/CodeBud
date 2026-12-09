const mongoose = require("mongoose");

exports.connect = () => {
  const dbUrl =
    ["docker", "production"].includes(process.env.NODE_ENV)
      ? process.env.MONGODB_URL
      : process.env.MONGODB_URL_LOCAL;

  if (!dbUrl) {
    return Promise.reject(
      new Error(
        `Missing database URL for NODE_ENV=${process.env.NODE_ENV || "unset"}`
      )
    );
  }

  return mongoose.connect(dbUrl).then(() => {
    console.log("Db Connected");
  });
};
