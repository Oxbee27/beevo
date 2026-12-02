import { composeBusinessEmail } from "../services/compose-business-email.service.js";

export async function composeBusinessEmailController(req, res) {
  try {
    const result = await composeBusinessEmail({
      businessId: req.user.businessId,
      userId: req.user.id,
      customerId: req.body?.customerId,
      subject: req.body?.subject,
      body: req.body?.body,
      idempotencyKey: req.body?.idempotencyKey,
    });

    return res.status(202).json({
      success: true,
      message: "Email added to the delivery queue.",
      data: result,
    });
  } catch (error) {
    const status = Number.isInteger(error.status)
      ? error.status
      : Number.isInteger(error.statusCode)
        ? error.statusCode
        : 500;

    return res.status(status).json({
      success: false,
      message: status === 500
        ? "We couldn't queue this email. Please try again."
        : error.message,
    });
  }
}
