import { Router } from "express";
import { requireOwner } from "../middleware/require-owner.middleware.js";
import {
  getBusinessCommunicationSettingsController,
  updateBusinessCommunicationSettingsController,
} from "../controllers/business-communication-settings.controller.js";
import {
  getWhatsAppConnectionController,
  disconnectWhatsAppController,
} from "../controllers/whatsapp-connection.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import {
  getBusinessEmailDomainController,
  createBusinessEmailDomainController,
  verifyBusinessEmailDomainController,
} from "../controllers/business-email-domain.controller.js";
import { createMetaEmbeddedSignupStateController } from "../controllers/meta-embedded-signup.controller.js";
import {
  completeMetaWhatsAppEmbeddedSignupController,
} from "../controllers/meta-whatsapp-embedded-signup.controller.js";
import { requirePermission } from "../middleware/require-permission.middleware.js";
import {
  createBusinessGmailAuthorizationController,
  getBusinessGmailConnectionController,
  disconnectBusinessGmailController,
} from "../controllers/business-gmail-connection.controller.js";
import {
  getBusinessResendInboxController,
  connectBusinessResendInboxController,
} from "../controllers/business-resend-inbox.controller.js";


import {
  getCommunicationChannelsController,
  getCommunicationsMessageController,
  getCommunicationsOverviewController,
  listCommunicationsMessagesController,
  retryCommunicationsMessageController,
} from "../controllers/communications.controller.js";

import {
  cancelFollowUpMessageController,
} from "../controllers/follow-up-messages.controller.js";

const router = Router();

router.use(authenticateToken);

router.get(
  "/business-settings",
  requireOwner,
  getBusinessCommunicationSettingsController,
);

router.patch(
  "/business-settings",
  requireOwner,
  updateBusinessCommunicationSettingsController,
);

router.get(
  "/gmail-connection",
  requireOwner,
  getBusinessGmailConnectionController,
);

router.post(
  "/gmail-connection",
  requireOwner,
  createBusinessGmailAuthorizationController,
);

router.delete(
  "/gmail-connection",
  requireOwner,
  disconnectBusinessGmailController,
);

router.get(
  "/resend-inbox",
  requireOwner,
  getBusinessResendInboxController,
);

router.post(
  "/resend-inbox",
  requireOwner,
  connectBusinessResendInboxController,
);

router.get(
  "/email-domain",
  requireOwner,
  getBusinessEmailDomainController,
);

router.post(
  "/email-domain",
  requireOwner,
  createBusinessEmailDomainController,
);

router.post(
  "/email-domain/verify",
  requireOwner,
  verifyBusinessEmailDomainController,
);



// WhatsApp account management is restricted to the business owner.
router.get(
  "/whatsapp-connection",
  requireOwner,
  getWhatsAppConnectionController,
);

router.delete(
  "/whatsapp-connection",
  requireOwner,
  disconnectWhatsAppController,
);

router.post(
  "/whatsapp-embedded-signup/state",
  requireOwner,
  createMetaEmbeddedSignupStateController,
);

router.post(
  "/whatsapp-embedded-signup/complete",
  requireOwner,
  completeMetaWhatsAppEmbeddedSignupController,
);

router.get(
  "/channels",
  requirePermission("communications.view"),
  getCommunicationChannelsController,
);

router.get(
  "/overview",
  requirePermission("communications.view"),
  getCommunicationsOverviewController,
);

router.get(
  "/messages",
  requirePermission("communications.view"),
  listCommunicationsMessagesController,
);

router.get(
  "/messages/:id",
  requirePermission("communications.view"),
  getCommunicationsMessageController,
);

router.patch(
  "/messages/:id/cancel",
  requirePermission("communications.edit"),
  (req, res, next) => {
    req.params.messageId = req.params.id;
    return cancelFollowUpMessageController(req, res, next);
  },
);

router.post(
  "/messages/:id/retry",
  requirePermission("communications.edit"),
  retryCommunicationsMessageController,
);

export default router;
