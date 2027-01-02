-- ============================================================================
-- Video size — so the player knows a video's shape before it loads
-- ============================================================================
--
-- WHY THIS EXISTS
--
-- The full-screen player fills the screen with a tall video and shows a landscape video
-- at its full width, above the song name (owner, 2027-01-02). The uploader's app reads the
-- size once and saves it here, so the player can choose before the video has loaded.
--
-- WHAT CHANGES
--
-- Two nullable columns on tracks: the picture's size in pixels AS SHOWN, i.e. after the
-- phone's rotation tag. Both set or both null. NULL means unknown — every existing row,
-- audio, and uploads from older apps — and the player then reads the size from the video
-- itself when it loads.
--
-- A display hint set by the uploader's client (owner-RLS `tracks_update_own`, like title).
-- Never proof of anything.
--
-- COMPATIBILITY
--
-- Add-only. Shipped apps never select or send these. New clients write them in a separate
-- best-effort update and read them in a separate fail-safe query, so either order of
-- migration and release works. Grants: none needed — tracks grants its roles at table
-- level, which covers new columns.
--
-- Reversible: drop the constraint and the two columns (loses only the saved sizes).

alter table public.tracks
  add column if not exists video_width integer,
  add column if not exists video_height integer;

alter table public.tracks drop constraint if exists tracks_video_size_check;
-- Spelled with IS NOT NULL: a CHECK passes on NULL, so a bare BETWEEN would let a width
-- without a height through.
alter table public.tracks add constraint tracks_video_size_check check (
  (video_width is null and video_height is null)
  or (
    video_width is not null and video_height is not null
    and video_width between 1 and 16384
    and video_height between 1 and 16384
  )
);

comment on column public.tracks.video_width is
  'Width in pixels as shown (after rotation), read by the uploading client. NULL = unknown; the player reads it from the video instead.';
comment on column public.tracks.video_height is
  'Height in pixels as shown (after rotation). Set together with video_width or not at all.';
