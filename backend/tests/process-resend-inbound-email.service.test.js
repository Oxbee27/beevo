import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  query,
  processBusinessGmailInboundMessage,
} = vi.hoisted(() => ({
  query: vi.fn(),
  processBusinessGmailInboundMessage: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { query },
}));

vi.mock("../src/services/process-business-gmail-inbound-message.service.js", () => ({
  processBusinessGmailInboundMessage,
}));

import { processResendInboundEmail } from "../src/services/process-resend-inbound-email.service.js";

function createResendClient({
  data = {
    from: "Jane Customer <jane@example.com>",
    to: ["sales@business.example"],
    cc: ["copy@example.com"],
    subject: "Product enquiry",
    text: "I would like to know your prices.",
    html: "<p>I would like to know your prices.</p>",
    created_at: "2026-12-03T09:00:00.000Z",
    message_id: "<provider-message-101>",
  },
  error = null,
} = {}) {
  return {
    emails: {
      receiving: {
        get: vi.fn().mockResolvedValue({ data, error }),
      },
    },
  };
}

describe("Resend inbound email processing", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    query.mockResolvedValue({
      rowCount: 1,
      rows: [{
        id: "12",
        business_id: "7",
        address: "sales@business.example",
      }],
    });

    processBusinessGmailInboundMessage.mockResolvedValue({
      processed: true,
      stored: true,
      conversationId: "201",
      messageId: "301",
    });
  });

  it("retrieves the email and sends it through the shared conversation processor", async () => {
    const resendClient = createResendClient();

    const result = await processResendInboundEmail({
      providerEmailId: "resend-inbound-101",
      resendClient,
    });

    expect(resendClient.emails.receiving.get)
      .toHaveBeenCalledWith("resend-inbound-101");

    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][1]).toEqual([
      ["sales@business.example"],
    ]);

    expect(processBusinessGmailInboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: "7",
        channelConnectionId: "12",
        senderEmail: "jane@example.com",
        senderDisplayName: "Jane Customer",
        providerMessageId: "resend-inbound-101",
        subject: "Product enquiry",
        body: "I would like to know your prices.",
        messageType: "text",
        provider: "resend",
        metadata: expect.objectContaining({
          provider: "resend",
          providerEmailId: "resend-inbound-101",
          providerMessageId: "<provider-message-101>",
          recipients: ["sales@business.example"],
          cc: ["copy@example.com"],
        }),
      }),
    );

    expect(result).toEqual({
      status: "received",
      processed: true,
      stored: true,
      conversationId: "201",
      messageId: "301",
    });
  });

  it("returns unmatched when no active Resend channel owns the recipient", async () => {
    query.mockResolvedValue({ rowCount: 0, rows: [] });

    const result = await processResendInboundEmail({
      providerEmailId: "resend-inbound-102",
      resendClient: createResendClient(),
    });

    expect(result).toEqual({
      status: "unmatched",
      reason: "no_matching_business",
    });

    expect(processBusinessGmailInboundMessage).not.toHaveBeenCalled();
  });

  it("uses HTML content when plain text is unavailable", async () => {
    const resendClient = createResendClient({
      data: {
        from: "jane@example.com",
        to: "sales@business.example",
        subject: "HTML enquiry",
        text: "",
        html: "<p>Hello &amp; welcome</p><p>How much?</p>",
        created_at: "2026-12-03T09:00:00.000Z",
      },
    });

    await processResendInboundEmail({
      providerEmailId: "resend-inbound-103",
      resendClient,
    });

    expect(processBusinessGmailInboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        body: "Hello & welcome\n How much?",
        messageType: "text",
      }),
    );
  });

  it("does not store an email when Resend retrieval fails", async () => {
    const resendClient = createResendClient({
      data: null,
      error: { message: "Unable to retrieve email" },
    });

    await expect(processResendInboundEmail({
      providerEmailId: "resend-inbound-104",
      resendClient,
    })).rejects.toThrow("Unable to retrieve email");

    expect(query).not.toHaveBeenCalled();
    expect(processBusinessGmailInboundMessage).not.toHaveBeenCalled();
  });

  it("rejects an invalid received email ID", async () => {
    await expect(processResendInboundEmail({
      providerEmailId: " ",
      resendClient: createResendClient(),
    })).rejects.toThrow("A valid Resend received email ID is required.");

    expect(query).not.toHaveBeenCalled();
  });

  it("preserves pending-review results from the shared conversation processor", async () => {
    processBusinessGmailInboundMessage.mockResolvedValue({
      processed: true,
      stored: false,
      pending: true,
      reason: "pending_review",
      conversationId: "202",
    });

    const result = await processResendInboundEmail({
      providerEmailId: "resend-inbound-105",
      resendClient: createResendClient(),
    });

    expect(result).toEqual({
      status: "pending_review",
      processed: true,
      stored: false,
      pending: true,
      reason: "pending_review",
      conversationId: "202",
    });
  });
});
