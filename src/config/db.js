import { MongoClient } from "mongodb";

let client;
let database;

const connectDB = async () => {
  try {
    client = new MongoClient(process.env.MONGODB_URI);

    await client.connect();

    database = client.db(process.env.DB_NAME);

    console.log("MongoDB connected successfully");
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
};

const getDB = () => {
  if (!database) {
    throw new Error("Database is not connected");
  }

  return database;
};

export { connectDB, getDB };