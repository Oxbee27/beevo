import { z } from "zod";

const templateParameterSchema = z.object({
  type: z.literal("text"),
  text: z.string().trim().min(1).max(1024),
}).strict();

const templateComponentSchema = z.object({
  type: z.literal("body"),
  parameters: z.array(templateParameterSchema).max(20),
}).strict();

export const followUpMessageIdSchema = z.coerce.number().int().positive();

export const scheduleFollowUpMessageSchema = z
  .object({
    channel: z.enum(["email", "sms", "whatsapp"]),
    subject: z.string().trim().min(1).max(200).optional(),
    body: z.string().trim().max(10000).default(""),
    templateKey: z.string().trim().min(1).max(250).optional(),
    whatsappCategory: z.enum(["marketing", "utility", "authentication"]).optional(),
    templateComponents: z.array(templateComponentSchema).max(1).optional().default([]),
    scheduledFor: z.string().datetime({ offset: true }),
    idempotencyKey: z.string().trim().min(8).max(150).optional(),
  })
  .strict()
  .superRefine((data, context) => {
    if (data.channel === "email" && !data.subject) {
      context.addIssue({
        code: "custom",
        path: ["subject"],
        message: "A subject is required for email messages.",
      });
    }

    if (data.channel !== "email" && data.subject !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["subject"],
        message: "A subject is only supported for email messages.",
      });
    }

    if (data.channel === "whatsapp") {
      if (!data.templateKey || !/^[a-z0-9_]+$/.test(data.templateKey)) {
        context.addIssue({
          code: "custom",
          path: ["templateKey"],
          message: "Enter a valid approved WhatsApp template name.",
        });
      }
      if (!data.whatsappCategory) {
        context.addIssue({
          code: "custom",
          path: ["whatsappCategory"],
          message: "Choose the approved WhatsApp template category.",
        });
      }
    } else {
      if (!data.body) {
        context.addIssue({
          code: "custom",
          path: ["body"],
          message: "Enter a message before scheduling.",
        });
      }
      if (
        data.templateKey !== undefined ||
        data.whatsappCategory !== undefined ||
        data.templateComponents.length > 0
      ) {
        context.addIssue({
          code: "custom",
          path: ["templateKey"],
          message: "WhatsApp template fields are only supported for WhatsApp messages.",
        });
      }
    }
  });
