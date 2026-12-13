CREATE TABLE IF NOT EXISTS ml_channel_cache (
  name TEXT PRIMARY KEY,
  refresh_after INTEGER NOT NULL,
  data TEXT NOT NULL
);
