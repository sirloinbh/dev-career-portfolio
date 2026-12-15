-- Job postings live in applications (issue #440, epic #439; user decision 2026-12-16): a posting on the shortlist is an
-- application in the new first stage `considering`, before `drafting`. The posting columns of the shortlist
-- spreadsheet are added to applications. Every statement is safe to run twice.

-- 1. The new stage, in applications and in the status history.
ALTER TABLE applications DROP CONSTRAINT IF EXISTS applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check CHECK (
  status IN ('considering', 'drafting', 'submitted', 'document_passed', 'first_interview', 'second_interview', 'offer', 'rejected', 'withdrawn')
);
ALTER TABLE application_status_history DROP CONSTRAINT IF EXISTS application_status_history_from_status_check;
ALTER TABLE application_status_history ADD CONSTRAINT application_status_history_from_status_check CHECK (
  from_status IS NULL OR from_status IN ('considering', 'drafting', 'submitted', 'document_passed', 'first_interview', 'second_interview', 'offer', 'rejected', 'withdrawn')
);
ALTER TABLE application_status_history DROP CONSTRAINT IF EXISTS application_status_history_status_check;
ALTER TABLE application_status_history ADD CONSTRAINT application_status_history_status_check CHECK (
  status IN ('considering', 'drafting', 'submitted', 'document_passed', 'first_interview', 'second_interview', 'offer', 'rejected', 'withdrawn')
);

-- 2. The posting columns. Existing rows get the defaults and keep everything else.
ALTER TABLE applications ADD COLUMN IF NOT EXISTS company_group text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS company_size text NOT NULL DEFAULT 'unknown';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS company_kind text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS watch text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS fit text;
-- `deadline` (a date, already there) is the day; `deadline_time` is the time of day in Asia/Seoul, NULL = no time.
-- `date` also covers an application with no deadline at all, as before.
ALTER TABLE applications ADD COLUMN IF NOT EXISTS deadline_kind text NOT NULL DEFAULT 'date';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS deadline_time time;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS selection_process text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS test_status text NOT NULL DEFAULT 'unknown';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS experience text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS min_years integer;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS max_years integer;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS duties text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS technologies text[] NOT NULL DEFAULT '{}';
ALTER TABLE applications ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS salary text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS salary_min integer;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS salary_max integer;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS salary_tag text;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'other';

-- 3. Rules. A constraint is dropped and added again so a second run succeeds.
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('applications_company_size_check', $c$company_size IN ('large', 'mid_sized', 'small', 'unknown')$c$),
      ('applications_watch_check', $c$watch IS NULL OR watch IN ('interest', 'similar')$c$),
      ('applications_fit_check', $c$fit IS NULL OR fit IN ('high', 'medium', 'low_to_medium', 'entry_level', 'unverified')$c$),
      ('applications_deadline_kind_check', $c$deadline_kind IN ('date', 'rolling', 'check_posting')$c$),
      ('applications_test_status_check', $c$test_status IN ('none', 'has_test', 'unknown')$c$),
      ('applications_source_check', $c$source IN ('wanted', 'jobkorea', 'company_site', 'headhunter', 'other')$c$),
      -- Only a `date` deadline has a day and a time.
      ('applications_deadline_rule', $c$deadline_kind = 'date' OR (deadline IS NULL AND deadline_time IS NULL)$c$),
      ('applications_deadline_time_rule', $c$deadline_time IS NULL OR deadline IS NOT NULL$c$),
      ('applications_years_range', $c$(min_years IS NULL OR min_years BETWEEN 0 AND 60) AND (max_years IS NULL OR max_years BETWEEN 0 AND 60)$c$),
      ('applications_years_order', $c$min_years IS NULL OR max_years IS NULL OR min_years <= max_years$c$),
      ('applications_salary_range', $c$(salary_min IS NULL OR salary_min >= 0) AND (salary_max IS NULL OR salary_max >= 0)$c$),
      ('applications_salary_order', $c$salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max$c$),
      ('applications_technologies_check', $c$cardinality(technologies) <= 30$c$)
    ) AS rules (name, expression)
  LOOP
    EXECUTE format('ALTER TABLE applications DROP CONSTRAINT IF EXISTS %I', item.name);
    EXECUTE format('ALTER TABLE applications ADD CONSTRAINT %I CHECK (%s)', item.name, item.expression);
  END LOOP;
END
$$;

-- Text limits like the other columns (#136): NULL or non-blank text within the limit.
DO $$
DECLARE
  item record;
  cname text;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('company_group', 100),
      ('company_kind', 50),
      ('selection_process', 500),
      ('experience', 200),
      ('duties', 2000),
      ('location', 200),
      ('salary', 200),
      ('salary_tag', 100)
    ) AS limits (column_name, max_length)
  LOOP
    cname := 'applications_' || item.column_name || '_text';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = cname) THEN
      EXECUTE format(
        'ALTER TABLE applications ADD CONSTRAINT %1$I CHECK (%2$I IS NULL OR (btrim(%2$I) <> '''' AND char_length(%2$I) <= %3$s))',
        cname,
        item.column_name,
        item.max_length
      );
    END IF;
  END LOOP;
END
$$;

-- 4. One application per posting link. If rows that share a link already exist the index is skipped (and reported),
-- so the deploy does not fail on old data; the API still refuses a duplicate it can see.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM applications WHERE posting_url IS NOT NULL GROUP BY posting_url HAVING count(*) > 1) THEN
    RAISE NOTICE 'applications_posting_url_key skipped: some posting links are used more than once';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS applications_posting_url_key ON applications (posting_url);
  END IF;
END
$$;
