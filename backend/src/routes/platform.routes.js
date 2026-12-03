import { Router } from "express";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { requirePlatformAdmin } from "../middleware/require-platform-admin.middleware.js";
import {
  getPlatformOverviewController,
  getPlatformFinancialOverviewController,
  getCommunicationPricingController,
  updateCommunicationPricingController,
} from "../controllers/platform-admin.controller.js";

const router = Router();

router.use(authenticateToken);
router.use(requirePlatformAdmin);

router.get("/overview", getPlatformOverviewController);
router.get("/financial-overview", getPlatformFinancialOverviewController);
router.get("/communication-pricing", getCommunicationPricingController);
router.put("/communication-pricing", updateCommunicationPricingController);

export default router;
