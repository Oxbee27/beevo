import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import request from "supertest";

const { processEvent, processInbound } = vi.hoisted(() => ({
  processEvent: vi.fn(),
  processInbound: vi.fn(),
}));

vi.mock("../src/services/process-termii-webhook.service.js", () => ({
  processTermiiWebhookEvent: processEvent,
}));

vi.mock("../src/services/process-termii-inbound-message.service.js", () => ({
  processTermiiInboundMessage: processInbound,
}));

import app from "../src/app.js";

const secret = "termii-webhook-test-secret";

function signatureFor(body) {
  return createHmac("sha512", secret)
    .update(Buffer.from(body))
    .digest("hex");
}

describe("Termii webhook endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TERMII_WEBHOOK_SECRET = secret;
    processEvent.mockResolvedValue({ status: "matched" });
    processInbound.mockResolvedValue({ result: "matched" });
  });

  it("verifies the signature and processes a valid raw payload", async () => {
    const rawBody = JSON.stringify({
      message_id: "termii-101",
      status: "Delivered",
    });

    const response = await request(app)
      .post("/webhooks/termii")
      .set("Content-Type", "application/json")
      .set("X-Termii-Signature", signatureFor(rawBody))
      .send(rawBody);

    expect(response.status).toBe(200);
    expect(processEvent).toHaveBeenCalledWith({
      eventFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
      event: {
        message_id: "termii-101",
        status: "Delivered",
      },
    });
  });

  it("routes inbound SMS events to the inbound processor", async () => {
    const rawBody = JSON.stringify({
      type: "inbound",
      message_id: "termii-inbound-101",
      receiver: "2348012345678",
      sender: "2348098765432",
      message: "Hello",
      status: "Received",
    });

    const response = await request(app)
      .post("/webhooks/termii")
      .set("Content-Type", "application/json")
      .set("X-Termii-Signature", signatureFor(rawBody))
      .send(rawBody);

    expect(response.status).toBe(200);
    expect(processInbound).toHaveBeenCalledWith({
      eventFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
      event: {
        type: "inbound",
        message_id: "termii-inbound-101",
        receiver: "2348012345678",
        sender: "2348098765432",
        message: "Hello",
        status: "Received",
      },
    });
    expect(processEvent).not.toHaveBeenCalled();
  });

  it("routes uppercase INBOUND events to the inbound processor", async () => {
    const rawBody = JSON.stringify({
      type: "INBOUND",
      message_id: "termii-inbound-102",
      receiver: "2348012345678",
      sender: "2348098765432",
      message: "Hello again",
      status: "Received",
    });

    const response = await request(app)
      .post("/webhooks/termii")
      .set("Content-Type", "application/json")
      .set("X-Termii-Signature", signatureFor(rawBody))
      .send(rawBody);

    expect(response.status).toBe(200);
    expect(processInbound).toHaveBeenCalledOnce();
    expect(processEvent).not.toHaveBeenCalled();
  });

  it("rejects an invalid signature", async () => {
    const response = await request(app)
      .post("/webhooks/termii")
      .set("Content-Type", "application/json")
      .set("X-Termii-Signature", "invalid")
      .send(JSON.stringify({ status: "Delivered" }));

    expect(response.status).toBe(400);
    expect(processEvent).not.toHaveBeenCalled();
  });

  it("rejects requests when webhook verification is not configured", async () => {
    delete process.env.TERMII_WEBHOOK_SECRET;

    const response = await request(app)
      .post("/webhooks/termii")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ status: "Delivered" }));

    expect(response.status).toBe(503);
    expect(processEvent).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON even when its signature is valid", async () => {
    const rawBody = "{invalid-json";

    const response = await request(app)
      .post("/webhooks/termii")
      .set("Content-Type", "application/json")
      .set("X-Termii-Signature", signatureFor(rawBody))
      .send(rawBody);

    expect(response.status).toBe(400);
    expect(processEvent).not.toHaveBeenCalled();
  });
});
