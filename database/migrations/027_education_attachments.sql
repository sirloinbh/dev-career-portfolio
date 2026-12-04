-- An education item can hold a graduation certificate file and a transcript file (issue #294). A file now belongs to
-- exactly one of three owners, and a file of an education also says which kind it is. Only one file of each kind can
-- be kept per education: the API replaces the old one when a new one of the same kind arrives. Deleting the education
-- removes its files. Every statement is safe to run twice.
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS education_id bigint REFERENCES educations (id) ON DELETE CASCADE;
ALTER TABLE attachments ADD COLUMN IF NOT EXISTS kind text;

ALTER TABLE attachments DROP CONSTRAINT IF EXISTS attachments_one_owner;
ALTER TABLE attachments
  ADD CONSTRAINT attachments_one_owner
  CHECK (num_nonnulls(certification_id, project_id, education_id) = 1);

-- The kind is set for an education's file and for no other.
ALTER TABLE attachments DROP CONSTRAINT IF EXISTS attachments_kind_check;
ALTER TABLE attachments
  ADD CONSTRAINT attachments_kind_check
  CHECK (
    (education_id IS NULL AND kind IS NULL)
    OR (education_id IS NOT NULL AND kind IS NOT NULL AND kind IN ('graduation_certificate', 'transcript'))
  );

CREATE INDEX IF NOT EXISTS attachments_education_idx ON attachments (education_id);
CREATE UNIQUE INDEX IF NOT EXISTS attachments_education_kind_key
  ON attachments (education_id, kind) WHERE education_id IS NOT NULL;
