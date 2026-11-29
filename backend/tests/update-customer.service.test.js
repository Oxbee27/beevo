import { beforeEach, describe, expect, it, vi } from "vitest";

const { poolConnect, query, release } = vi.hoisted(() => ({
  poolConnect: vi.fn(),
  query: vi.fn(),
  release: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: {
    connect: poolConnect,
  },
}));

import { updateCustomer } from "../src/services/update-customer.service.js";

const existingCustomer = {
  id: "customer-1",
  email: "old@example.com",
  phone: "+2348011111111",
};

const updatedCustomer = {
  id: "customer-1",
  business_id: "business-1",
  name: "Test Customer",
  email: "new@example.com",
  phone: "+2348022222222",
  notes: null,
};

function configureDatabase({
  customer = existingCustomer,
  updated = updatedCustomer,
} = {}) {
  query.mockImplementation(async (sql) => {
    const statement = sql.trim().toUpperCase();

    if (statement.startsWith("SELECT")) {
      return { rows: customer ? [customer] : [] };
    }

    if (statement.startsWith("UPDATE CUSTOMERS")) {
      return { rows: updated ? [updated] : [] };
    }

    return { rows: [], rowCount: 1 };
  });

  poolConnect.mockResolvedValue({ query, release });
}

describe("updateCustomer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configureDatabase();
  });

  it("updates pending email, SMS and WhatsApp recipients in the same transaction", async () => {
    const result = await updateCustomer("business-1", "customer-1", {
      email: "new@example.com",
      phone: "+2348022222222",
    });

    expect(result).toEqual(updatedCustomer);

    const messageUpdates = query.mock.calls.filter(([sql]) =>
      sql.includes("UPDATE follow_up_messages")
    );

    expect(messageUpdates).toHaveLength(2);

    expect(messageUpdates[0][0]).toContain("channel = 'email'");
    expect(messageUpdates[0][0]).toContain("status = 'pending'");
    expect(messageUpdates[0][1]).toEqual([
      "business-1",
      "customer-1",
      "new@example.com",
    ]);

    expect(messageUpdates[1][0]).toContain(
      "channel IN ('sms', 'whatsapp')"
    );
    expect(messageUpdates[1][0]).toContain("status = 'pending'");
    expect(messageUpdates[1][1]).toEqual([
      "business-1",
      "customer-1",
      "+2348022222222",
    ]);

    expect(query).toHaveBeenCalledWith("BEGIN");
    expect(query).toHaveBeenCalledWith("COMMIT");
    expect(query).not.toHaveBeenCalledWith("ROLLBACK");
    expect(release).toHaveBeenCalledOnce();
  });

  it("cancels pending messages when the corresponding contact is cleared", async () => {
    const clearedCustomer = {
      ...updatedCustomer,
      email: null,
      phone: null,
    };

    configureDatabase({ updated: clearedCustomer });

    await updateCustomer("business-1", "customer-1", {
      email: "",
      phone: "",
    });

    const messageUpdates = query.mock.calls.filter(([sql]) =>
      sql.includes("UPDATE follow_up_messages")
    );

    expect(messageUpdates).toHaveLength(2);

    for (const [sql, params] of messageUpdates) {
      expect(sql).toContain("status = 'cancelled'");
      expect(sql).toContain("status = 'pending'");
      expect(sql).toContain("business_id = $1");
      expect(sql).toContain("customer_id = $2");
      expect(params).toEqual(["business-1", "customer-1"]);
    }
  });

  it("does not change scheduled-message recipients when contact details are unchanged", async () => {
    const sameContact = {
      ...updatedCustomer,
      email: existingCustomer.email,
      phone: existingCustomer.phone,
    };

    configureDatabase({ updated: sameContact });

    await updateCustomer("business-1", "customer-1", {
      name: "Test Customer",
    });

    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes("UPDATE follow_up_messages")
      )
    ).toBe(false);
  });

  it("returns null without updating anything when the customer is not found", async () => {
    configureDatabase({ customer: null });

    const result = await updateCustomer(
      "business-1",
      "missing-customer",
      { email: "new@example.com" }
    );

    expect(result).toBeNull();
    expect(query).toHaveBeenCalledWith("COMMIT");
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes("UPDATE customers")
      )
    ).toBe(false);
    expect(
      query.mock.calls.some(([sql]) =>
        sql.includes("UPDATE follow_up_messages")
      )
    ).toBe(false);
  });

  it("rolls back and releases the connection if an update fails", async () => {
    query.mockImplementation(async (sql) => {
      if (sql.includes("UPDATE customers")) {
        throw new Error("Database update failed");
      }

      if (sql.trim() === "ROLLBACK") {
        return { rows: [] };
      }

      if (sql.trim() === "BEGIN") {
        return { rows: [] };
      }

      if (sql.includes("SELECT")) {
        return { rows: [existingCustomer] };
      }

      return { rows: [] };
    });

    await expect(
      updateCustomer("business-1", "customer-1", {
        email: "new@example.com",
      })
    ).rejects.toThrow("Database update failed");

    expect(query).toHaveBeenCalledWith("ROLLBACK");
    expect(release).toHaveBeenCalledOnce();
  });
});
