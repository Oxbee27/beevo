import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const { databaseQuery, databaseConnect } = vi.hoisted(() => ({
  databaseQuery: vi.fn(),
  databaseConnect: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { query: databaseQuery, connect: databaseConnect },
}));

import app from "../src/app.js";

const secret = "beevo-business-settings-test-secret";

function token() {
  return jwt.sign({
    sub: "7",
    businessId: "7",
    role: "owner",
    tokenVersion: 0,
  }, secret, { expiresIn: "5m", algorithm: "HS256" });
}

const profile = {
  email_sender_name: "Beevo Store",
  email_sender_address: "hello@example.com",
  email_reply_to: "support@example.com",
  email_status: "pending",
  sms_sender_id: "STORE123",
  sms_inbound_number: null,
  sms_status: "pending",
  whatsapp_business_account_id: null,
  whatsapp_phone_number_id: null,
  whatsapp_display_number: null,
  whatsapp_status: "not_configured",
};

function mockAuthentication() {
  databaseQuery.mockImplementation(async (sql) => {
    if (sql.includes("token_version")) {
      return {
        rowCount: 1,
        rows: [{
          id: "7",
          business_id: "7",
          role: "owner",
          is_active: true,
          token_version: 0,
        }],
      };
    }
    if (sql.includes("SELECT role")) {
      return { rowCount: 1, rows: [{ role: "owner" }] };
    }
    throw new Error(`Unexpected authentication query: ${sql}`);
  });
}

function mockClientQuery({ conflict = false, currentNumber = null } = {}) {
  return vi.fn(async (sql, values = []) => {
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) {
      return { rowCount: 0, rows: [] };
    }

    if (sql.includes("FROM business_communication_profiles")) {
      return {
        rowCount: 1,
        rows: [{ ...profile, sms_inbound_number: currentNumber }],
      };
    }

    if (sql.includes("INSERT INTO business_communication_profiles")) {
      return {
        rowCount: 1,
        rows: [{
          ...profile,
          sms_inbound_number: values[EDITABLE_FIELDS_INDEX()],
        }],
      };
    }

    if (sql.includes("FROM business_communication_channels")) {
      return conflict
        ? { rowCount: 1, rows: [{ business_id: "8" }] }
        : { rowCount: 0, rows: [] };
    }

    if (sql.includes("UPDATE business_communication_channels")) {
      return { rowCount: 1, rows: [] };
    }

    if (sql.includes("INSERT INTO business_communication_channels")) {
      return { rowCount: 1, rows: [{ id: "93" }] };
    }

    throw new Error(`Unexpected transaction query: ${sql}`);
  });
}

// The profile upsert values follow EDITABLE_NAMES order:
// email sender name, email sender address, email reply-to,
// sms sender ID, sms inbound number, WhatsApp account ID,
// WhatsApp phone ID, WhatsApp display number, sms status.
function EDITABLE_FIELDS_INDEX() {
  return 5;
}

describe("Termii inbound SMS settings", () => {
  beforeEach(() => {
    process.env.JWT_SECRET = secret;
    vi.clearAllMocks();
    mockAuthentication();
  });

  it("rejects an invalid receiving number before opening a transaction", async () => {
    const response = await request(app)
      .patch("/communications/business-settings")
      .set("Authorization", `Bearer ${token()}`)
      .send({ sms_inbound_number: "08012345678" });

    expect(response.status).toBe(400);
    expect(databaseConnect).not.toHaveBeenCalled();
  });

  it("registers a valid receiving number", async () => {
    const clientQuery = mockClientQuery();
    const release = vi.fn();
    databaseConnect.mockResolvedValue({ query: clientQuery, release });

    const response = await request(app)
      .patch("/communications/business-settings")
      .set("Authorization", `Bearer ${token()}`)
      .send({ sms_inbound_number: "+2348012345678" });

    expect(response.status).toBe(200);
    expect(response.body.data.sms_inbound_number).toBe("+2348012345678");
    expect(clientQuery).toHaveBeenCalledWith("COMMIT");
    expect(clientQuery.mock.calls.some(([sql]) =>
      sql.includes("INSERT INTO business_communication_channels")
    )).toBe(true);
    expect(release).toHaveBeenCalledOnce();
  });

  it("clears the receiving number without inserting a replacement", async () => {
    const clientQuery = mockClientQuery({
      currentNumber: "+2348012345678",
    });
    const release = vi.fn();
    databaseConnect.mockResolvedValue({ query: clientQuery, release });

    const response = await request(app)
      .patch("/communications/business-settings")
      .set("Authorization", `Bearer ${token()}`)
      .send({ sms_inbound_number: null });

    expect(response.status).toBe(200);
    expect(response.body.data.sms_inbound_number).toBeNull();
    expect(clientQuery.mock.calls.some(([sql]) =>
      sql.includes("UPDATE business_communication_channels")
    )).toBe(true);
    expect(clientQuery.mock.calls.some(([sql]) =>
      sql.includes("INSERT INTO business_communication_channels")
    )).toBe(false);
    expect(clientQuery).toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });

  it("rejects a receiving number assigned to another business", async () => {
    const clientQuery = mockClientQuery({ conflict: true });
    const release = vi.fn();
    databaseConnect.mockResolvedValue({ query: clientQuery, release });

    const response = await request(app)
      .patch("/communications/business-settings")
      .set("Authorization", `Bearer ${token()}`)
      .send({ sms_inbound_number: "+2348012345678" });

    expect(response.status).toBe(409);
    expect(clientQuery).toHaveBeenCalledWith("ROLLBACK");
    expect(clientQuery.mock.calls.some(([sql]) =>
      sql.includes("UPDATE business_communication_channels")
    )).toBe(false);
    expect(release).toHaveBeenCalledOnce();
  });
});
