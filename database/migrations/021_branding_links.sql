-- Branding links (issue #298): the owner's SNS and web links (LinkedIn, GitHub, YouTube, blog, ...).
-- sort_order is the order the owner chose; the list sorts by it, then by id.
CREATE TABLE IF NOT EXISTS branding_links (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  platform text NOT NULL CHECK (platform IN ('linkedin', 'github', 'youtube', 'blog', 'x', 'instagram', 'other')),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
  url text NOT NULL CHECK (url ~* '^https?://' AND char_length(url) <= 500),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
