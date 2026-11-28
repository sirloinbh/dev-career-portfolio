-- Application forms the owner uploads on the Resume screen (issue #301). The file bytes live in the database (bytea,
-- at most 5 MB, like attachments) so the pg_dump backup and the JSON export carry them. extracted_text is what the
-- server read from a PDF, or what the owner pasted or corrected; it is the text the AI draft starts from (#303).
-- A form may point to an application; deleting that application keeps the form and clears the link.
CREATE TABLE IF NOT EXISTS application_forms (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id bigint REFERENCES applications (id) ON DELETE SET NULL,
  filename text NOT NULL CHECK (char_length(filename) BETWEEN 1 AND 200),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  data bytea NOT NULL CHECK (octet_length(data) = size_bytes),
  extracted_text text NOT NULL DEFAULT '' CHECK (char_length(extracted_text) <= 50000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS application_forms_application_idx ON application_forms (application_id);
