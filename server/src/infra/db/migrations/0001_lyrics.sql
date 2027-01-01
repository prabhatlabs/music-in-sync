-- Persistent lyrics cache (Neon Postgres).
-- Only the processed LyricsResult JSON is stored, as TEXT in lyrics.payload.
-- Lookups are exact primary-key probes:
--   * track_videos.video_id                  (many videos -> one track)
--   * track_search_keys(search_key, track_id) (pre-expanded duration keys)
-- Duration tolerance is expanded into search keys at write time, so reads
-- never scan or sort.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS lyrics (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_hash    text NOT NULL UNIQUE,
  payload         text NOT NULL CHECK (jsonb_typeof(payload::jsonb) = 'object'),
  payload_version smallint NOT NULL DEFAULT 1,
  status          text NOT NULL CHECK (status IN ('found', 'instrumental')),
  kind            text CHECK (kind IN ('synced', 'plain')),
  source          text NOT NULL CHECK (source IN ('lrclib', 'jiosaavn', 'youtube', 'lyrics.ovh')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lyrics_kind_matches_status CHECK (
    (status = 'found' AND kind IS NOT NULL)
    OR (status = 'instrumental' AND kind IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS tracks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_title  text NOT NULL,
  canonical_artist text NOT NULL,
  normalized_title text NOT NULL,
  normalized_artist text NOT NULL,
  -- Matched record duration: the tolerance anchor for expanded keys.
  duration_seconds int NOT NULL CHECK (duration_seconds > 0),
  lyrics_id        uuid NOT NULL REFERENCES lyrics(id) ON DELETE RESTRICT,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (normalized_title, normalized_artist, duration_seconds)
);

CREATE TABLE IF NOT EXISTS track_videos (
  video_id                 char(11) PRIMARY KEY
                             CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  track_id                 uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  observed_title           text NOT NULL,
  observed_artist          text NOT NULL,
  observed_duration_seconds int NOT NULL CHECK (observed_duration_seconds > 0),
  created_at               timestamptz NOT NULL DEFAULT now(),
  last_seen_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS track_videos_track_id_idx ON track_videos(track_id);

-- One row per (spelling x tolerated duration) -> track. search_key is the
-- sha256 of normalized_title + normalized_artist + duration_seconds.
-- The same search_key may map to several version tracks (PK includes track).
CREATE TABLE IF NOT EXISTS track_search_keys (
  search_key       text NOT NULL,
  normalized_title text NOT NULL,
  normalized_artist text NOT NULL,
  duration_seconds int NOT NULL CHECK (duration_seconds BETWEEN 1 AND 3600),
  track_id         uuid NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (search_key, track_id)
);
CREATE INDEX IF NOT EXISTS track_search_keys_track_id_idx ON track_search_keys(track_id);

-- Negative cache: pipeline matched nothing for these keys until expires_at.
CREATE TABLE IF NOT EXISTS lyrics_misses (
  search_key       text PRIMARY KEY,
  normalized_title text NOT NULL,
  normalized_artist text NOT NULL,
  duration_seconds int NOT NULL CHECK (duration_seconds BETWEEN 1 AND 3600),
  expires_at       timestamptz NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lyrics_misses_expires_idx ON lyrics_misses(expires_at);
