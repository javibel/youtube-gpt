-- Update the legacy check only on databases bootstrapped with profile-update-attempt.sql.
DO $$
DECLARE old_check text;
BEGIN
  SELECT conname INTO old_check FROM pg_constraint
   WHERE conrelid = 'profile_update_attempts'::regclass AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%previousLang%'
     AND pg_get_constraintdef(oid) LIKE '%operation%';
  IF old_check IS NOT NULL AND old_check <> 'profile_update_attempt_values' THEN
    EXECUTE format('ALTER TABLE profile_update_attempts DROP CONSTRAINT %I', old_check);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid = 'profile_update_attempts'::regclass AND conname = 'profile_update_attempt_values') THEN
    ALTER TABLE profile_update_attempts ADD CONSTRAINT profile_update_attempt_values CHECK (
      (operation='name' AND name IS NOT NULL AND char_length(name) BETWEEN 1 AND 100
        AND ("previousName" IS NULL OR char_length("previousName")<=1000)
        AND name IS DISTINCT FROM "previousName" AND "previousLang" IS NULL AND lang IS NULL)
      OR (operation='language' AND name IS NULL AND "previousName" IS NULL
        AND "previousLang" IS NOT NULL AND "previousLang" IN('en','es','pt','hi','id','fr','de')
        AND lang IS NOT NULL AND lang IN('en','es','pt','hi','id','fr','de') AND lang<>"previousLang")
    );
  END IF;
END $$;