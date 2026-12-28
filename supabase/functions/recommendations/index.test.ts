import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import {
  filterVisible,
  parseRequest,
  validateCandidates,
  type Candidate,
  type Post,
  type Track,
} from "./app.ts";

const id = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const make = (i: number, similarity: number): Candidate => ({ track_id: id(i), post_id: id(i + 100), similarity });

Deno.test("filters viewer-invisible, removed, spoofed and stale posts; restores order", () => {
  const candidates = [make(1, 0.5), make(2, 0.99), make(3, 0.98), make(4, 0.97), make(5, 0.9), make(6, 0.96)];
  const tracks: Track[] = [1, 3, 4, 5, 6].map((i) => ({
    id: id(i),
    uploader_id: id(200),
    media_kind: "audio",
    taken_down_at: i === 6 ? "removed" : null,
  }));
  const posts: Post[] = [1, 2, 3, 4, 5, 6].map((i) => ({
    id: id(i === 3 ? 999 : i + 100),
    track_id: id(i),
    author_id: id(i === 4 ? 201 : 200),
    kind: "upload",
  }));
  assertEquals(filterVisible(candidates, tracks, posts, 3), [make(5, 0.9), make(1, 0.5)]);
});

Deno.test("rejects duplicate, seed, out-of-range and malformed candidates", () => {
  for (const candidate of [[make(1, 0.3), make(1, 0.4)], [make(10, 0.5)], [make(1, 2)], [{ track_id: "no" }]]) {
    assertThrows(() => validateCandidates(candidate, id(10)));
  }
});

Deno.test("parses track_id and optional limit with strict bounds", () => {
  assertEquals(parseRequest({ track_id: id(1).toUpperCase() }), { track_id: id(1), limit: 10 });
  assertEquals(parseRequest({ track_id: id(1), limit: 5 }), { track_id: id(1), limit: 5 });
  assertEquals(parseRequest({ track_id: id(1), limit: 50 }), { track_id: id(1), limit: 50 });
  for (const bad of [
    null,
    [],
    {},
    { track_id: "not-a-uuid" },
    { track_id: id(1), limit: 0 },
    { track_id: id(1), limit: 51 },
    { track_id: id(1), limit: 3.5 },
    { track_id: id(1), limit: "5" },
    { track_id: id(1), extra: true },
  ]) {
    assertThrows(() => parseRequest(bad));
  }
});
