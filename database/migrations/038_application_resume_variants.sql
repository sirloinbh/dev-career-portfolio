-- Tailored resume variants of an application (issue #460): the Markdown text and its coverage report. Several
-- versions per application, newest first; the Home resume (app_settings) stays the base and is never changed.
-- Deleting the application removes its variants. Every statement is safe to run twice.
CREATE TABLE IF NOT EXISTS application_resume_variants (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint NOT NULL REFERENCES applications (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 50000),
  -- The coverage report as JSON text (a list of objects): the data export carries only flat values and lists of them.
  coverage text NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(coverage::jsonb) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS application_resume_variants_application_idx
  ON application_resume_variants (application_id, id DESC);
