-- Authenticated users may read only the public profile projection directly.
-- Complete owner rows remain available exclusively through get_my_profile().

revoke select (
  phone_verified, cancel_count, banned, boost_credits,
  exclusive_content_urls, profile_completion, lifetime_spend, phone,
  date_of_birth, verification_selfie_url, verification_status, setup_step,
  payout_method, interested_in, latitude, longitude, suspended,
  has_likes_access, likes_access_until
) on table public.profiles from authenticated;

grant select (
  id, username, display_name, user_type, bio, location, city,
  base_rate, subscription_price, travel_willing, of_handle, x_handle,
  avatar_url, verified, socials_verified, cx_verified, response_time,
  last_active, created_at, ig_handle, dm_rate, video_rate, available_now,
  rates, preview_content_urls, content_unlock_price, discovery_card_urls,
  fan_bookings_enabled, creator_bookings_enabled, studio_bookings_enabled,
  height_cm, card_show_age, card_show_bio, card_show_height, bio_word_limit,
  onlyfans_handle, fansly_handle, chaturbate_handle, country_code, gender
) on table public.profiles to authenticated;
