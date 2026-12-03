import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock, sendReplyMock, state } = vi.hoisted(() => ({
  queryMock: vi.fn(),
  sendReplyMock: vi.fn(),
  state: { provider: "resend", channelAvailable: true },
}));

vi.mock("../src/config/database.js", () => ({
  default: { query: queryMock },
}));

vi.mock("../src/services/send-business-conversation-reply.service.js", () => ({
  sendBusinessConversationReply: sendReplyMock,
}));

import { composeBusinessEmail } from "../src/services/compose-business-email.service.js";

describe("composeBusinessEmail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.provider = "resend";
    state.channelAvailable = true;

    queryMock.mockImplementation(async (sql) => {
      if (sql.includes("FROM customers")) {
        return {
          rowCount: 1,
          rows: [{ id: 12, name: "Customer", email: "CUSTOMER@example.com" }],
        };
      }

      if (sql.includes("FROM business_communication_channels")) {
        return {
          rowCount: state.channelAvailable ? 1 : 0,
          rows: state.channelAvailable ? [{ id: state.provider === "resend" ? 21 : 22 }] : [],
        };
      }

      if (sql.includes("FROM customer_communication_preferences")) {
        return { rowCount: 1, rows: [{ consent_status: "granted" }] };
      }

      if (sql.includes("FROM business_conversations")) {
        return { rowCount: 0, rows: [] };
      }

      if (sql.includes("INSERT INTO business_conversations")) {
        return { rowCount: 1, rows: [{ id: 101 }] };
      }

      return { rowCount: 0, rows: [] };
    });

    sendReplyMock.mockResolvedValue({ queued: true });
  });

  const input = {
    businessId: 1,
    customerId: 12,
    userId: 7,
    subject: "  Follow up  ",
    body: "  Hello there  ",
    idempotencyKey: "request-123",
  };

  it("queues an email using the verified Resend channel", async () => {
    state.provider = "resend";

    const result = await composeBusinessEmail(input);

    const channelQuery = queryMock.mock.calls.find(([sql]) =>
      sql.includes("FROM business_communication_channels"),
    )[0];

    expect(channelQuery).toContain("channel.provider = 'resend'");
    expect(channelQuery).toContain("profile.email_status = 'verified'");
    expect(result).toEqual({
      conversationId: 101,
      recipient: "customer@example.com",
      subject: "Follow up",
      queued: true,
    });
    expect(sendReplyMock).toHaveBeenCalledWith({
      businessId: 1,
      conversationId: 101,
      userId: 7,
      subject: "Follow up",
      body: "Hello there",
      idempotencyKey: "request-123",
    });
  });

  it("supports Gmail when no verified Resend domain is available", async () => {
    state.provider = "google_gmail";

    await expect(composeBusinessEmail(input)).resolves.toMatchObject({
      conversationId: 101,
      recipient: "customer@example.com",
      queued: true,
    });

    const channelQuery = queryMock.mock.calls.find(([sql]) =>
      sql.includes("FROM business_communication_channels"),
    )[0];

    expect(channelQuery).toContain("channel.provider = 'google_gmail'");
    expect(channelQuery).toContain("COALESCE(profile.email_status, '') <> 'verified'");
    expect(sendReplyMock).toHaveBeenCalledOnce();
  });

  it("rejects sending when no eligible email channel is connected", async () => {
    state.channelAvailable = false;

    await expect(composeBusinessEmail(input)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("Connect Gmail or verify your business email domain"),
    });

    expect(sendReplyMock).not.toHaveBeenCalled();
  });
});
