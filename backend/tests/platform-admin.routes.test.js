import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const { databaseQuery } = vi.hoisted(() => ({
  databaseQuery: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: {
    query: databaseQuery,
  },
}));

import app from "../src/app.js";

const testSecret = "beevo-platform-admin-test-secret";

function createToken(userId = "7", businessId = "8") {
  return jwt.sign(
    {
      sub: userId,
      businessId,
      role: "owner",
      tokenVersion: 0,
    },
    testSecret,
    { expiresIn: "5m", algorithm: "HS256" },
  );
}

describe("Beevo platform administration authorization", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = testSecret;
    vi.clearAllMocks();

    databaseQuery.mockImplementation(async (sql) => {
      if (sql.includes("token_version")) {
        return {
          rowCount: 1,
          rows: [{
            id: "7",
            business_id: "8",
            role: "owner",
            is_active: true,
            token_version: 0,
          }],
        };
      }

      if (sql.includes("FROM platform_admins") &&
          !sql.includes("COUNT(*)")) {
        return {
          rowCount: 0,
          rows: [],
        };
      }

      if (sql.includes("COUNT(*)")) {
        return {
          rowCount: 1,
          rows: [{
            total_businesses: "8",
            active_users: "7",
            platform_administrators: "1",
          }],
        };
      }

      throw new Error("Unexpected database query in platform admin test.");
    });
  });

  it("denies an authenticated business owner without a platform grant", async () => {
    const response = await request(app)
      .get("/platform/overview")
      .set("Authorization", `Bearer ${createToken()}`);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      success: false,
      message: "You do not have permission to access Beevo platform administration.",
    });
    expect(databaseQuery).toHaveBeenCalledTimes(2);
  });

  it("allows a user with an active platform administrator grant", async () => {
    databaseQuery.mockImplementation(async (sql) => {
      if (sql.includes("token_version")) {
        return {
          rowCount: 1,
          rows: [{
            id: "7",
            business_id: "8",
            role: "owner",
            is_active: true,
            token_version: 0,
          }],
        };
      }

      if (sql.includes("FROM platform_admins") &&
          !sql.includes("COUNT(*)")) {
        return {
          rowCount: 1,
          rows: [{ user_id: "7" }],
        };
      }

      if (sql.includes("COUNT(*)")) {
        return {
          rowCount: 1,
          rows: [{
            total_businesses: "8",
            active_users: "7",
            platform_administrators: "1",
          }],
        };
      }

      throw new Error("Unexpected database query in platform admin test.");
    });

    const response = await request(app)
      .get("/platform/overview")
      .set("Authorization", `Bearer ${createToken()}`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        overview: {
          total_businesses: "8",
          active_users: "7",
          platform_administrators: "1",
        },
        administrator: {
          userId: "7",
          platformAdmin: true,
        },
      },
    });
  });

  it("returns the platform financial overview to an active platform administrator", async () => {
    const financialOverview = {
      communication_revenue_kobo: "12500",
      estimated_provider_cost_kobo: "8000",
      estimated_gross_margin_kobo: "4500",
      captured_communications: "12",
      cost_estimate_count: "10",
      unestimated_cost_count: "2",
      outstanding_wallet_balance_kobo: "50000",
      reserved_communication_funds_kobo: "3000",
    };

    databaseQuery.mockImplementation(async (sql) => {
      if (sql.includes("token_version")) {
        return {
          rowCount: 1,
          rows: [{
            id: "7",
            business_id: "8",
            role: "owner",
            is_active: true,
            token_version: 0,
          }],
        };
      }

      if (sql.includes("FROM platform_admins") && !sql.includes("COUNT(*)")) {
        return { rowCount: 1, rows: [{ user_id: "7" }] };
      }

      if (sql.includes("FROM platform_communication_ledger")) {
        return { rowCount: 1, rows: [financialOverview] };
      }

      throw new Error("Unexpected database query in platform financial overview test.");
    });

    const response = await request(app)
      .get("/platform/financial-overview")
      .set("Authorization", `Bearer ${createToken()}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: financialOverview,
    });
  });

});
