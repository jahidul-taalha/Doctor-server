import "dotenv/config";
import app from "./src/app.js";
import { connectDB } from "./src/config/db.js";
import { ensureUserEmailIndex } from "./src/module/auth/model.js";

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();
  await ensureUserEmailIndex();

  app.listen(PORT, () => {
    console.log(`MediBridge server running on port ${PORT}`);
  });
};

startServer();