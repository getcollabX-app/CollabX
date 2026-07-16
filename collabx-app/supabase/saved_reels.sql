CREATE TABLE IF NOT EXISTS saved_reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reel_id uuid NOT NULL REFERENCES reels(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE (user_id, reel_id)
);
ALTER TABLE saved_reels ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own saved reels" ON saved_reels FOR ALL USING (auth.uid() = user_id);
