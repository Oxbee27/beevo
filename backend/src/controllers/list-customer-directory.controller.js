import { listCustomerDirectory } from "../services/list-customer-directory.service.js";

export async function listCustomerDirectoryController(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 25)
    );
    const search = String(req.query.search || "").trim().slice(0, 150);

    const directory = await listCustomerDirectory(req.user.businessId, {
      page,
      limit,
      search,
    });

    return res.status(200).json({
      success: true,
      ...directory,
      data: { customers: directory.customers },
    });
  } catch (error) {
    next(error);
  }
}
