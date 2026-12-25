ALTER TABLE pending_signup_terms ADD COLUMN clerk_user_id TEXT;
CREATE UNIQUE INDEX pending_signup_terms_user ON pending_signup_terms (clerk_user_id);
CREATE INDEX pending_signup_terms_accepted_at ON pending_signup_terms (accepted_at);
