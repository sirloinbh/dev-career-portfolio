-- Company themes (issue #464, epic #457, decision record docs/decisions/0004-company-themes.md): design tokens taken
-- from a company's homepage. A theme optionally belongs to an application; deleting the application keeps the theme.
-- Every statement is safe to run twice.
CREATE TABLE IF NOT EXISTS company_themes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint REFERENCES applications (id) ON DELETE SET NULL,
  homepage_url text NOT NULL CHECK (char_length(homepage_url) <= 500 AND homepage_url ~* '^https?://'),
  -- JSON text, not jsonb: the data export file allows only text, numbers, booleans and lists as cell values.
  tokens text NOT NULL CHECK (char_length(tokens) <= 20000 AND pg_input_is_valid(tokens, 'jsonb') AND left(ltrim(tokens), 1) = '{'),
  source_notes text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_themes_application_idx ON company_themes (application_id);
