ALTER TABLE parent_profiles
    ADD COLUMN IF NOT EXISTS show_time_notification_enabled BOOLEAN NOT NULL DEFAULT TRUE;
