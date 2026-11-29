-- Certifications imported from Cert Manager (issue #297). cert_manager_id is the key of the Cert Manager record the
-- row was copied from; a re-import updates the row with the same key instead of adding a second one. Manually
-- entered rows keep NULL, and NULLs do not collide in the unique index.
ALTER TABLE certifications ADD COLUMN IF NOT EXISTS cert_manager_id text
  CHECK (cert_manager_id IS NULL OR char_length(cert_manager_id) BETWEEN 1 AND 300);

CREATE UNIQUE INDEX IF NOT EXISTS certifications_cert_manager_id_key ON certifications (cert_manager_id);
