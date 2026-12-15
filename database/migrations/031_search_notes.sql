-- Search notes (issue #442): dated notes on how a posting list was gathered (sites checked, rules, left-out postings),
-- each with an optional list of follow-ups that can be ticked off. Deleting a note removes its follow-ups.
-- Every statement is safe to run twice.
CREATE TABLE IF NOT EXISTS search_notes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  note_date date NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text CHECK (body IS NULL OR char_length(body) <= 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS search_note_follow_ups (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  search_note_id bigint NOT NULL REFERENCES search_notes (id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS search_notes_date_idx ON search_notes (note_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS search_note_follow_ups_note_idx ON search_note_follow_ups (search_note_id, position);
