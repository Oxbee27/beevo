import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  databaseQuery,
  resendCreate,
  resendGet,
  resendVerify,
} = vi.hoisted(() => ({
  databaseQuery: vi.fn(),
  resendCreate: vi.fn(),
  resendGet: vi.fn(),
  resendVerify: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { query: databaseQuery },
}));

vi.mock("resend", () => ({
  Resend: class {
    constructor() {
      this.domains = {
        create: resendCreate,
        get: resendGet,
        verify: resendVerify,
      };
    }
  },
}));

import {
  createBusinessEmailDomainController,
  getBusinessEmailDomainController,
  verifyBusinessEmailDomainController,
} from "../src/controllers/business-email-domain.controller.js";

const businessId = "7";

function createResponse() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
}

function createRequest() {
  return { user: { businessId } };
}

const senderProfile = {
  email_sender_name: "Beevo Store",
  email_sender_address: "hello@Example.com",
  email_resend_domain_id: null,
};

const dnsRecords = [
  {
    record: "SPF",
    name: "send",
    type: "TXT",
    value: "v=spf1 include:resend.com",
    ttl: "Auto",
    status: "not_started",
    internal_field: "must not be saved",
  },
];

describe("Beevo business email domain controllers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESEND_API_KEY = "test-resend-key";
  });

  it("creates a Resend domain and persists its DNS records", async () => {
    databaseQuery
      .mockResolvedValueOnce({
        rows: [senderProfile],
      })
      .mockResolvedValueOnce({
        rows: [{
          email_domain: "example.com",
          email_domain_records: [{
            record: "SPF",
            name: "send",
            type: "TXT",
            value: "v=spf1 include:resend.com",
            ttl: "Auto",
            status: "not_started",
          }],
          email_domain_provider_status: "not_started",
          email_status: "pending",
        }],
      });

    resendCreate.mockResolvedValue({
      data: {
        id: "domain-123",
        status: "not_started",
        records: dnsRecords,
      },
    });

    const req = createRequest();
    const res = createResponse();

    await createBusinessEmailDomainController(req, res);

    expect(resendCreate).toHaveBeenCalledWith({
      name: "example.com",
    });

    expect(databaseQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("UPDATE business_communication_profiles"),
      [
        businessId,
        "domain-123",
        "example.com",
        expect.any(String),
        "not_started",
        "pending",
      ],
    );

    const savedRecords = JSON.parse(
      databaseQuery.mock.calls[1][1][3],
    );

    expect(savedRecords).toHaveLength(1);
    expect(savedRecords[0]).not.toHaveProperty("internal_field");

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: true,
      data: expect.objectContaining({
        email_domain: "example.com",
        email_status: "pending",
      }),
    }));
  });

  it("rejects domain creation when sender details are missing", async () => {
    databaseQuery.mockResolvedValueOnce({ rows: [{
      ...senderProfile,
      email_sender_address: null,
    }] });

    const res = createResponse();

    await createBusinessEmailDomainController(createRequest(), res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(resendCreate).not.toHaveBeenCalled();
    expect(databaseQuery).toHaveBeenCalledTimes(1);
  });

  it("rejects creating a second domain for the same business", async () => {
    databaseQuery.mockResolvedValueOnce({ rows: [{
      ...senderProfile,
      email_resend_domain_id: "existing-domain",
    }] });

    const res = createResponse();

    await createBusinessEmailDomainController(createRequest(), res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(resendCreate).not.toHaveBeenCalled();
  });

  it("returns an empty domain state when no domain is registered", async () => {
    databaseQuery.mockResolvedValueOnce({
      rows: [{ email_status: "not_configured" }],
    });

    const res = createResponse();

    await getBusinessEmailDomainController(createRequest(), res);

    expect(databaseQuery).toHaveBeenCalledWith(
      expect.stringContaining("FROM business_communication_profiles"),
      [businessId],
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: {
        email_domain: null,
        email_domain_records: [],
        email_domain_provider_status: null,
        email_status: "not_configured",
      },
    });

    expect(resendGet).not.toHaveBeenCalled();
  });

  it("refreshes and persists the provider's verified domain status", async () => {
    databaseQuery
      .mockResolvedValueOnce({
        rows: [{
          email_resend_domain_id: "domain-123",
          email_domain: "example.com",
        }],
      })
      .mockResolvedValueOnce({
        rows: [{
          email_domain: "example.com",
          email_domain_records: [],
          email_domain_provider_status: "verified",
          email_status: "verified",
        }],
      });

    resendGet.mockResolvedValue({
      data: {
        id: "domain-123",
        status: "verified",
        records: [],
      },
    });

    const res = createResponse();

    await getBusinessEmailDomainController(createRequest(), res);

    expect(resendGet).toHaveBeenCalledWith("domain-123");
    expect(databaseQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("UPDATE business_communication_profiles"),
      expect.arrayContaining([
        businessId,
        "domain-123",
        "example.com",
        "[]",
        "verified",
        "verified",
      ]),
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      data: expect.objectContaining({
        email_domain: "example.com",
        email_status: "verified",
      }),
    });
  });

  it("requests verification and refreshes the domain status", async () => {
    databaseQuery
      .mockResolvedValueOnce({
        rows: [{
          email_resend_domain_id: "domain-123",
          email_domain: "example.com",
        }],
      })
      .mockResolvedValueOnce({
        rows: [{
          email_domain: "example.com",
          email_domain_records: [],
          email_domain_provider_status: "verified",
          email_status: "verified",
        }],
      });

    resendVerify.mockResolvedValue({ data: { id: "domain-123" } });
    resendGet.mockResolvedValue({
      data: {
        id: "domain-123",
        status: "verified",
        records: [],
      },
    });

    const res = createResponse();

    await verifyBusinessEmailDomainController(createRequest(), res);

    expect(resendVerify).toHaveBeenCalledWith("domain-123");
    expect(resendGet).toHaveBeenCalledWith("domain-123");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: true,
      message: "Your email domain is verified.",
    }));
  });

  it("returns 404 when verification is requested before domain creation", async () => {
    databaseQuery.mockResolvedValueOnce({ rows: [] });

    const res = createResponse();

    await verifyBusinessEmailDomainController(createRequest(), res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(resendVerify).not.toHaveBeenCalled();
  });

  it("returns a provider error when Resend cannot create the domain", async () => {
    databaseQuery.mockResolvedValueOnce({
      rows: [senderProfile],
    });

    resendCreate.mockResolvedValue({
      error: { message: "Domain creation failed" },
    });

    const res = createResponse();

    await createBusinessEmailDomainController(createRequest(), res);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(databaseQuery).toHaveBeenCalledTimes(1);
  });
});
