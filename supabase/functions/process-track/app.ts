// Ingestion Edge Function triggered after insert on public.posts (kind = 'upload')
// or by rec_catchup_dispatch(). Deploy with --no-verify-jwt: authentication is
// enforced via constant-time X-Ingest-Key matching Vault secret
// `rec_process_track_ingest_key`.
//
// EMBEDDING_MODE:
//   off     (default) — no-op (200), no claim or external call
//   offline           — leave unembedded for batch worker (202), no external call
//   azure             — claim, sign 5-min URL, call Azure /embed-url, store vector
import { createClient } from "jsr:@supabase/supabase-js@2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AZURE_ORIGIN = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+\.azurecontainerapps\.io$/;
const FILENAME_RE = /^(audio|media)(\.[a-zA-Z0-9]+){1,3}$/;
const BUCKET = "tracks-media";
const MODEL = "clap-probe-v1";
const VECTOR_DIM = 522;
const ALLOWED_MODES = new Set(["off", "offline", "azure"] as const);

export type EmbeddingMode = "off" | "offline" | "azure";
export type FinishErrorCode =
  | "download_failed"
  | "unsupported_media"
  | "resource_limit"
  | "inference_failed"
  | "invalid_embedding";

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function keysMatch(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const l = new Uint8Array(left);
  const r = new Uint8Array(right);
  let diff = 0;
  for (let i = 0; i < l.length; i++) diff |= l[i] ^ r[i];
  return diff === 0;
}

export function resolveMode(raw: string | undefined): EmbeddingMode | null {
  const mode = (raw ?? "off").trim().toLowerCase();
  return ALLOWED_MODES.has(mode as EmbeddingMode) ? (mode as EmbeddingMode) : null;
}

export function parseTrackRequest(raw: unknown): string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("invalid body");
  }
  const obj = raw as Record<string, unknown>;
  if (Object.keys(obj).some((k) => k !== "track_id")) {
    throw new Error("unexpected field");
  }
  if (typeof obj.track_id !== "string" || !UUID.test(obj.track_id)) {
    throw new Error("invalid track_id");
  }
  return obj.track_id.toLowerCase();
}

export function extractTrackObjectPath(mediaUrl: string, supabaseUrl: string): string {
  const expectedOrigin = new URL(supabaseUrl).origin;
  const parsed = new URL(mediaUrl);
  const prefix = `/storage/v1/object/public/${BUCKET}/`;
  if (parsed.origin !== expectedOrigin || parsed.search || parsed.hash || !parsed.pathname.startsWith(prefix)) {
    throw new Error("invalid storage url");
  }
  const objectPath = decodeURIComponent(parsed.pathname.slice(prefix.length));
  if (!objectPath || objectPath.includes("\\") || objectPath.includes("%")) {
    throw new Error("invalid object path");
  }
  const parts = objectPath.split("/");
  if (parts.length !== 3 || parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error("invalid object layout");
  }
  if (!UUID.test(parts[0]) || !UUID.test(parts[1]) || !FILENAME_RE.test(parts[2])) {
    throw new Error("invalid object filename");
  }
  return objectPath;
}

export function mapAzureError(status: number): FinishErrorCode {
  if (status === 400 || status === 415 || status === 422) return "unsupported_media";
  if (status === 413) return "resource_limit";
  if (status === 502) return "download_failed";
  return "inference_failed";
}

export function validateEmbeddingResult(raw: unknown): number[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("invalid payload");
  }
  const r = raw as Record<string, unknown>;
  if (r.model_version !== MODEL || r.dimension !== VECTOR_DIM) {
    throw new Error("model mismatch");
  }
  if (!Array.isArray(r.embedding) || r.embedding.length !== VECTOR_DIM) {
    throw new Error("dimension mismatch");
  }
  let sumSq = 0;
  for (const x of r.embedding) {
    if (typeof x !== "number" || !Number.isFinite(x)) throw new Error("non-finite value");
    sumSq += x * x;
  }
  // Matches Postgres check: abs(1.0 + (embedding <#> embedding)) <= 0.001
  if (Math.abs(1.0 - sumSq) > 0.001) {
    throw new Error("not unit normalized");
  }
  return r.embedding as number[];
}

async function readSmallJson(req: Request): Promise<unknown> {
  const reader = req.body?.getReader();
  if (!reader) throw new Error("missing body");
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
  if (req.method !== "POST") return reply(405, { status: "method_not_allowed" });

  const ingestKey = Deno.env.get("LIVIL_INGEST_KEY");
  if (!ingestKey) return reply(503, { status: "unavailable" });
  const suppliedKey = req.headers.get("X-Ingest-Key") ?? "";
  if (!(await keysMatch(suppliedKey, ingestKey))) return reply(401, { status: "unauthorised" });

  if (req.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, { status: "invalid_request" });
  }

  let trackId: string;
  try {
    trackId = parseTrackRequest(await readSmallJson(req));
  } catch {
    return reply(400, { status: "invalid_request" });
  }

  const mode = resolveMode(Deno.env.get("EMBEDDING_MODE"));
  if (!mode) return reply(503, { status: "unavailable", error: "invalid_embedding_mode" });
  if (mode === "off") return reply(200, { status: "disabled", mode, track_id: trackId });
  if (mode === "offline") return reply(202, { status: "deferred_offline", mode, track_id: trackId });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const azureUrl = (Deno.env.get("LIVIL_AZURE_URL") ?? "").replace(/\/+$/, "");
  const azureKey = Deno.env.get("LIVIL_AZURE_API_KEY");
  if (!supabaseUrl || !serviceRoleKey || !AZURE_ORIGIN.test(azureUrl) || !azureKey) {
    return reply(503, { status: "unavailable" });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const { data: claimedRows, error: claimError } = await admin.rpc("rec_service_claim_track", {
    p_track_id: trackId,
  });
  if (claimError) return reply(500, { status: "claim_failed", track_id: trackId });

  const claim = Array.isArray(claimedRows) ? claimedRows[0] : null;
  if (!claim?.lease_token || typeof claim.media_url !== "string") {
    const { data: statusData } = await admin.rpc("rec_service_track_status", {
      p_track_id: trackId,
    });
    return reply(200, { status: statusData ?? "skipped", track_id: trackId });
  }

  let errorCode: FinishErrorCode = "download_failed";
  try {
    const objectPath = extractTrackObjectPath(claim.media_url, supabaseUrl);
    const { data: signed, error: signError } = await admin.storage
      .from(BUCKET)
      .createSignedUrl(objectPath, 300);
    if (signError || !signed?.signedUrl) {
      throw new Error("sign_failed");
    }

    errorCode = "inference_failed";
    const azureResp = await fetch(`${azureUrl}/embed-url`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": azureKey,
      },
      body: JSON.stringify({ url: signed.signedUrl }),
      signal: AbortSignal.timeout(120000),
      redirect: "error",
    });

    if (!azureResp.ok) {
      errorCode = mapAzureError(azureResp.status);
      throw new Error("azure_error");
    }

    errorCode = "invalid_embedding";
    const vector = validateEmbeddingResult(await azureResp.json());

    const { data: saved, error: finishError } = await admin.rpc("rec_service_finish_track", {
      p_track_id: trackId,
      p_lease_token: claim.lease_token,
      p_embedding: `[${vector.join(",")}]`,
      p_error_code: null,
    });
    if (finishError || saved !== true) {
      return reply(409, { status: "lease_not_accepted", track_id: trackId });
    }

    return reply(200, {
      status: "succeeded",
      mode,
      track_id: trackId,
      model_version: MODEL,
    });
  } catch {
    await admin.rpc("rec_service_finish_track", {
      p_track_id: trackId,
      p_lease_token: claim.lease_token,
      p_embedding: null,
      p_error_code: errorCode,
    });
    return reply(502, { status: "failed", error: errorCode, track_id: trackId });
  }
}
