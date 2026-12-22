import express from "express";
import cors from "cors";
import authRoutes from "./module/auth/route.js";
import userRoutes from "./module/user/route.js";
import doctorRoutes from "./module/doctor/route.js";
import appointmentRoutes from "./module/appointment/route.js";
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
app.use("/api/users", userRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/appointments", appointmentRoutes);

export default app;
