import { beforeEach, describe, expect, it, vi } from "vitest";

const { connect } = vi.hoisted(() => ({
  connect: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { connect },
}));

import {
  processBusinessGmailInboundMessage,
} from "../src/services/process-business-gmail-inbound-message.service.js";

function createDatabase({
  classification = "unclassified",
  channelExists = true,
  duplicate = false,
  failInsert = false,
} = {}) {
  const queries = [];

  const client = {
    query: vi.fn(async (sql, values = []) => {
      queries.push({ sql, values });

      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) {
        return { rowCount: 0, rows: [] };
      }

      if (sql.includes("FROM business_communication_channels")) {
        return {
          rowCount: channelExists ? 1 : 0,
          rows: channelExists ? [{ id: 12, business_id: 7 }] : [],
        };
      }

      if (sql.includes("INSERT INTO business_conversations")) {
        return {
          rowCount: 1,
          rows: [{ id: 45, classification_status: classification }],
        };
      }

      if (sql.includes("INSERT INTO pending_conversation_messages")) {
        if (failInsert) throw new Error("Simulated insert failure");
        return {
          rowCount: duplicate ? 0 : 1,
          rows: duplicate ? [] : [{ id: 92 }],
        };
      }

      if (sql.includes("INSERT INTO conversation_messages")) {
        if (failInsert) throw new Error("Simulated insert failure");
        return {
          rowCount: duplicate ? 0 : 1,
          rows: duplicate ? [] : [{ id: 91 }],
        };
      }

      if (sql.includes("UPDATE business_conversations")) {
        return { rowCount: 1, rows: [] };
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    }),
    release: vi.fn(),
  };

  return { client, queries };
}

const message = {
  businessId: "7",
  channelConnectionId: "12",
  senderEmail: "Customer@Example.com",
  senderDisplayName: "Customer",
  providerMessageId: "gmail-message-001",
  subject: "Order enquiry",
  body: "I would like to place an order.",
  messageType: "text",
  receivedAt: "2026-11-12T10:00:00.000Z",
  metadata: { provider: "google_gmail", threadId: "thread-001" },
};

describe("Business Gmail inbound message processing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("stores unclassified messages in the pending inbox", async () => {
    const db = createDatabase();
    connect.mockResolvedValue(db.client);

    const result = await processBusinessGmailInboundMessage(message);

    expect(result).toMatchObject({
      processed: true,
      stored: true,
      pending: true,
      reason: "pending_review",
      conversationId: 45,
    });

    const channelCheck = db.queries.find(({ sql }) =>
      sql.includes("FROM business_communication_channels"),
    );
    expect(channelCheck.values).toEqual(["12", "7", "google_gmail"]);

    const conversationInsert = db.queries.find(({ sql }) =>
      sql.includes("INSERT INTO business_conversations"),
    );
    expect(conversationInsert.values).toContain("customer@example.com");

    const insert = db.queries.find(({ sql }) =>
      sql.includes("INSERT INTO pending_conversation_messages"),
    );
    expect(insert.values).toContain(message.providerMessageId);
    expect(insert.values).toContain(message.body);

    expect(db.client.release).toHaveBeenCalledOnce();
  });

  it("stores business-classified messages in the conversation inbox", async () => {
    const db = createDatabase({ classification: "business" });
    connect.mockResolvedValue(db.client);

    const result = await processBusinessGmailInboundMessage(message);

    expect(result).toMatchObject({
      processed: true,
      stored: true,
      duplicate: false,
      reason: "stored",
      conversationId: 45,
      messageId: 91,
    });

    const insert = db.queries.find(({ sql }) =>
      sql.includes("INSERT INTO conversation_messages"),
    );
    expect(insert.values).toContain(message.providerMessageId);
    expect(insert.values).toContain(message.body);
    expect(insert.values).toContain(
      JSON.stringify(message.metadata),
    );
  });

  it("does not store content for excluded conversations", async () => {
    const db = createDatabase({ classification: "excluded" });
    connect.mockResolvedValue(db.client);

    const result = await processBusinessGmailInboundMessage(message);

    expect(result).toMatchObject({
      processed: true,
      stored: false,
      reason: "excluded",
    });
    expect(
      db.queries.some(({ sql }) =>
        sql.includes("INSERT INTO conversation_messages") ||
        sql.includes("INSERT INTO pending_conversation_messages"),
      ),
    ).toBe(false);
  });

  it("does not duplicate an already received provider message", async () => {
    const db = createDatabase({
      classification: "business",
      duplicate: true,
    });
    connect.mockResolvedValue(db.client);

    const result = await processBusinessGmailInboundMessage(message);

    expect(result).toMatchObject({
      processed: true,
      stored: false,
      duplicate: true,
      reason: "duplicate",
    });

    expect(
      db.queries.some(({ sql }) =>
        sql.includes("UPDATE business_conversations"),
      ),
    ).toBe(false);
  });

  it("does not store messages when the Gmail channel is disconnected", async () => {
    const db = createDatabase({ channelExists: false });
    connect.mockResolvedValue(db.client);

    const result = await processBusinessGmailInboundMessage(message);

    expect(result).toMatchObject({
      processed: false,
      reason: "channel_not_connected",
    });
    expect(db.queries.some(({ sql }) =>
      sql.includes("INSERT INTO business_conversations"),
    )).toBe(false);
    expect(db.client.release).toHaveBeenCalledOnce();
  });

  it("rejects invalid message identifiers and sender addresses before opening a transaction", async () => {
    const invalid = await processBusinessGmailInboundMessage({
      ...message,
      senderEmail: "invalid-email",
    });

    expect(invalid).toMatchObject({
      processed: false,
      reason: "invalid_message",
    });
    expect(connect).not.toHaveBeenCalled();
  });

  it("rolls back and releases the database client when message storage fails", async () => {
    const db = createDatabase({
      classification: "business",
      failInsert: true,
    });
    connect.mockResolvedValue(db.client);

    await expect(
      processBusinessGmailInboundMessage(message),
    ).rejects.toThrow("Simulated insert failure");

    expect(db.queries.some(({ sql }) => sql === "ROLLBACK")).toBe(true);
    expect(db.client.release).toHaveBeenCalledOnce();
  });
});
