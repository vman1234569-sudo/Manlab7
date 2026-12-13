CREATE TABLE IF NOT EXISTS ml_recent_lessons (
 username TEXT NOT NULL,
 lesson TEXT NOT NULL,
 opened INTEGER NOT NULL,
 PRIMARY KEY (username, lesson)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ml_recent_lessons_window ON ml_recent_lessons(username, opened DESC);
