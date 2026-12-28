import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import {
  extractTrackObjectPath,
  mapAzureError,
  parseTrackRequest,
  resolveMode,
  validateEmbeddingResult,
} from "./app.ts";

const id = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const SUPABASE_URL = "https://exampleproject.supabase.co";

Deno.test("resolveMode defaults to off and rejects unknown values", () => {
  assertEquals(resolveMode(undefined), "off");
  assertEquals(resolveMode(" OFF "), "off");
  assertEquals(resolveMode("offline"), "offline");
  assertEquals(resolveMode("Azure"), "azure");
  assertEquals(resolveMode("local"), null);
});

Deno.test("parseTrackRequest accepts only a valid track_id", () => {
  assertEquals(parseTrackRequest({ track_id: id(1).toUpperCase() }), id(1));
  for (const bad of [null, [], {}, { track_id: "nope" }, { track_id: id(1), extra: 1 }]) {
    assertThrows(() => parseTrackRequest(bad));
  }
});

Deno.test("extractTrackObjectPath accepts audio.* and media.* under tracks-media only", () => {
  const base = `${SUPABASE_URL}/storage/v1/object/public/tracks-media/${id(1)}/${id(2)}`;
  assertEquals(extractTrackObjectPath(`${base}/audio.mp3`, SUPABASE_URL), `${id(1)}/${id(2)}/audio.mp3`);
  assertEquals(extractTrackObjectPath(`${base}/media.m4a`, SUPABASE_URL), `${id(1)}/${id(2)}/media.m4a`);
  for (const bad of [
    `https://evil.example/storage/v1/object/public/tracks-media/${id(1)}/${id(2)}/audio.mp3`,
    `${SUPABASE_URL}/storage/v1/object/public/other/${id(1)}/${id(2)}/audio.mp3`,
    `${base}/other.mp3`,
    `${base}/media.mp3?token=1`,
    `${SUPABASE_URL}/storage/v1/object/public/tracks-media/${id(1)}/../${id(2)}/audio.mp3`,
  ]) {
    assertThrows(() => extractTrackObjectPath(bad, SUPABASE_URL));
  }
});

Deno.test("validateEmbeddingResult enforces model, 522 dims, finiteness, and unit norm", () => {
  const unit = [1, ...Array(521).fill(0)];
  assertEquals(
    validateEmbeddingResult({ model_version: "clap-probe-v1", dimension: 522, embedding: unit }).length,
    522,
  );
  for (const bad of [
    { model_version: "other", dimension: 522, embedding: unit },
    { model_version: "clap-probe-v1", dimension: 522, embedding: [1, 0] },
    { model_version: "clap-probe-v1", dimension: 522, embedding: [2, ...Array(521).fill(0)] },
    { model_version: "clap-probe-v1", dimension: 522, embedding: [NaN, ...Array(521).fill(0)] },
  ]) {
    assertThrows(() => validateEmbeddingResult(bad));
  }
});

Deno.test("mapAzureError maps HTTP statuses to allowed track_embeddings error codes", () => {
  assertEquals(mapAzureError(422), "unsupported_media");
  assertEquals(mapAzureError(413), "resource_limit");
  assertEquals(mapAzureError(502), "download_failed");
  assertEquals(mapAzureError(500), "inference_failed");
});
