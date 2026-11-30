import { beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { query },
}));

import { createCustomer } from "../src/services/create-customer.service.js";

const customerData = {
  name: "Test Customer",
  email: "test@example.com",
  phone: "+2348012345678",
  notes: "Offline entry",
  clientRequestId: "a1b2c3d4-e5f6-4789-8123-123456789abc",
};

const savedCustomer = {
  id: "customer-1",
  business_id: "business-1",
  name: "Test Customer",
  email: "test@example.com",
  phone: "+2348012345678",
  notes: "Offline entry",
};

describe("createCustomer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a customer with its offline request ID", async () => {
    query.mockResolvedValueOnce({ rows: [savedCustomer] });

    const result = await createCustomer("business-1", customerData);

    expect(result).toEqual(savedCustomer);
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain("client_request_id");
    expect(query.mock.calls[0][0]).toContain("ON CONFLICT");
    expect(query.mock.calls[0][1]).toEqual([
      "business-1",
      customerData.name,
      customerData.email,
      customerData.phone,
      customerData.notes,
      customerData.clientRequestId,
    ]);
  });

  it("returns the existing customer when the same request is retried", async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [savedCustomer] });

    const result = await createCustomer("business-1", customerData);

    expect(result).toEqual(savedCustomer);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain("client_request_id");
    expect(query.mock.calls[1][1]).toEqual([
      "business-1",
      customerData.clientRequestId,
    ]);
  });

  it("throws when a conflict occurs but the existing customer cannot be confirmed", async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      createCustomer("business-1", customerData)
    ).rejects.toThrow(
      "We could not confirm the customer save. Please retry."
    );

    expect(query).toHaveBeenCalledTimes(2);
  });

  it("creates a customer without an idempotency key when one is not supplied", async () => {
    query.mockResolvedValueOnce({ rows: [savedCustomer] });

    await createCustomer("business-1", {
      name: "Test Customer",
    });

    expect(query.mock.calls[0][1]).toEqual([
      "business-1",
      "Test Customer",
      null,
      null,
      null,
      null,
    ]);
  });
});
