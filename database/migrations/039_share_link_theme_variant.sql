-- A share link can name one company theme and one tailored resume variant (issue #466, epic #457). The public page
-- applies the theme to that page only and shows the variant text. The ids have no foreign key, like the ids in
-- share_links.items: the table is not exported, and a foreign key would block the data import that empties the
-- exported tables. The route checks the ids when a link is made, and the public page leaves out a theme or variant
-- that no longer exists. Every statement is safe to run twice.
ALTER TABLE share_links
  ADD COLUMN IF NOT EXISTS company_theme_id bigint,
  ADD COLUMN IF NOT EXISTS resume_variant_id bigint;
