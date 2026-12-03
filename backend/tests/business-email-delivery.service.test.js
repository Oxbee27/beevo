import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  sendBusinessGmailEmail: vi.fn(),
  sendFollowUpEmail: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { query: mocks.query },
}));

vi.mock("../src/services/business-gmail-connection.service.js", () => ({
  sendBusinessGmailEmail: mocks.sendBusinessGmailEmail,
}));

vi.mock("../src/utils/send-follow-up-email.js", () => ({
  sendFollowUpEmail: mocks.sendFollowUpEmail,
}));

import { sendBusinessEmail } from "../src/services/business-email-delivery.service.js";

describe("business email provider selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sendBusinessGmailEmail.mockResolvedValue({
      provider: "gmail",
      providerMessageId: "gmail-message-1",
    });
    mocks.sendFollowUpEmail.mockResolvedValue({
      provider: "resend",
      providerMessageId: "resend-message-1",
    });
  });

  it("uses Resend when the business domain is verified", async () => {
    mocks.query.mockResolvedValue({
      rows: [{
        email_sender_name: "Beevo Business",
        email_sender_address: "hello@example.com",
        email_reply_to: "support@example.com",
        email_domain: "example.com",
        email_status: "verified",
      }],
    });

    const result = await sendBusinessEmail({
      businessId: 12,
      to: "customer@example.net",
      subject: "Follow-up",
      body: "Thank you for your enquiry.",
    });

    expect(result.provider).toBe("resend");
    expect(mocks.sendFollowUpEmail).toHaveBeenCalledWith({
      to: "customer@example.net",
      subject: "Follow-up",
      body: "Thank you for your enquiry.",
      senderName: "Beevo Business",
      senderAddress: "hello@example.com",
      replyTo: "support@example.com",
    });
    expect(mocks.sendBusinessGmailEmail).not.toHaveBeenCalled();
  });

  it("keeps Gmail as the fallback when the Resend domain is not verified", async () => {
    mocks.query.mockResolvedValue({
      rows: [{
        email_sender_name: "Beevo Business",
        email_sender_address: "hello@example.com",
        email_reply_to: null,
        email_domain: "example.com",
        email_status: "pending",
      }],
    });

    const result = await sendBusinessEmail({
      businessId: 12,
      to: "customer@example.net",
      subject: "Follow-up",
      body: "Thank you.",
    });

    expect(result.provider).toBe("gmail");
    expect(mocks.sendBusinessGmailEmail).toHaveBeenCalledWith({
      businessId: 12,
      to: "customer@example.net",
      subject: "Follow-up",
      body: "Thank you.",
    });
    expect(mocks.sendFollowUpEmail).not.toHaveBeenCalled();
  });

  it("rejects a sender address outside the verified domain", async () => {
    mocks.query.mockResolvedValue({
      rows: [{
        email_sender_name: "Beevo Business",
        email_sender_address: "hello@another.com",
        email_reply_to: null,
        email_domain: "example.com",
        email_status: "verified",
      }],
    });

    await expect(sendBusinessEmail({
      businessId: 12,
      to: "customer@example.net",
      subject: "Follow-up",
      body: "Thank you.",
    })).rejects.toMatchObject({ deliveryOutcome: "rejected" });

    expect(mocks.sendFollowUpEmail).not.toHaveBeenCalled();
    expect(mocks.sendBusinessGmailEmail).not.toHaveBeenCalled();
  });
});
