-- Per-user data (#353, epic sirloinbh/project-standards#1321). Every table of user data gets a user_id and a row-level
-- security policy: a request sees and writes only the rows of app.user_id, the user the API sets per connection.
--
-- The rows that exist today belong to the owner. Their id is the database setting app.owner_id, set once on the server
-- (ALTER DATABASE career SET app.owner_id = '<shared-auth user id>'); this file fails, and changes nothing, when rows
-- exist and it is not set. The default of user_id is the connection's app.user_id, so an INSERT needs no change; outside
-- a request (tests, local runs) the default is 'local'.
--
-- Shared on purpose, no user_id: the Level module tables (central module, owner only in the API).
DO $$
DECLARE
  owner text := nullif(current_setting('app.owner_id', true), '');
  tbl text;
  missing bigint;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'app_settings', 'educations', 'careers', 'projects', 'skills', 'certifications', 'applications', 'interviews',
    'cover_letter_questions', 'application_status_history', 'project_skills', 'application_projects', 'attachments',
    'application_forms', 'resume_drafts', 'branding_links', 'search_notes', 'search_note_follow_ups', 'company_themes',
    'application_tailoring', 'application_resume_variants', 'share_links', 'audit_log'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS user_id text', tbl);
    EXECUTE format('SELECT count(*) FROM %I WHERE user_id IS NULL', tbl) INTO missing;
    IF missing > 0 AND owner IS NULL THEN
      RAISE EXCEPTION 'app.owner_id is not set, but % has % rows to give to the owner', tbl, missing;
    END IF;
    EXECUTE format('UPDATE %I SET user_id = $1 WHERE user_id IS NULL', tbl) USING owner;
    EXECUTE format(
      'ALTER TABLE %I ALTER COLUMN user_id SET DEFAULT coalesce(nullif(current_setting(''app.user_id'', true), ''''), ''local'')',
      tbl);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN user_id SET NOT NULL', tbl);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (user_id)', tbl || '_user_id_idx', tbl);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', tbl || '_user_isolation', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (user_id = current_setting(''app.user_id'', true)) WITH CHECK (user_id = current_setting(''app.user_id'', true))',
      tbl || '_user_isolation', tbl);
  END LOOP;
END
$$;

-- A visitor with a share link has no user. This policy lets one read of share_links through: the row whose token hash
-- the visitor's request names (app.share_token_hash, set for one transaction), nothing else. The route then reads the
-- shared records as the person who made the link.
DROP POLICY IF EXISTS share_links_public_lookup ON share_links;
CREATE POLICY share_links_public_lookup ON share_links FOR SELECT
  USING (token_hash = current_setting('app.share_token_hash', true));

-- "One per person" keys now include the person.
DROP INDEX IF EXISTS skills_name_unique;
CREATE UNIQUE INDEX skills_name_unique ON skills (user_id, lower(name));
DROP INDEX IF EXISTS applications_posting_url_key;
CREATE UNIQUE INDEX applications_posting_url_key ON applications (user_id, posting_url);
DROP INDEX IF EXISTS certifications_cert_manager_id_key;
CREATE UNIQUE INDEX certifications_cert_manager_id_key ON certifications (user_id, cert_manager_id);
ALTER TABLE app_settings DROP CONSTRAINT app_settings_pkey;
ALTER TABLE app_settings ADD PRIMARY KEY (user_id, key);
