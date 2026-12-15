-- Company themes (issue #465, epic #457): keep the tokens as they were first read from the homepage, so the editor can
-- reset a hand-edited theme to them. NULL for a theme made by hand. JSON text like `tokens` (see migration 036).
-- Every statement is safe to run twice.
ALTER TABLE company_themes ADD COLUMN IF NOT EXISTS extracted_tokens text;

ALTER TABLE company_themes DROP CONSTRAINT IF EXISTS company_themes_extracted_tokens_check;
ALTER TABLE company_themes ADD CONSTRAINT company_themes_extracted_tokens_check CHECK (
  extracted_tokens IS NULL
  OR (char_length(extracted_tokens) <= 20000 AND pg_input_is_valid(extracted_tokens, 'jsonb') AND left(ltrim(extracted_tokens), 1) = '{')
);
