import express from "express";
import cors from "cors";
import authRoutes from "./module/auth/route.js";
import { getAllowedOrigins, verifyOrigin } from "./middleware/verifyOrigin.js";

const app = express();

app.use(cors({
  origin: (origin, callback) => {
    const allowedOrigins = getAllowedOrigins();

    return callback(null, !origin || allowedOrigins.includes(origin));
  },
  credentials: true
}));

app.use(express.json());
app.use(verifyOrigin);

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to MediBridge API"
  });
});

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "MediBridge server is running"
  });
});

app.use("/api/auth", authRoutes);

export default app;
