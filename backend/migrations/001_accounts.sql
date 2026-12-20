CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), username text UNIQUE, display_name text NOT NULL,
 email_normalized text UNIQUE, password_hash text, avatar_object_key text, color_key text,
 role text NOT NULL DEFAULT 'player' CHECK(role IN ('player','admin')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','deletion_pending','anonymized')),
 account_verified_at timestamptz, account_verified_by uuid REFERENCES users(id),
 verification_prompt_seen_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), last_login_at timestamptz,
 CHECK(username IS NULL OR username=lower(username)), CHECK(email_normalized IS NULL OR email_normalized=lower(email_normalized)),
 CHECK(status='anonymized' OR (username IS NOT NULL AND email_normalized IS NOT NULL AND password_hash IS NOT NULL))
);
CREATE TABLE auth_sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id), session_token_hash text UNIQUE NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz, user_agent_digest text, last_seen_at timestamptz, CHECK(expires_at>created_at));
CREATE INDEX auth_sessions_user_idx ON auth_sessions(user_id);
CREATE TABLE account_deletion_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES users(id),requested_at timestamptz NOT NULL DEFAULT now(),processed_at timestamptz,status text NOT NULL,pseudonymization_policy_version text);
CREATE TABLE privacy_policy_versions(version text PRIMARY KEY,published_at timestamptz NOT NULL);
CREATE TABLE accepted_terms(user_id uuid REFERENCES users(id),policy_version text REFERENCES privacy_policy_versions(version),accepted_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,policy_version));
