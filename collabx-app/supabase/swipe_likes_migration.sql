-- swipe_likes: records every right-swipe or up-swipe (gift) on Discover
CREATE TABLE IF NOT EXISTS swipe_likes (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  swiper_id  uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  swiped_id  uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  swipe_type text        NOT NULL DEFAULT 'right' CHECK (swipe_type IN ('right', 'up')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (swiper_id, swiped_id)
);

-- matches: created when both users have liked each other
CREATE TABLE IF NOT EXISTS matches (
  id        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_a uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  profile_b uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (profile_a, profile_b)
);

ALTER TABLE swipe_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches      ENABLE ROW LEVEL SECURITY;

-- Users can insert their own swipes
CREATE POLICY "insert own swipes" ON swipe_likes
  FOR INSERT WITH CHECK (auth.uid() = swiper_id);

-- Users can read swipes they made OR swipes directed at them
CREATE POLICY "read own or received swipes" ON swipe_likes
  FOR SELECT USING (auth.uid() = swiper_id OR auth.uid() = swiped_id);

-- Users can read matches they are part of
CREATE POLICY "read own matches" ON matches
  FOR SELECT USING (auth.uid() = profile_a OR auth.uid() = profile_b);

-- Either participant can insert the match row
CREATE POLICY "insert matches involving self" ON matches
  FOR INSERT WITH CHECK (auth.uid() = profile_a OR auth.uid() = profile_b);

-- Add has_likes_access flag to profiles (default false)
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS has_likes_access boolean DEFAULT false;
