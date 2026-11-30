import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { requirePlatformAdmin } from "../middleware/require-platform-admin.middleware.js";
import { getPlatformOverviewController } from "../controllers/platform-admin.controller.js";

const router = Router();

router.use(authenticateToken);
router.use(requirePlatformAdmin);

router.get("/overview", getPlatformOverviewController);

export default router;
