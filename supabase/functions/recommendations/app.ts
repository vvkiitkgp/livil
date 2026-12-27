// Draft; deploy only after owner review, migrations, and explicit pilot approval.
// No service role, media URL, worker key or inference in this function.
import { createClient } from "jsr:@supabase/supabase-js@2";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ORIGIN = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\.azurecontainerapps\.io$/;
const MAX_CANDIDATES = 50;
const MODEL = "clap-probe-v1";

function isUuid(x: unknown): x is string {
  return typeof x === "string" && UUID.test(x);
}

export type Candidate = { track_id: string; post_id: string; similarity: number };
export type Track = { id: string; uploader_id: string; media_kind: string; taken_down_at: string | null };
export type Post = { id: string; track_id: string; author_id: string; kind: string };

export function validateCandidates(raw: unknown, seed: string): Candidate[] {
  if (!Array.isArray(raw) || raw.length > MAX_CANDIDATES) throw new Error("invalid candidates");
  const seen = new Set([seed]);
  return raw.map((r) => {
    if (!r || !isUuid(r.track_id) || !isUuid(r.post_id) || seen.has(r.track_id) ||
        typeof r.similarity !== "number" || !Number.isFinite(r.similarity) ||
        r.similarity < -1 || r.similarity > 1) throw new Error("invalid candidate");
    seen.add(r.track_id);
    return { track_id: r.track_id, post_id: r.post_id, similarity: r.similarity };
  });
}

// These rows MUST come from queries executed with the viewer's JWT, not a
// service-role query. Check genuine upload ownership and exact current post UUID.
export function filterVisible(candidates: Candidate[], tracks: Track[], posts: Post[], limit: number) {
  const byTrack = new Map(tracks.filter(t => t.media_kind === "audio" && t.taken_down_at === null).map(t => [t.id,t]));
  const byPost = new Map(posts.map(p => [p.id,p]));
  return candidates.filter(c => {
    const t = byTrack.get(c.track_id), p = byPost.get(c.post_id);
    return !!t && !!p && p.kind === "upload" && p.track_id === t.id && p.author_id === t.uploader_id;
  }).sort((a,b) => b.similarity - a.similarity || a.track_id.localeCompare(b.track_id)).slice(0,limit);
}

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status, headers: {"Content-Type":"application/json","Cache-Control":"no-store"},
  });
}

// Bound request bytes independently of Content-Length.
async function readSmallJson(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new Error("invalid body");
  const decoder = new TextDecoder("utf-8", {fatal:true});
  let body = "", size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) { await reader.cancel(); throw new Error("too large"); }
      body += decoder.decode(value,{stream:true});
    }
    body += decoder.decode();
    return JSON.parse(body);
  } finally { reader.releaseLock(); }
}

export async function handler(req: Request): Promise<Response> {
  // Fail closed while the private pilot is being reviewed; no web CORS is
  // permitted yet. Review actual approved app origins and abuse controls first.
  if (Deno.env.get("LIVIL_RECOMMENDATIONS_ENABLED") !== "1") return reply(503,{status:"unavailable"});
  if (req.method !== "POST") return reply(405,{status:"unavailable"});
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ") || auth.length > 8192) return reply(401,{status:"unauthorised"});
  if (req.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return reply(415,{status:"invalid_request"});
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const origin = Deno.env.get("LIVIL_RECOMMENDER_ORIGIN") ?? "";
    const queryKey = Deno.env.get("LIVIL_PRODUCTION_QUERY_KEY");
    if (!supabaseUrl || !anonKey || !ORIGIN.test(origin) || !queryKey) return reply(503,{status:"unavailable"});
    const viewer = createClient(supabaseUrl, anonKey, {
      global: { headers: {Authorization:auth} },
      auth: { autoRefreshToken:false, persistSession:false, detectSessionInUrl:false },
    });
    const {data: userData,error: authError} = await viewer.auth.getUser(auth.slice(7));
    if (authError || !userData.user) return reply(401,{status:"unauthorised"});
    let raw;
    try { raw = await readSmallJson(req); } catch { return reply(400,{status:"invalid_request"}); }
    if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
        Object.keys(raw).some(k => k !== "track_id") || !isUuid(raw.track_id))
      return reply(400,{status:"invalid_request"});
    const seed = raw.track_id;
    // Temporary pilot allowlist mirrors the database owner-approved setting.
    // No UUID of an unapproved track is sent to the outside provider.
    const approved = (Deno.env.get("LIVIL_RECOMMENDATIONS_APPROVED_TRACK_IDS") ?? "").split(",").map(s => s.trim());
    if (approved.length < 1 || approved.length > 3 || !approved.every(isUuid) ||
        new Set(approved).size !== approved.length) return reply(503,{status:"unavailable"});
    if (!approved.includes(seed)) return reply(200,{status:"not_ready",model_version:MODEL,results:[]});

    // Both track and post select policies apply as the viewer; a taken-down
    // upload may be visible to its uploader under RLS, so exclude it explicitly.
    async function visibleRows(ids: string[]) {
      const [tracks,posts] = await Promise.all([
        viewer.from("tracks").select("id,uploader_id,media_kind,taken_down_at").in("id",ids)
          .eq("media_kind","audio").is("taken_down_at",null),
        viewer.from("posts").select("id,track_id,author_id,kind").in("track_id",ids).eq("kind","upload"),
      ]);
      if (tracks.error || posts.error) throw new Error("visibility query failed");
      return {tracks: tracks.data as Track[], posts: posts.data as Post[]};
    }
    const seedVisible = (rows: {tracks:Track[];posts:Post[]}) =>
      rows.tracks.some(t => t.id === seed && t.media_kind === "audio" && t.taken_down_at === null &&
        rows.posts.some(p => p.track_id === t.id && p.author_id === t.uploader_id && p.kind === "upload"));
    if (!seedVisible(await visibleRows([seed]))) return reply(404,{status:"not_found"});

    // No viewer token or user ID leaves Supabase for Azure.
    const response = await fetch(origin + "/v1/similar", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(45000),
      headers:{"Authorization":"Bearer "+queryKey,"Content-Type":"application/json"},
      body:JSON.stringify({track_id:seed,limit:MAX_CANDIDATES}),
    });
    if (!response.ok) return reply(503,{status:"unavailable"});
    const data = await response.json();
    if (data?.model_version !== MODEL) return reply(503,{status:"unavailable"});
    if (data.status !== "ok") return reply(200,{status:"not_ready",model_version:MODEL,results:[]});
    const candidates = validateCandidates(data.results,seed).filter(c => approved.includes(c.track_id));
    const rows = await visibleRows([seed,...candidates.map(c=>c.track_id)]);
    if (!seedVisible(rows)) return reply(404,{status:"not_found"});
    return reply(200,{status:"ok",model_version:MODEL,results:filterVisible(candidates,rows.tracks,rows.posts,3)});
  } catch {
    return reply(503,{status:"unavailable"});
  }
}
