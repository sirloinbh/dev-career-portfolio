-- Home page texts (issue #452): the one-line introduction, introduction and resume are rows of app_settings under the
-- keys home.headline, home.introduction and home.resume, so the data export already carries them. The API trims each
-- text and removes the row when it is cleared; these limits match the API's (backend/src/routes/home.ts).
ALTER TABLE app_settings DROP CONSTRAINT IF EXISTS app_settings_home_text;
ALTER TABLE app_settings ADD CONSTRAINT app_settings_home_text CHECK (
  CASE key
    WHEN 'home.headline' THEN char_length(value) BETWEEN 1 AND 200
    WHEN 'home.introduction' THEN char_length(value) BETWEEN 1 AND 5000
    WHEN 'home.resume' THEN char_length(value) BETWEEN 1 AND 50000
    ELSE true
  END
);
