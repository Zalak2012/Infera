const mongoose = require("mongoose");

const connectDB = async () => {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/InterviewDB";
  try {
    const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error("DB Connection Error:", error.message);
    if (!uri.includes("127.0.0.1") && !uri.includes("localhost")) {
      console.log("Attempting fallback to local MongoDB (mongodb://127.0.0.1:27017/InterviewDB)...");
      try {
        const localConn = await mongoose.connect("mongodb://127.0.0.1:27017/InterviewDB", { serverSelectionTimeoutMS: 5000 });
        console.log(`MongoDB Connected (Local Fallback): ${localConn.connection.host}`);
        return;
      } catch (localErr) {
        console.error("Local MongoDB fallback also failed:", localErr.message);
      }
    }
    process.exit(1);
  }
};

module.exports = connectDB;