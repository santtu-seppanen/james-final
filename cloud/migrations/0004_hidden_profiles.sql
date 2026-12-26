-- Ready-made profiles (src/profiles.js) deleted on the Profiles tab. Own ones
-- are removed from custom_profiles; these are only hidden, so they can be
-- brought back.
CREATE TABLE IF NOT EXISTS hidden_profiles (
  device_id TEXT NOT NULL,
  id TEXT NOT NULL,
  PRIMARY KEY (device_id, id)
);
