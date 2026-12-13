-- FUTURE DESIGN ONLY: Not active in the public GitHub Pages V7 no-login release.
-- MUSIC NM Production Proof — future Cloudflare D1 schema
-- Apply only after the new owner Cloudflare account is established and the
-- Worker has authenticated Firebase ID-token verification + member ownership checks.
-- Never expose D1 credentials or HMAC secrets to the browser.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS production_proofs (
  proof_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  track_id TEXT NOT NULL,
  task_id TEXT,
  work_title TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'unknown',
  model_name TEXT NOT NULL DEFAULT '',
  work_type TEXT NOT NULL DEFAULT 'undetermined',
  credit_source TEXT NOT NULL DEFAULT 'unknown',
  client_created_at TEXT,
  server_received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  audio_sha256 TEXT,
  manifest_sha256 TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  receipt_signature TEXT NOT NULL,
  receipt_key_version TEXT NOT NULL DEFAULT 'v1',
  record_status TEXT NOT NULL DEFAULT 'recorded',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(owner_uid, track_id)
);

CREATE INDEX IF NOT EXISTS idx_proofs_owner_created
  ON production_proofs(owner_uid, server_received_at DESC);
CREATE INDEX IF NOT EXISTS idx_proofs_audio_hash
  ON production_proofs(audio_sha256);
CREATE INDEX IF NOT EXISTS idx_proofs_task
  ON production_proofs(owner_uid, task_id);

CREATE TABLE IF NOT EXISTS production_proof_events (
  event_id TEXT PRIMARY KEY,
  proof_id TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  event_type TEXT NOT NULL,
  event_payload_json TEXT NOT NULL,
  client_event_at TEXT,
  server_received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  previous_event_hash TEXT,
  event_hash TEXT NOT NULL,
  receipt_signature TEXT NOT NULL,
  FOREIGN KEY(proof_id) REFERENCES production_proofs(proof_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_proof_events_owner_time
  ON production_proof_events(owner_uid, server_received_at ASC);
CREATE INDEX IF NOT EXISTS idx_proof_events_proof_time
  ON production_proof_events(proof_id, server_received_at ASC);

CREATE TABLE IF NOT EXISTS production_proof_attachments (
  attachment_id TEXT PRIMARY KEY,
  proof_id TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_object_key TEXT,
  client_captured_at TEXT,
  server_received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(proof_id) REFERENCES production_proofs(proof_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_proof_attachments_owner
  ON production_proof_attachments(owner_uid, proof_id);

-- Important server-side controls to implement in Worker before enabling writes:
-- 1. Verify Firebase ID token signature, issuer, audience, expiry, and email_verified.
-- 2. Read active/revoked member status from D1 on EVERY protected request.
-- 3. Derive owner_uid from the verified token; never trust owner_uid from client JSON.
-- 4. Use prepared statements and strict field allow-lists.
-- 5. Compute manifest_sha256 on the server from canonicalized JSON.
-- 6. Sign (proof_id || owner_uid || server_received_at || manifest_sha256)
--    with HMAC-SHA256 using a Worker Secret named SONGNMFY_PROOF_HMAC_SECRET.
-- 7. Never store or log raw provider API keys, Firebase tokens, passwords, or secrets.
-- 8. Keep append-only events: deny UPDATE/DELETE routes to members; corrections are new events.
-- 9. Enforce uniqueness and per-member ownership in every read/write query.
-- 10. Add rate limits and file-size limits; keep large audio in user storage/R2 rather than D1.
