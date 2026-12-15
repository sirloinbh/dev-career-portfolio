-- Posting requirements of an application (issue #459): the posting text that was read or pasted and the three lists
-- the owner edited (requirements, preferred qualifications, duties). One record per application; deleting the
-- application removes it. Every statement is safe to run twice.
CREATE TABLE IF NOT EXISTS application_tailoring (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint NOT NULL UNIQUE REFERENCES applications (id) ON DELETE CASCADE,
  posting_url text CHECK (posting_url IS NULL OR char_length(posting_url) <= 2000),
  source text NOT NULL CHECK (source IN ('fetched', 'pasted')),
  posting_text text NOT NULL CHECK (char_length(posting_text) BETWEEN 1 AND 60000),
  requirements jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(requirements) = 'array'),
  preferred jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(preferred) = 'array'),
  duties jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(duties) = 'array'),
  fetched_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
