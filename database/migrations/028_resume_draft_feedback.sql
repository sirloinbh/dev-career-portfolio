-- Response feedback on a saved AI draft answer (issue #368): the owner marks an answer useful or not useful, and the
-- mark is kept with the draft for later review. NULL means no feedback was given.
ALTER TABLE resume_drafts
  ADD COLUMN IF NOT EXISTS feedback text CHECK (feedback IN ('useful', 'not_useful'));
