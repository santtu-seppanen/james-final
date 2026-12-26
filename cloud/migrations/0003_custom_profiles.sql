-- Drink profiles added on the Profiles tab (AI-assisted, see src/ai-profile.js).
-- The built-in ones are in src/profiles.js.
CREATE TABLE IF NOT EXISTS custom_profiles (
  device_id TEXT NOT NULL,
  id TEXT NOT NULL,
  body_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (device_id, id)
);
