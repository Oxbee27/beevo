import { beforeEach, describe, expect, it, vi } from "vitest";

const { connect } = vi.hoisted(() => ({ connect: vi.fn() }));

vi.mock("../src/config/database.js", () => ({
  default: { connect },
}));

import {
  processTermiiInboundMessage,
} from "../src/services/process-termii-inbound-message.service.js";

const fingerprint = "a".repeat(64);

const validEvent = {
  type: "inbound",
  message_id: "termii-inbound-101",
  receiver: "2348012345678",
  sender: "2348098765432",
  message: "  Hello, I need more information.  ",
  status: "Received",
  received_at: "2026-12-08T08:00:00.000Z",
};

function createHarness({
  duplicate = false,
  existingEvent = null,
  channel = { id: "20", business_id: "7" },
  conversation = {
    id: "30",
    classification_status: "unclassified",
  },
} = {}) {
  const calls = [];

  const client = {
    async query(sql, values = []) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      calls.push({ sql: normalized, values });

      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(normalized)) {
        return { rows: [], rowCount: null };
      }

      if (normalized.startsWith("SELECT pg_advisory_xact_lock")) {
        return { rows: [], rowCount: null };
      }

      if (normalized.startsWith("INSERT INTO termii_webhook_events")) {
        return {
          rows: duplicate ? [] : [{ id: "1" }],
          rowCount: duplicate ? 0 : 1,
        };
      }

      if (normalized.startsWith(
        "SELECT id, processing_result FROM termii_webhook_events",
      )) {
        return {
          rows: existingEvent ? [{ ...existingEvent }] : [],
          rowCount: existingEvent ? 1 : 0,
        };
      }

      if (normalized.startsWith(
        "SELECT id, business_id FROM business_communication_channels",
      )) {
        return {
          rows: channel ? [{ ...channel }] : [],
          rowCount: channel ? 1 : 0,
        };
      }

      if (normalized.startsWith(
        "INSERT INTO business_conversations",
      )) {
        return {
          rows: conversation ? [{ ...conversation }] : [],
          rowCount: conversation ? 1 : 0,
        };
      }

      if (normalized.startsWith(
        "INSERT INTO pending_conversation_messages",
      )) {
        return { rows: [{ id: "40" }], rowCount: 1 };
      }

      if (normalized.startsWith(
        "INSERT INTO conversation_messages",
      )) {
        return { rows: [{ id: "41" }], rowCount: 1 };
      }

      if (normalized.startsWith(
        "UPDATE business_conversations",
      )) {
        return { rows: [], rowCount: 1 };
      }

      if (normalized.startsWith("UPDATE termii_webhook_events")) {
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unexpected SQL: ${normalized}`);
    },
    release: vi.fn(),
  };

  connect.mockResolvedValue(client);
  return { calls, client };
}

describe("Termii inbound SMS processor", () => {
  beforeEach(() => vi.clearAllMocks());

  it("stores a new inbound message for an unclassified contact as pending", async () => {
    const { calls, client } = createHarness();

    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: validEvent,
    });

    expect(result).toEqual({
      result: "matched",
      conversationId: "30",
      classificationStatus: "unclassified",
    });

    const pendingInsert = calls.find(({ sql }) =>
      sql.startsWith("INSERT INTO pending_conversation_messages"),
    );

    expect(pendingInsert).toBeDefined();
    expect(pendingInsert.values).toEqual([
      "7",
      "30",
      "20",
      "termii-inbound-101",
      "Hello, I need more information.",
      expect.any(Date),
    ]);

    expect(calls.some(({ sql }) =>
      sql.startsWith("INSERT INTO conversation_messages"),
    )).toBe(false);

    expect(calls.some(({ sql, values }) =>
      sql.startsWith("UPDATE termii_webhook_events") &&
      values[1] === "matched"
    )).toBe(true);

    expect(client.release).toHaveBeenCalledOnce();
  });

  it("stores inbound messages directly for a business-classified contact", async () => {
    const { calls } = createHarness({
      conversation: {
        id: "30",
        classification_status: "business",
      },
    });

    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: validEvent,
    });

    expect(result).toEqual({
      result: "matched",
      conversationId: "30",
      classificationStatus: "business",
    });

    const messageInsert = calls.find(({ sql }) =>
      sql.startsWith("INSERT INTO conversation_messages"),
    );

    expect(messageInsert).toBeDefined();
    expect(messageInsert.values[3]).toBe("termii-inbound-101");
    expect(messageInsert.values[4]).toBe("Hello, I need more information.");

    expect(JSON.parse(messageInsert.values[6])).toEqual({
      provider: "termii",
      receiver: "+2348012345678",
      sender: "+2348098765432",
    });

    expect(calls.some(({ sql }) =>
      sql.startsWith("INSERT INTO pending_conversation_messages"),
    )).toBe(false);
  });

  it("does not store message content for excluded contacts", async () => {
    const { calls } = createHarness({
      conversation: {
        id: "30",
        classification_status: "excluded",
      },
    });

    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: validEvent,
    });

    expect(result).toEqual({
      result: "ignored",
      reason: "excluded_conversation",
    });

    expect(calls.some(({ sql }) =>
      sql.startsWith("INSERT INTO pending_conversation_messages") ||
      sql.startsWith("INSERT INTO conversation_messages")
    )).toBe(false);

    expect(calls.some(({ sql, values }) =>
      sql.startsWith("UPDATE termii_webhook_events") &&
      values[1] === "ignored"
    )).toBe(true);
  });

  it("records an unmatched event when no active receiving number exists", async () => {
    const { calls } = createHarness({ channel: null });

    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: validEvent,
    });

    expect(result).toEqual({ result: "unmatched" });

    expect(calls.some(({ sql, values }) =>
      sql.startsWith("UPDATE termii_webhook_events") &&
      values[1] === "unmatched"
    )).toBe(true);

    expect(calls.some(({ sql }) =>
      sql.startsWith("INSERT INTO business_conversations")
    )).toBe(false);
  });

  it("retries a previously unmatched event when its receiving number becomes available", async () => {
    const { calls } = createHarness({
      duplicate: true,
      existingEvent: {
        id: "1",
        processing_result: "unmatched",
      },
    });

    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: validEvent,
    });

    expect(result.result).toBe("matched");
    expect(calls.some(({ sql }) =>
      sql.startsWith("INSERT INTO pending_conversation_messages")
    )).toBe(true);
  });

  it("does not process an event that was already handled", async () => {
    const { calls } = createHarness({
      duplicate: true,
      existingEvent: {
        id: "1",
        processing_result: "matched",
      },
    });

    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: validEvent,
    });

    expect(result).toEqual({ result: "duplicate" });

    expect(calls.some(({ sql }) =>
      sql.startsWith("SELECT id, business_id FROM business_communication_channels")
    )).toBe(false);
  });

  it("accepts an uppercase inbound event type", async () => {
    createHarness();

    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: { ...validEvent, type: "INBOUND" },
    });

    expect(result.result).toBe("matched");
  });

  it("ignores invalid inbound payloads without opening a database connection", async () => {
    const invalidEvents = [
      { ...validEvent, message_id: "" },
      { ...validEvent, receiver: "123" },
      { ...validEvent, sender: "0" },
      { ...validEvent, message: "   " },
      { ...validEvent, status: "Delivered" },
    ];

    for (const event of invalidEvents) {
      const result = await processTermiiInboundMessage({
        eventFingerprint: fingerprint,
        event,
      });

      expect(result).toEqual({
        result: "ignored",
        reason: "invalid_inbound_payload",
      });
    }

    expect(connect).not.toHaveBeenCalled();
  });

  it("rejects events that are not inbound", async () => {
    const result = await processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: { ...validEvent, type: "delivery" },
    });

    expect(result).toEqual({
      result: "ignored",
      reason: "invalid_event",
    });

    expect(connect).not.toHaveBeenCalled();
  });

  it("rolls back and releases the connection when processing fails", async () => {
    const { calls, client } = createHarness();

    client.query = vi.fn(async (sql, values = []) => {
      const normalized = sql.replace(/\s+/g, " ").trim();
      calls.push({ sql: normalized, values });

      if (normalized === "BEGIN" || normalized.startsWith("SELECT pg_advisory_xact_lock")) {
        return { rows: [], rowCount: null };
      }

      if (normalized.startsWith("INSERT INTO termii_webhook_events")) {
        return { rows: [{ id: "1" }], rowCount: 1 };
      }

      if (normalized.startsWith("SELECT id, business_id FROM business_communication_channels")) {
        throw new Error("Database failure");
      }

      if (normalized === "ROLLBACK") {
        return { rows: [], rowCount: null };
      }

      throw new Error(`Unexpected SQL: ${normalized}`);
    });

    await expect(processTermiiInboundMessage({
      eventFingerprint: fingerprint,
      event: validEvent,
    })).rejects.toThrow("Database failure");

    expect(calls.some(({ sql }) => sql === "ROLLBACK")).toBe(true);
    expect(client.release).toHaveBeenCalledOnce();
  });
});
