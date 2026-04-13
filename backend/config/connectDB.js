import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config()

if(!process.env.MONGODB_URI){
  throw new Error(
    "Please provide MONGODB_URI in the .env file"
  )
}

async function connectDB(){
    try{
      await mongoose.connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        socketTimeoutMS: 10000,
        family: 4
      })
      console.log("Connect DB");
    } catch (error){
      console.log("Mongodb connect error:", error?.message || error)
      console.log("Retrying MongoDB connection in 10 seconds...")
      setTimeout(connectDB, 10000)
    }
}

export default connectDB
