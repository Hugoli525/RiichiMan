ALTER TABLE account_profiles ADD COLUMN terms_version TEXT;
ALTER TABLE account_profiles ADD COLUMN terms_accepted_at INTEGER
  CHECK (
    (terms_version IS NULL AND terms_accepted_at IS NULL)
    OR (terms_version IS NOT NULL AND terms_accepted_at IS NOT NULL AND terms_accepted_at > 0)
  );

CREATE TABLE pending_signup_terms (
  clerk_signup_id TEXT PRIMARY KEY NOT NULL,
  receipt_id TEXT NOT NULL UNIQUE,
  terms_version TEXT NOT NULL,
  accepted_at INTEGER NOT NULL CHECK (accepted_at > 0)
);
