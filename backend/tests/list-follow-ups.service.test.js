import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({
  queryMock: vi.fn(),
}));

vi.mock("../src/config/database.js", () => ({
  default: { query: queryMock },
}));

import { listFollowUps } from "../src/services/list-follow-ups.service.js";

describe("listFollowUps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns follow-ups with their scheduled-message summaries", async () => {
    const rows = [
      {
        id: 7,
        message_count: 2,
        latest_message_channel: "email",
        latest_message_status: "pending",
      },
      {
        id: 8,
        message_count: 0,
        latest_message_channel: null,
        latest_message_status: null,
      },
    ];

    queryMock.mockResolvedValue({ rows });

    const result = await listFollowUps(42);

    expect(result).toEqual(rows);
    expect(queryMock).toHaveBeenCalledOnce();
    expect(queryMock.mock.calls[0][1]).toEqual([42]);

    const sql = queryMock.mock.calls[0][0];
    expect(sql).toContain("message_count");
    expect(sql).toContain("latest_message_channel");
    expect(sql).toContain("latest_message_status");
    expect(sql).toContain("m.business_id = $1");
    expect(sql).toContain("GROUP BY m.business_id, m.follow_up_id");
  });
});
