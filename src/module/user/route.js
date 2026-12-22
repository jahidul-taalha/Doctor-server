import express from "express";
import {
  getAllUsersController,
  getUserDetails,
  updateOwnProfile,
  updateUserRole,
  blockUser,
  unblockUser,
} from "./controller.js";
import { verifyToken } from "../../middleware/verifyToken.js";
import { verifyRole } from "../../middleware/verifyRole.js";

const router = express.Router();

router.get("/", verifyToken, verifyRole("admin"), getAllUsersController);
router.put("/profile", verifyToken, updateOwnProfile);

router.get("/:id", verifyToken, getUserDetails);
router.patch("/:id/role", verifyToken, verifyRole("admin"), updateUserRole);
router.patch("/:id/block", verifyToken, verifyRole("admin"), blockUser);
router.patch("/:id/unblock", verifyToken, verifyRole("admin"), unblockUser);

export default router;
