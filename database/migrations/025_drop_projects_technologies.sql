-- Drop the unused projects.technologies column (#332). #225 moved the names into project_skills and left the column
-- empty; 014 kept it only because 011 still referred to it. Dropping it also drops its CHECKs
-- (projects_technologies_count from 004, projects_technologies_items from 011).
-- The runner and CI apply every older file again after this one, and applied files cannot change. 011 adds the
-- constraint projects_technologies_items when none with that name exists, and that needs the column. So a constraint with
-- that name is left behind on a harmless expression: 011 then skips its ALTER. It checks nothing and can be dropped once
-- 011 is retired. Safe to run again: the drop is IF EXISTS and the constraint is added only when missing.
ALTER TABLE projects DROP COLUMN IF EXISTS technologies;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projects_technologies_items') THEN
    ALTER TABLE projects ADD CONSTRAINT projects_technologies_items CHECK (true);
  END IF;
END
$$;
