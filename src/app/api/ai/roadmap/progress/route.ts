import { NextResponse } from "next/server";
import { getAuthgearSupabase } from "@/lib/authgear-server";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

type ProgressUpdate = {
  milestone_id?: string;
  position?: number;
  completed: boolean;
};

type ProgressBody = {
  journey_id?: string;
  milestone_id?: string;
  position?: number;
  completed?: boolean;
  updates?: ProgressUpdate[];
};

function privateJson(body: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "private, no-store, max-age=0");
  return NextResponse.json(body, { ...init, headers });
}

/** GET /api/ai/roadmap/progress?journey_id= */
export async function GET(request: Request) {
  try {
    const auth = await getAuthgearSupabase(request);
    if (!auth) return privateJson({ error: "Sign in required" }, { status: 401 });
    const { supabase, user } = auth;

    const journeyId = new URL(request.url).searchParams.get("journey_id")?.trim();
    if (!journeyId) return privateJson({ error: "journey_id required" }, { status: 400 });
    if (!UUID_PATTERN.test(journeyId)) {
      return privateJson({ error: "journey_id must be a valid UUID" }, { status: 400 });
    }

    const { data: enrollment, error: enrollmentError } = await supabase
      .from("user_journeys")
      .select("id, progress_percent, status")
      .eq("user_id", user.id)
      .eq("journey_id", journeyId)
      .maybeSingle();

    if (enrollmentError) {
      console.error("[progress GET] enrollment lookup failed", enrollmentError);
      return privateJson({ error: "Failed to load roadmap enrollment" }, { status: 500 });
    }

    if (!enrollment) {
      const { data: owned, error: ownershipError } = await supabase
        .from("journeys")
        .select("id")
        .eq("id", journeyId)
        .eq("created_by", user.id)
        .maybeSingle();

      if (ownershipError) {
        console.error("[progress GET] ownership lookup failed", ownershipError);
        return privateJson({ error: "Failed to verify roadmap access" }, { status: 500 });
      }
      if (!owned) return privateJson({ error: "Journey not found" }, { status: 404 });
    }

    const { data: milestones, error: milestonesError } = await supabase
      .from("milestones")
      .select("id, title, position, metadata")
      .eq("journey_id", journeyId)
      .order("position", { ascending: true });

    if (milestonesError) {
      console.error("[progress GET] milestone lookup failed", milestonesError);
      return privateJson({ error: "Failed to load roadmap milestones" }, { status: 500 });
    }

    const { data: progressRows, error: progressError } = await supabase
      .from("user_milestone_progress")
      .select("milestone_id, completed, completed_at")
      .eq("user_id", user.id)
      .eq("journey_id", journeyId);

    if (progressError) {
      if (progressError.message?.includes("does not exist") || progressError.code === "42P01") {
        return privateJson({
          error: "Progress table not available. Apply user_milestone_progress migration.",
          code: "MIGRATION_REQUIRED",
          journey_id: journeyId,
          milestones: milestones ?? [],
          completed: {},
          progress_percent: enrollment?.progress_percent ?? 0,
        }, { status: 503 });
      }
      console.error("[progress GET] progress lookup failed", progressError);
      return privateJson({ error: "Failed to load saved progress" }, { status: 500 });
    }

    const completedByMilestoneId: Record<string, boolean> = {};
    for (const row of progressRows ?? []) {
      if (row.completed) completedByMilestoneId[row.milestone_id] = true;
    }

    const list = milestones ?? [];
    const done = Object.keys(completedByMilestoneId).length;
    const total = list.length;
    const progress_percent = total
      ? Math.round((done / total) * 100)
      : enrollment?.progress_percent ?? 0;

    return privateJson({
      ok: true,
      journey_id: journeyId,
      milestones: list,
      completed: completedByMilestoneId,
      progress_percent,
      done_count: done,
      total_count: total,
    });
  } catch (err) {
    console.error("[progress GET]", err);
    return privateJson({ error: "Failed to load progress" }, { status: 500 });
  }
}

/** POST /api/ai/roadmap/progress — atomically upsert completions and enrollment percentage */
export async function POST(request: Request) {
  try {
    const auth = await getAuthgearSupabase(request);
    if (!auth) return privateJson({ error: "Sign in required" }, { status: 401 });
    const { supabase } = auth;

    let body: ProgressBody;
    try {
      body = (await request.json()) as ProgressBody;
    } catch {
      return privateJson({ error: "Invalid JSON body" }, { status: 400 });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return privateJson({ error: "Invalid request body" }, { status: 400 });
    }

    const journeyId = typeof body.journey_id === "string" ? body.journey_id.trim() : "";
    if (!journeyId) return privateJson({ error: "journey_id required" }, { status: 400 });
    if (!UUID_PATTERN.test(journeyId)) {
      return privateJson({ error: "journey_id must be a valid UUID" }, { status: 400 });
    }

    if (body.updates !== undefined && !Array.isArray(body.updates)) {
      return privateJson({ error: "updates must be an array" }, { status: 400 });
    }

    const rawUpdates: unknown[] = body.updates === undefined ? [body] : body.updates;
    if (rawUpdates.length < 1 || rawUpdates.length > 100) {
      return privateJson({ error: "Provide between 1 and 100 progress updates" }, { status: 400 });
    }

    const updates: ProgressUpdate[] = [];
    for (const rawUpdate of rawUpdates) {
      if (!rawUpdate || typeof rawUpdate !== "object" || Array.isArray(rawUpdate)) {
        return privateJson({ error: "Each progress update must be an object" }, { status: 400 });
      }

      const update = rawUpdate as Record<string, unknown>;
      if (typeof update.completed !== "boolean") {
        return privateJson({ error: "completed must be a boolean" }, { status: 400 });
      }

      if (
        Object.prototype.hasOwnProperty.call(update, "milestone_id") &&
        typeof update.milestone_id !== "string"
      ) {
        return privateJson({ error: "milestone_id must be a valid UUID" }, { status: 400 });
      }

      const milestoneId = typeof update.milestone_id === "string" ? update.milestone_id.trim() : "";
      if (milestoneId) {
        if (!UUID_PATTERN.test(milestoneId)) {
          return privateJson({ error: "milestone_id must be a valid UUID" }, { status: 400 });
        }
        updates.push({ milestone_id: milestoneId, completed: update.completed });
        continue;
      }

      if (typeof update.position === "number" && Number.isSafeInteger(update.position) && update.position >= 0) {
        updates.push({ position: update.position, completed: update.completed });
        continue;
      }

      return privateJson({
        error: "Each update requires a milestone_id or a non-negative integer position",
      }, { status: 400 });
    }

    const { data, error } = await supabase.rpc("set_authgear_roadmap_progress", {
      p_journey_id: journeyId,
      p_updates: updates,
    });

    if (error) {
      const message = typeof error.message === "string" ? error.message : "";
      const missingRpc =
        error.code === "PGRST202" ||
        error.code === "42883" ||
        (message.includes("set_authgear_roadmap_progress") &&
          (message.includes("does not exist") || message.includes("schema cache")));

      if (missingRpc) {
        return privateJson({
          error: "Progress synchronization is not installed yet.",
          code: "MIGRATION_REQUIRED",
        }, { status: 503 });
      }
      if (error.code === "P0002") {
        return privateJson({ error: "Journey or milestone not found" }, { status: 404 });
      }
      if (error.code === "42501") {
        return privateJson({ error: "You are not allowed to update this roadmap" }, { status: 403 });
      }
      if (error.code === "22023" || error.code === "23514") {
        return privateJson({ error: "Invalid progress update" }, { status: 400 });
      }

      console.error("[progress POST] atomic progress RPC failed", { code: error.code });
      return privateJson({ error: "Failed to save progress" }, { status: 500 });
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      console.error("[progress POST] atomic progress RPC returned an invalid result");
      return privateJson({ error: "Failed to save progress" }, { status: 500 });
    }

    return privateJson({ ok: true, ...(data as Record<string, unknown>) });
  } catch (err) {
    console.error("[progress POST]", err);
    return privateJson({ error: "Failed to save progress" }, { status: 500 });
  }
}
