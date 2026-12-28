// Serves audio similarity recommendations for signed-in users only.
// Candidate generation runs via service_role RPC (`public.recommend_tracks`),
// while seed and candidate visibility are enforced strictly with the viewer's JWT.
import { createClient } from "jsr:@supabase/supabase-js@2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CANDIDATES = 50;
const DEFAULT_LIMIT = 10;
const MODEL = "clap-probe-v1";

function isUuid(x: unknown): x is string {
  return typeof x === "string" && UUID.test(x);
}

export type Candidate = { track_id: string; post_id: string; similarity: number };
export type Track = { id: string; uploader_id: string; media_kind: string; taken_down_at: string | null };
export type Post = { id: string; track_id: string; author_id: string; kind: string };

export function parseRequest(raw: unknown): { track_id: string; limit: number } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("invalid body");
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key !== "track_id" && key !== "limit") {
      throw new Error("unexpected field");
    }
  }
  if (!isUuid(obj.track_id)) {
    throw new Error("invalid track_id");
  }
  let limit = DEFAULT_LIMIT;
  if (obj.limit !== undefined) {
    if (
      typeof obj.limit !== "number" ||
      !Number.isInteger(obj.limit) ||
      obj.limit < 1 ||
      obj.limit > MAX_CANDIDATES
    ) {
      throw new Error("invalid limit");
    }
    limit = obj.limit;
  }
  return { track_id: obj.track_id.toLowerCase(), limit };
}

export function validateCandidates(raw: unknown, seed: string): Candidate[] {
  if (!Array.isArray(raw) || raw.length > MAX_CANDIDATES) throw new Error("invalid candidates");
  const seen = new Set([seed.toLowerCase()]);
  return raw.map((r) => {
    if (
      !r ||
      !isUuid(r.track_id) ||
      !isUuid(r.post_id) ||
      typeof r.similarity !== "number" ||
      !Number.isFinite(r.similarity) ||
      r.similarity < -1 ||
      r.similarity > 1
    ) {
      throw new Error("invalid candidate");
    }
    const trackId = r.track_id.toLowerCase();
    const postId = r.post_id.toLowerCase();
    if (seen.has(trackId)) throw new Error("duplicate candidate");
    seen.add(trackId);
    return { track_id: trackId, post_id: postId, similarity: r.similarity };
  });
}

// These rows MUST come from queries executed with the viewer's JWT, not a
// service-role query. Check genuine upload ownership and exact current post UUID.
export function filterVisible(candidates: Candidate[], tracks: Track[], posts: Post[], limit: number) {
  const byTrack = new Map(
    tracks
      .filter((t) => t.media_kind === "audio" && t.taken_down_at === null)
      .map((t) => [t.id, t]),
  );
  const byPost = new Map(posts.map((p) => [p.id, p]));
  return candidates
    .filter((c) => {
      const t = byTrack.get(c.track_id);
      const p = byPost.get(c.post_id);
      return !!t && !!p && p.kind === "upload" && p.track_id === t.id && p.author_id === t.uploader_id;
    })
    .sort((a, b) => b.similarity - a.similarity || a.track_id.localeCompare(b.track_id))
    .slice(0, limit);
}

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

// Bound request bytes independently of Content-Length.
async function readSmallJson(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new Error("invalid body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let body = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) {
        await reader.cancel();
        throw new Error("too large");
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return JSON.parse(body);
  } finally {
    reader.releaseLock();
  }
}

export async function handler(req: Request): Promise<Response> {
  if (Deno.env.get("LIVIL_RECOMMENDATIONS_ENABLED") !== "1") return reply(503, { status: "unavailable" });
  if (req.method !== "POST") return reply(405, { status: "unavailable" });
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ") || auth.length > 8192) return reply(401, { status: "unauthorised" });
  const token = auth.slice(7).trim();
  if (!token) return reply(401, { status: "unauthorised" });
  if (req.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, { status: "invalid_request" });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) return reply(503, { status: "unavailable" });

    // Require a real signed-in user; the public anon key gets a 401 here.
    const viewer = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: auth } },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: userData, error: authError } = await viewer.auth.getUser(token);
    if (authError || !userData.user?.id || userData.user.is_anonymous === true) {
      return reply(401, { status: "unauthorised" });
    }

    let parsed: { track_id: string; limit: number };
    try {
      parsed = parseRequest(await readSmallJson(req));
    } catch {
      return reply(400, { status: "invalid_request" });
    }
    const { track_id: seed, limit } = parsed;

    // Both track and post select policies apply as the viewer; a taken-down
    // upload may be visible to its uploader under RLS, so exclude it explicitly.
    async function visibleRows(ids: string[]) {
      const [tracks, posts] = await Promise.all([
        viewer
          .from("tracks")
          .select("id,uploader_id,media_kind,taken_down_at")
          .in("id", ids)
          .eq("media_kind", "audio")
          .is("taken_down_at", null),
        viewer
          .from("posts")
          .select("id,track_id,author_id,kind")
          .in("track_id", ids)
          .eq("kind", "upload"),
      ]);
      if (tracks.error || posts.error) throw new Error("visibility query failed");
      return { tracks: tracks.data as Track[], posts: posts.data as Post[] };
    }

    const seedVisible = (rows: { tracks: Track[]; posts: Post[] }) =>
      rows.tracks.some(
        (t) =>
          t.id === seed &&
          t.media_kind === "audio" &&
          t.taken_down_at === null &&
          rows.posts.some((p) => p.track_id === t.id && p.author_id === t.uploader_id && p.kind === "upload"),
      );

    if (!seedVisible(await visibleRows([seed]))) return reply(404, { status: "not_found" });

    // Query ranked candidates via service_role (returns IDs + similarity only).
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: rpcData, error: rpcError } = await admin.rpc("recommend_tracks", {
      p_track_id: seed,
      p_limit: MAX_CANDIDATES,
    });
    if (rpcError) return reply(503, { status: "unavailable" });

    if (!Array.isArray(rpcData) || rpcData.length === 0) {
      const { data: statusData, error: statusError } = await admin.rpc("rec_service_track_status", {
        p_track_id: seed,
      });
      if (statusError) return reply(503, { status: "unavailable" });
      return reply(200, {
        status: statusData === "succeeded" ? "ok" : "not_ready",
        track_id: seed,
        model_version: MODEL,
        results: [],
      });
    }

    const candidates = validateCandidates(rpcData, seed);
    const rows = await visibleRows([seed, ...candidates.map((c) => c.track_id)]);
    if (!seedVisible(rows)) return reply(404, { status: "not_found" });

    return reply(200, {
      status: "ok",
      track_id: seed,
      model_version: MODEL,
      results: filterVisible(candidates, rows.tracks, rows.posts, limit),
    });
  } catch {
    return reply(503, { status: "unavailable" });
  }
}
