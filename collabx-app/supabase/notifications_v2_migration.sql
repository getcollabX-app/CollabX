-- notifications_v2_migration.sql
-- Creates notifications + push_subscriptions tables.
-- Safe to run on a DB that may already have a notifications table.

-- ── notifications ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS notifications (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type            text        NOT NULL,
  title           text        NOT NULL DEFAULT '',
  body            text,
  from_user_id    uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  message         text,
  reference_id    uuid,
  reference_type  text,
  read            boolean     NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Add any columns that may be missing if the table already existed
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title         text        NOT NULL DEFAULT '';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS body          text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS from_user_id  uuid        REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS message       text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS reference_id  uuid;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS reference_type text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_at   timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
  ON notifications (user_id, read, created_at DESC);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications"   ON notifications;
DROP POLICY IF EXISTS "Users update own notifications" ON notifications;

CREATE POLICY "Users read own notifications"
  ON notifications FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users update own notifications"
  ON notifications FOR UPDATE
  USING (auth.uid() = user_id);

-- Service role bypasses RLS for inserts; no INSERT policy needed for users.

-- Enable realtime so clients can subscribe to new notifications
ALTER PUBLICATION supabase_realtime ADD TABLE notifications;

-- ── push_subscriptions ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  endpoint    text        NOT NULL UNIQUE,
  p256dh      text        NOT NULL,
  auth        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON push_subscriptions (user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own push subscriptions" ON push_subscriptions;

CREATE POLICY "Users manage own push subscriptions"
  ON push_subscriptions FOR ALL
  USING (auth.uid() = user_id);
