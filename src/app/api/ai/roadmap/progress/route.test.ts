import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAuthgearSupabaseMock } = vi.hoisted(() => ({
  getAuthgearSupabaseMock: vi.fn(),
}));

vi.mock("@/lib/authgear-server", () => ({
  getAuthgearSupabase: getAuthgearSupabaseMock,
}));

import { GET, POST } from "./route";

const userId = "11111111-1111-4111-8111-111111111111";
const journeyId = "22222222-2222-4222-8222-222222222222";
const milestoneId = "33333333-3333-4333-8333-333333333333";

function makePostRequest(body: unknown) {
  return new Request("http://localhost/api/ai/roadmap/progress", {
    method: "POST",
    headers: {
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function makeGetRequest(requestJourneyId = journeyId) {
  return new Request(
    `http://localhost/api/ai/roadmap/progress?journey_id=${requestJourneyId}`,
    { headers: { authorization: "Bearer test-token" } },
  );
}

function setupRpc(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  getAuthgearSupabaseMock.mockResolvedValue({
    supabase: { rpc },
    user: { id: userId },
  });
  return rpc;
}

type QueryResult = {
  data: unknown;
  error: { code?: string; message?: string } | null;
};

type QueryBuilder = {
  select: () => QueryBuilder;
  eq: () => QueryBuilder;
  maybeSingle: () => Promise<QueryResult>;
};

function makeQuery(result: QueryResult): QueryBuilder {
  const query = {} as QueryBuilder;
  query.select = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.maybeSingle = vi.fn(async () => result);
  return query;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/ai/roadmap/progress", () => {
  it("uses the atomic Authgear RPC for a single milestone update", async () => {
    const rpcResult = {
      journey_id: journeyId,
      updated: 1,
      progress_percent: 50,
      done_count: 1,
      total_count: 2,
    };
    const rpc = setupRpc({ data: rpcResult, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("set_authgear_roadmap_progress", {
      p_journey_id: journeyId,
      p_updates: [{ milestone_id: milestoneId, completed: true }],
    });
    expect(await response.json()).toMatchObject({ ok: true, ...rpcResult });
  });

  it("passes validated batch updates to the atomic RPC", async () => {
    const rpc = setupRpc({
      data: {
        journey_id: journeyId,
        updated: 2,
        progress_percent: 50,
        done_count: 1,
        total_count: 2,
      },
      error: null,
    });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        updates: [
          { position: 0, completed: true },
          { milestone_id: milestoneId, completed: false },
        ],
      }),
    );

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("set_authgear_roadmap_progress", {
      p_journey_id: journeyId,
      p_updates: [
        { position: 0, completed: true },
        { milestone_id: milestoneId, completed: false },
      ],
    });
  });

  it("rejects malformed updates without calling the database", async () => {
    const rpc = setupRpc({ data: null, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        updates: [{ position: -1, completed: "yes" }],
      }),
    );

    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("requires a journey ID", async () => {
    const rpc = setupRpc({ data: null, error: null });
    const response = await POST(makePostRequest({ milestone_id: milestoneId, completed: true }));

    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a malformed journey ID without calling the atomic RPC", async () => {
    const rpc = setupRpc({ data: null, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: "not-a-uuid",
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reports a missing progress RPC as a migration requirement", async () => {
    setupRpc({
      data: null,
      error: {
        code: "PGRST202",
        message: "Could not find the function public.set_authgear_roadmap_progress in the schema cache",
      },
    });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "MIGRATION_REQUIRED" });
  });

  it("maps inaccessible journeys to 404", async () => {
    setupRpc({ data: null, error: { code: "P0002", message: "Journey not found" } });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(404);
  });

  it("maps rejected identity claims to 403", async () => {
    setupRpc({ data: null, error: { code: "42501", message: "Untrusted identity" } });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(403);
  });
});

describe("GET /api/ai/roadmap/progress", () => {
  it("rejects a malformed journey ID before querying Supabase", async () => {
    const from = vi.fn();
    getAuthgearSupabaseMock.mockResolvedValue({
      supabase: { from },
      user: { id: userId },
    });

    const response = await GET(makeGetRequest("not-a-uuid"));

    expect(response.status).toBe(400);
    expect(from).not.toHaveBeenCalled();
  });

  it("does not treat an enrollment lookup error as an un-enrolled user", async () => {
    const enrollmentQuery = makeQuery({
      data: null,
      error: { code: "XX000", message: "database unavailable" },
    });
    const from = vi.fn(() => enrollmentQuery);
    getAuthgearSupabaseMock.mockResolvedValue({
      supabase: { from },
      user: { id: userId },
    });

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(500);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("does not turn an ownership lookup error into a 404", async () => {
    const enrollmentQuery = makeQuery({ data: null, error: null });
    const ownershipQuery = makeQuery({
      data: null,
      error: { code: "XX000", message: "database unavailable" },
    });
    const from = vi.fn()
      .mockReturnValueOnce(enrollmentQuery)
      .mockReturnValueOnce(ownershipQuery);
    getAuthgearSupabaseMock.mockResolvedValue({
      supabase: { from },
      user: { id: userId },
    });

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(500);
    expect(from).toHaveBeenCalledTimes(2);
  });
});

describe("private cache policy for roadmap progress", () => {
  it("marks successful progress writes as private and non-cacheable", async () => {
    setupRpc({
      data: {
        journey_id: journeyId,
        updated: 1,
        progress_percent: 50,
        done_count: 1,
        total_count: 2,
      },
      error: null,
    });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  });

  it("marks unauthenticated progress reads as private and non-cacheable", async () => {
    getAuthgearSupabaseMock.mockResolvedValue(null);

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  });
});


describe("private cache policy for error responses", () => {
  it("marks invalid progress writes as private and non-cacheable", async () => {
    setupRpc({ data: null, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: "not-a-uuid",
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  });

  it("marks unexpected GET failures as private and non-cacheable", async () => {
    getAuthgearSupabaseMock.mockRejectedValue(new Error("temporary auth transport failure"));

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  });

  it("marks unexpected POST failures as private and non-cacheable", async () => {
    getAuthgearSupabaseMock.mockRejectedValue(new Error("temporary auth transport failure"));

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        milestone_id: milestoneId,
        completed: true,
      }),
    );

    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  });
});


describe("milestone identifier validation", () => {
  it("rejects a malformed milestone ID before calling the atomic RPC", async () => {
    const rpc = setupRpc({ data: null, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        milestone_id: "not-a-uuid",
        completed: true,
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "milestone_id must be a valid UUID",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a malformed milestone ID in a batch before calling the atomic RPC", async () => {
    const rpc = setupRpc({ data: null, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        updates: [
          { milestone_id: milestoneId, completed: true },
          { milestone_id: "not-a-uuid", completed: false },
        ],
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "milestone_id must be a valid UUID",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("milestone identifier type validation", () => {
  it("rejects a non-string milestone ID instead of falling back to position", async () => {
    const rpc = setupRpc({ data: null, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        updates: [{ milestone_id: 123, position: 0, completed: true }],
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "milestone_id must be a valid UUID",
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("blank milestone identifier validation", () => {
  it("rejects an explicitly supplied blank milestone ID instead of falling back to position", async () => {
    for (const milestone_id of ["", "   "]) {
      const rpc = setupRpc({ data: null, error: null });

      const response = await POST(
        makePostRequest({
          journey_id: journeyId,
          updates: [{ milestone_id, position: 0, completed: true }],
        }),
      );

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: "milestone_id must be a valid UUID",
      });
      expect(rpc).not.toHaveBeenCalled();
    }
  });
});

describe("private cache policy for malformed milestone identifiers", () => {
  it("marks an explicitly supplied blank milestone ID as private and non-cacheable", async () => {
    const rpc = setupRpc({ data: null, error: null });

    const response = await POST(
      makePostRequest({
        journey_id: journeyId,
        updates: [{ milestone_id: " ", position: 0, completed: true }],
      }),
    );

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(rpc).not.toHaveBeenCalled();
  });
});
