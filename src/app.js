import express from "express";
import cors from "cors";
import authRoutes from "./module/auth/route.js";
import userRoutes from "./module/user/route.js";
import doctorRoutes from "./module/doctor/route.js";
import appointmentRoutes from "./module/appointment/route.js";
import paymentRoutes from "./module/payment/route.js";
import statsRoutes from "./module/stats/route.js";
import { stripeWebhookHandler } from "./module/payment/controller.js";
import { getAllowedOrigins, verifyOrigin } from "./middleware/verifyOrigin.js";

const app = express();

// Render/Vercel-style deployments run behind a reverse proxy. Needed for secure cookies.
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use(cors({
  origin: (origin, callback) => {
    const allowedOrigins = getAllowedOrigins();

    return callback(null, !origin || allowedOrigins.includes(origin));
  },
  credentials: true
}));

// Stripe webhook must receive the raw request body for signature verification.
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), stripeWebhookHandler);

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
app.use("/api/payments", paymentRoutes);
app.use("/api/stats", statsRoutes);

export default app;
