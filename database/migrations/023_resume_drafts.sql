-- Saved AI drafts of application form answers (issue #304): one row per question of a form, in display order.
-- ai_written marks text that the AI wrote (or revised), so the screen can say so after a reload. Deleting the form
-- removes its draft. The limits are the cover letter ones (500-character question, 5000-character answer, 10 per form).
CREATE TABLE IF NOT EXISTS resume_drafts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_form_id bigint NOT NULL REFERENCES application_forms (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position BETWEEN 0 AND 9),
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 500),
  answer text NOT NULL DEFAULT '' CHECK (char_length(answer) <= 5000),
  ai_written boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_form_id, position)
);
