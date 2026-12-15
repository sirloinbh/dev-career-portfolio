-- Job postings (issue #440, epic #439): the shortlist of postings being considered, before any application exists.
-- It is a separate table from applications; starting an application from a posting copies its fields later (#446).
-- Every statement is safe to run twice.
CREATE TABLE IF NOT EXISTS job_postings (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company text NOT NULL,
  company_group text,
  position text NOT NULL,
  company_size text NOT NULL DEFAULT 'unknown'
    CONSTRAINT job_postings_company_size_check CHECK (company_size IN ('large', 'mid_sized', 'small', 'unknown')),
  company_kind text,
  watch text CONSTRAINT job_postings_watch_check CHECK (watch IN ('interest', 'similar')),
  fit text CONSTRAINT job_postings_fit_check CHECK (fit IN ('high', 'medium', 'low_to_medium', 'entry_level', 'unverified')),
  -- A real deadline is a moment (the API reads and writes Asia/Seoul); rolling and check_posting have none.
  deadline_kind text NOT NULL DEFAULT 'check_posting'
    CONSTRAINT job_postings_deadline_kind_check CHECK (deadline_kind IN ('date', 'rolling', 'check_posting')),
  deadline_at timestamptz,
  selection_process text,
  test_status text NOT NULL DEFAULT 'unknown'
    CONSTRAINT job_postings_test_status_check CHECK (test_status IN ('none', 'has_test', 'unknown')),
  experience text,
  min_years integer CONSTRAINT job_postings_min_years_check CHECK (min_years BETWEEN 0 AND 60),
  max_years integer CONSTRAINT job_postings_max_years_check CHECK (max_years BETWEEN 0 AND 60),
  duties text,
  technologies text[] NOT NULL DEFAULT '{}',
  memo text,
  location text,
  salary text,
  salary_min integer CONSTRAINT job_postings_salary_min_check CHECK (salary_min >= 0),
  salary_max integer CONSTRAINT job_postings_salary_max_check CHECK (salary_max >= 0),
  salary_tag text,
  source text NOT NULL DEFAULT 'other'
    CONSTRAINT job_postings_source_check CHECK (source IN ('wanted', 'jobkorea', 'company_site', 'headhunter', 'other')),
  posting_url text,
  status text NOT NULL DEFAULT 'considering'
    CONSTRAINT job_postings_status_check CHECK (status IN ('considering', 'skipped')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_postings_deadline_rule CHECK ((deadline_kind = 'date') = (deadline_at IS NOT NULL)),
  CONSTRAINT job_postings_years_order CHECK (min_years IS NULL OR max_years IS NULL OR min_years <= max_years),
  CONSTRAINT job_postings_salary_order CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max),
  CONSTRAINT job_postings_posting_url_web CHECK (posting_url IS NULL OR posting_url ~* '^https?://'),
  CONSTRAINT job_postings_technologies_check CHECK (cardinality(technologies) <= 30),
  CONSTRAINT job_postings_posting_url_key UNIQUE (posting_url)
);

-- Text limits like the other tables (#136): required text is non-blank, optional text is NULL or non-blank.
DO $$
DECLARE
  item record;
  cname text;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('company', 100, true),
      ('company_group', 100, false),
      ('position', 100, true),
      ('company_kind', 50, false),
      ('selection_process', 500, false),
      ('experience', 200, false),
      ('duties', 2000, false),
      ('memo', 2000, false),
      ('location', 200, false),
      ('salary', 200, false),
      ('salary_tag', 100, false),
      ('posting_url', 500, false)
    ) AS limits (column_name, max_length, required)
  LOOP
    cname := 'job_postings_' || item.column_name || '_text';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = cname) THEN
      EXECUTE format(
        'ALTER TABLE job_postings ADD CONSTRAINT %I CHECK (%s)',
        cname,
        format(
          CASE WHEN item.required THEN 'btrim(%1$I) <> '''' AND char_length(%1$I) <= %2$s'
               ELSE '%1$I IS NULL OR (btrim(%1$I) <> '''' AND char_length(%1$I) <= %2$s)' END,
          item.column_name,
          item.max_length
        )
      );
    END IF;
  END LOOP;
END
$$;

CREATE INDEX IF NOT EXISTS job_postings_deadline_idx ON job_postings (deadline_at) WHERE deadline_at IS NOT NULL;
