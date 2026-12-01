import { beforeEach, describe, expect, it, vi } from "vitest";

const { connect, query, getAccessToken, processInbound } = vi.hoisted(() => ({
  connect: vi.fn(),
  query: vi.fn(),
  getAccessToken: vi.fn(),
  processInbound: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { connect, query },
}));

vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    setCredentials() {}
    getAccessToken() {
      return getAccessToken();
    }
  },
}));

vi.mock("../src/utils/gmail-token-encryption.js", () => ({
  decryptGmailRefreshToken: vi.fn(() => "refresh-token"),
}));

vi.mock("../src/services/process-business-gmail-inbound-message.service.js", () => ({
  processBusinessGmailInboundMessage: processInbound,
}));

import {
  processDueBusinessGmailSyncs,
} from "../src/services/business-gmail-sync.service.js";

const connection = {
  id: 31,
  business_id: 7,
  channel_connection_id: 12,
  google_email: "owner@example.com",
  history_id: "history-100",
  sync_started_at: new Date("2026-12-01T12:00:00.000Z"),
  refresh_token_ciphertext: "encrypted",
  refresh_token_iv: "iv",
  refresh_token_auth_tag: "tag",
  encryption_key_version: 1,
};

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  };
}

function createClaimClient(rows = [connection]) {
  return {
    query: vi.fn(async (sql) => {
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes("WITH due AS")) {
        return { rows, rowCount: rows.length };
      }
      throw new Error(`Unexpected claim SQL: ${sql}`);
    }),
    release: vi.fn(),
  };
}

function gmailMessage({
  id,
  from = "Customer <customer@example.com>",
  labels = ["INBOX"],
  subject = "Order enquiry",
} = {}) {
  return {
    id,
    threadId: `thread-${id}`,
    labelIds: labels,
    internalDate: "1795000000000",
    payload: {
      headers: [
        { name: "From", value: from },
        { name: "Subject", value: subject },
      ],
      mimeType: "text/plain",
      body: { data: Buffer.from("Hello Beevo").toString("base64url") },
    },
  };
}

describe("Business Gmail mailbox synchronization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "client-id");
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "client-secret");
    vi.stubEnv("GOOGLE_OAUTH_REDIRECT_URI", "https://example.com/callback");
    getAccessToken.mockResolvedValue({ token: "access-token" });
    processInbound.mockResolvedValue({ processed: true, stored: true });
    query.mockResolvedValue({ rows: [], rowCount: 1 });
  });

  it("processes paginated inbox history, ignores the owner's sent mail, and advances the cursor", async () => {
    const claimClient = createClaimClient();
    connect.mockResolvedValue(claimClient);

    const fetchMock = vi.fn(async (url) => {
      const parsed = new URL(url);

      if (parsed.pathname.endsWith("/history")) {
        if (parsed.searchParams.has("pageToken")) {
          return response({
            historyId: "history-103",
            history: [
              { messagesAdded: [{ message: { id: "incoming-2" } }] },
            ],
          });
        }

        return response({
          historyId: "history-102",
          nextPageToken: "next-page",
          history: [
            {
              messagesAdded: [
                { message: { id: "incoming-1" } },
                { message: { id: "owner-sent" } },
              ],
            },
          ],
        });
      }

      if (parsed.pathname.endsWith("/messages/incoming-1")) {
        return response(gmailMessage({ id: "incoming-1" }));
      }

      if (parsed.pathname.endsWith("/messages/incoming-2")) {
        return response(gmailMessage({
          id: "incoming-2",
          from: "Second Customer <second@example.com>",
        }));
      }

      if (parsed.pathname.endsWith("/messages/owner-sent")) {
        return response(gmailMessage({
          id: "owner-sent",
          from: "Beevo Owner <owner@example.com>",
          labels: ["INBOX", "SENT"],
        }));
      }

      throw new Error(`Unexpected Gmail URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await processDueBusinessGmailSyncs();

    expect(result).toMatchObject({
      connections: 1,
      processed: 2,
      stored: 2,
      ignored: 1,
      failed: 0,
    });
    expect(processInbound).toHaveBeenCalledTimes(2);
    expect(processInbound).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 7,
        channelConnectionId: 12,
        senderEmail: "customer@example.com",
        providerMessageId: "incoming-1",
        body: "Hello Beevo",
      }),
    );

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain("SET history_id = $2");
    expect(query.mock.calls[0][1]).toEqual([
      31,
      "history-103",
      "history-100",
      connection.sync_started_at,
    ]);
    expect(claimClient.release).toHaveBeenCalledOnce();
  });


  it("ignores inbox messages deleted after appearing in Gmail history", async () => {
    const claimClient = createClaimClient();
    connect.mockResolvedValue(claimClient);

    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const parsed = new URL(url);

      if (parsed.pathname.endsWith("/history")) {
        return response({
          historyId: "history-104",
          history: [
            { messagesAdded: [{ message: { id: "deleted-message" } }] },
          ],
        });
      }

      if (parsed.pathname.endsWith("/messages/deleted-message")) {
        return response({ error: { message: "Message not found" } }, 404);
      }

      throw new Error(`Unexpected Gmail URL: ${url}`);
    }));

    const result = await processDueBusinessGmailSyncs();

    expect(result).toMatchObject({
      connections: 1,
      processed: 0,
      ignored: 1,
      failed: 0,
    });
    expect(processInbound).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain("SET history_id = $2");
    expect(query.mock.calls[0][1][1]).toBe("history-104");
  });

  it("does not advance the history cursor when inbound processing fails", async () => {
    const claimClient = createClaimClient();
    connect.mockResolvedValue(claimClient);
    processInbound.mockRejectedValue(new Error("Simulated inbox database failure"));

    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const parsed = new URL(url);

      if (parsed.pathname.endsWith("/history")) {
        return response({
          historyId: "history-105",
          history: [
            { messagesAdded: [{ message: { id: "incoming-failure" } }] },
          ],
        });
      }

      if (parsed.pathname.endsWith("/messages/incoming-failure")) {
        return response(gmailMessage({ id: "incoming-failure" }));
      }

      throw new Error(`Unexpected Gmail URL: ${url}`);
    }));

    const result = await processDueBusinessGmailSyncs();

    expect(result).toMatchObject({
      connections: 1,
      processed: 0,
      failed: 1,
    });
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain("SET last_sync_error = $2");
    expect(query.mock.calls[0][0]).not.toContain("SET history_id = $2");
    expect(query.mock.calls[0][1][1]).toContain(
      "Simulated inbox database failure",
    );
    expect(query.mock.calls[0][0]).toContain("AND sync_started_at = $3");
    expect(query.mock.calls[0][1][2]).toEqual(connection.sync_started_at);
  });

  it("records an expired history cursor as a sync failure and releases the lock", async () => {
    const claimClient = createClaimClient();
    connect.mockResolvedValue(claimClient);

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      response({ error: { message: "History cursor expired" } }, 404),
    ));

    const result = await processDueBusinessGmailSyncs();

    expect(result).toMatchObject({
      connections: 1,
      failed: 1,
      processed: 0,
    });
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][0]).toContain("SET last_sync_error = $2");
    expect(query.mock.calls[0][1][1]).toContain("history cursor has expired");
    expect(query.mock.calls[0][0]).toContain("AND sync_started_at = $3");
    expect(claimClient.release).toHaveBeenCalledOnce();
  });
});
