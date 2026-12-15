CREATE TABLE account_profiles (
  account_id TEXT PRIMARY KEY NOT NULL,
  clerk_user_id TEXT NOT NULL UNIQUE,
  nickname TEXT NOT NULL CHECK (length(CAST(nickname AS BLOB)) BETWEEN 1 AND 1024)
);
