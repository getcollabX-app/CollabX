# Data Access Map
> Every Supabase/DB touchpoint in the codebase. file:line → table/RPC → operation → columns → filters.
> Baseline: ff8ef150bb4fd8d7aed6441936388aa1d8d2eb63

| file:line | table / RPC | operation | columns | filters |
|---|---|---|---|---|
| src/lib/supabase.ts:155 | auth | signUp | email, password | — |
| src/lib/supabase.ts:160 | auth | signInWithPassword | email, password | — |
| src/lib/supabase.ts:165 | auth | signOut | — | — |
| src/lib/supabase.ts:170 | auth | getSession | — | — |
| src/lib/supabase.ts:124 | auth | getSession (health check) | — | — |
| src/lib/supabase.ts:175 | profiles | select | * | id=userId |
| src/lib/supabase.ts:180 | profiles | insert | id, email, display_name, user_type | — |
| src/lib/supabase.ts:185 | profiles | update | many | id=userId |
| src/lib/supabase.ts:190 | creator_listings | select | * | optional filters |
| src/lib/supabase.ts:195 | bookings | select | * | creator_id or booker_id=userId |
| src/lib/supabase.ts:200 | bookings | insert | all booking fields | — |
| src/lib/supabase.ts:205 | conversations | select | * | participant_ids contains userId |
| src/lib/supabase.ts:210 | messages | select | * | conversation_id=convId |
| src/lib/supabase.ts:215 | messages | insert | conversation_id, sender_id, content, is_ghost | — |
| src/lib/supabase.ts:280 | messages | (ghost — NO INSERT, broadcast only) | — | — |
| src/lib/notify.ts:4 | notifications | insert | user_id, type, title, body, reference_id, reference_type | — |
| src/lib/sendPush.ts:16 | push_subscriptions | select | id, endpoint, p256dh, auth | user_id=userId |
| src/lib/sendPush.ts:42 | push_subscriptions | delete | — | id in expiredIds |
| src/context/AuthContext.tsx:125 | profiles | select | * | id=userId |
| src/context/AuthContext.tsx:154 | profiles | upsert | id, display_name, user_type (minimal) | id (onConflict) |
| src/context/AuthContext.tsx:193 | auth | refreshSession | — | — |
| src/app/(auth)/signup/page.tsx:32 | auth | signUp | email, password, data.display_name, data.user_type | — |
| src/app/(auth)/signup/page.tsx:40 | profiles | upsert | id, display_name, user_type | id (onConflict) |
| src/app/(auth)/signup/page.tsx:46 | creator_listings | insert | profile_id, categories:[], visible:true | — |
| src/app/(auth)/signin/page.tsx:19 | auth | signInWithPassword | email, password | — |
| src/app/(auth)/forgot-password/page.tsx:16 | auth | resetPasswordForEmail | email | redirectTo origin+/reset-password |
| src/app/(auth)/reset-password/page.tsx:16 | auth | onAuthStateChange | — | events SIGNED_IN\|PASSWORD_RECOVERY |
| src/app/(auth)/reset-password/page.tsx:54 | auth | updateUser | password | — |
| src/app/(app)/discover/page.tsx:229 | swipe_likes | select | swiper_id, swipe_type, created_at | swiped_id=me |
| src/app/(app)/discover/page.tsx:233 | swipe_likes | select | swiped_id | swiper_id=me, swipe_type=right |
| src/app/(app)/discover/page.tsx:257 | creator_listings | select | * | profile_id in likers not-yet-swiped |
| src/app/(app)/discover/page.tsx:281 | rpc | get_weighted_creators | — | 3s timeout |
| src/app/(app)/discover/page.tsx:332 | creator_listings | select | *, profiles(*) | visible=true, order is_boosted desc (fallback) |
| src/app/(app)/discover/page.tsx:380 | seen_creators | select | creator_id | user_id=me, seen_at > now-14days |
| src/app/(app)/discover/page.tsx:503 | rpc | increment_token_balance | p_user_id=me, p_amount=-UPSWIPE_COST | — |
| src/app/(app)/discover/page.tsx:503 | rpc | increment_token_balance | p_user_id=creator, p_amount=UPSWIPE_COST | — |
| src/app/(app)/discover/page.tsx:503 | token_transactions | insert | from_user_id, to_user_id, amount, type:'gift' | — |
| src/app/(app)/discover/page.tsx:503 | swipe_likes | insert | swiper_id, swiped_id, swipe_type:'up' | — |
| src/app/(app)/discover/page.tsx:550 | roster | upsert | fan_id, creator_id, status:'trial', trial_started_at, expires_at | fan_id,creator_id (onConflict) |
| src/app/(app)/discover/page.tsx:572 | swipe_likes | upsert | swiper_id, swiped_id, swipe_type:'right' | swiper_id,swiped_id (onConflict) |
| src/app/(app)/discover/page.tsx:572 | rpc | create_match | other_id | — |
| src/app/(app)/discover/page.tsx:600 | seen_creators | upsert | user_id, creator_id, seen_at | user_id,creator_id (onConflict) |
| src/app/(app)/chat/page.tsx:107 | conversations | select | * | participant_1=me OR participant_2=me, order created_at desc |
| src/app/(app)/chat/page.tsx:107 | profiles | select | id, display_name, user_type, avatar_url, lifetime_spend | id in participant_ids |
| src/app/(app)/chat/page.tsx:107 | messages | select | * (last per conv) | conversation_id in convIds, order created_at desc |
| src/app/(app)/chat/page.tsx:150 | roster | select | creator_id, creator:profiles!creator_id(*) | fan_id=me, status in [trial,subscribed] |
| src/app/(app)/chat/page.tsx:237 | stories | select | * | creator_id in rosterIds, expires_at>now, is_archived=false |
| src/app/(app)/chat/page.tsx:237 | story_views | select | story_id | viewer_id=me |
| src/app/(app)/chat/page.tsx:88 | messages | delete | — | conversation_id=convId |
| src/app/(app)/chat/page.tsx:88 | conversations | delete | — | id=convId |
| src/app/(app)/chat/page.tsx:293 | conversations | select | id | participant_1=A,participant_2=B OR participant_1=B,participant_2=A |
| src/app/(app)/chat/page.tsx:293 | conversations | insert | participant_1, participant_2 | — |
| src/app/(app)/chat/page.tsx:389 | broadcast | send | ghost_message / ghost_end | channel ghost:convId |
| src/app/(app)/chat/page.tsx:389 | messages | insert | conversation_id, sender_id, content, is_ghost:false | — |
| src/app/(app)/chat/page.tsx:426 | stories | select | * | id=story_id (for story-reply tap) |
| src/app/(app)/messages/page.tsx:145 | conversations | select | * | participant_1=me OR participant_2=me |
| src/app/(app)/messages/page.tsx:145 | profiles | select | id, display_name, user_type, avatar_url, lifetime_spend | id in participant_ids |
| src/app/(app)/messages/page.tsx:178 | bookings | select | booker_id | creator_id=userId, status≠cancelled |
| src/app/(app)/messages/page.tsx:178 | roster | select | fan_id | creator_id=userId, status=subscribed |
| src/app/(app)/messages/page.tsx:418 | creator_listings | select | creator_bookings_enabled, ask_for_offers_creators, creator_rates, booker_note | profile_id=creatorId |
| src/app/(app)/messages/page.tsx:427 | booking_requests | select | * | id in requestIds |
| src/app/(app)/messages/page.tsx:460 | booking_requests | insert | booker_id, creator_id, conversation_id, date, time, location, duration, notes, amount | — |
| src/app/(app)/messages/page.tsx:460 | booking_offers | insert | booking_request_id, offered_by, amount, date, time, location, duration, notes | — |
| src/app/(app)/messages/page.tsx:460 | messages | insert | conversation_id, sender_id, content (JSON), message_type:'booking_request', booking_request_id | — |
| src/app/(app)/messages/page.tsx:497 | booking_requests | update | status:'accepted' | id=requestId |
| src/app/(app)/messages/page.tsx:497 | messages | insert | content, message_type:'collab_fee' | — |
| src/app/(app)/messages/page.tsx:516 | booking_requests | update | status:'declined' | id=requestId |
| src/app/(app)/messages/page.tsx:516 | messages | insert | content:'{}', message_type:'booking_declined' | — |
| src/app/(app)/messages/page.tsx:534 | booking_offers | insert | booking_request_id, offered_by, amount, date, time, location, notes | — |
| src/app/(app)/messages/page.tsx:534 | booking_requests | update | status:'countered', amount | id=requestId |
| src/app/(app)/messages/page.tsx:534 | messages | insert | message_type:'booking_counter' | — |
| src/app/(app)/messages/page.tsx:369 | messages | insert (optimistic) | conversation_id, sender_id, content | — |
| src/app/(app)/bookings/page.tsx:744 | bookings | select | * | booker_id=me OR creator_id=me, order shoot_date desc |
| src/app/(app)/bookings/page.tsx:755 | profiles | select | id, display_name, avatar_url, user_type | id in counterpartyIds |
| src/app/(app)/bookings/page.tsx:758 | roster | select | fan_id | creator_id=userId, status in [trial,subscribed] |
| src/app/(app)/bookings/page.tsx:123 | bookings | update | status:'cancelled' | id=bookingId |
| src/app/(app)/bookings/page.tsx:130 | bookings | update | booker_confirmed:true | id=bookingId |
| src/app/(app)/bookings/page.tsx:138 | bookings | update | status:'declined' | id=bookingId |
| src/app/(app)/bookings/page.tsx:410 | bookings | update | status:'awaiting_payment' | id=bookingId |
| src/app/(app)/bookings/page.tsx:435 | bookings | update | status:'declined' | id=bookingId |
| src/app/(app)/bookings/page.tsx:442 | bookings | update | status:'countered', counter_offer_date, counter_offer_time, counter_offer_fee | id=bookingId |
| src/app/(app)/bookings/page.tsx:449 | bookings | update | status:'completed', creator_confirmed:true | id=bookingId |
| src/app/(app)/bookings/page.tsx:454 | bookings | update | status:'cancelled' | id=bookingId |
| src/app/(app)/profile/page.tsx:~90 | profiles | select | *, creator_listings | id=userId (usePageData) |
| src/app/(app)/profile/page.tsx:~90 | tokens | select | balance | user_id=userId |
| src/app/(app)/profile/page.tsx:~90 | roster | select | fan_id (count) | creator_id=userId |
| src/app/(app)/profile/page.tsx:~90 | roster | select | creator_id (count) | fan_id=userId |
| src/app/(app)/profile/page.tsx:~90 | reels | select | id, video_url, thumbnail_url, caption, token_count, like_count, views | creator_id=userId, order created_at desc |
| src/app/(app)/profile/page.tsx:~90 | stories | select | count | creator_id=userId, expires_at>now, is_archived=false |
| src/app/(app)/profile/page.tsx:~90 | reel_tags | select | count | creator_id=userId |
| src/app/(app)/profile/page.tsx:~90 | swipe_likes | select | count | liked_id=userId |
| src/app/(app)/profile/page.tsx:784 | reels | insert | creator_id, video_url, thumbnail_url, caption, trim_start, trim_end, filter_name, text_overlays, music_url, music_title, speed, original_volume, music_volume, token_count:0 | — |
| src/app/(app)/profile/page.tsx:836 | reels | insert | creator_id, video_url, thumbnail_url, caption, token_count:0 | — |
| src/app/(app)/profile/page.tsx:872 | roster | select | fan_id, profiles!fan_id(*) | creator_id=userId, limit 50 |
| src/app/(app)/profile/page.tsx:876 | roster | select | creator_id, profiles!creator_id(*) | fan_id=userId, limit 50 |
| src/app/(app)/profile/page.tsx:880 | roster | delete | — | fan_id=userId, creator_id=creatorId |
| src/app/(app)/profile/page.tsx:900 | profiles | update | discovery_card_urls | id=userId |
| src/app/(app)/profile/page.tsx:900 | profiles | update | preview_content_urls | id=userId |
| src/app/(app)/profile/page.tsx:900 | profiles | update | exclusive_content_urls | id=userId |
| src/app/(app)/profile/page.tsx:936 | profiles | update | content_unlock_price | id=userId |
| src/app/(app)/profile/page.tsx:946 | profiles | update | avatar_url | id=userId |
| src/app/(app)/profile/page.tsx:1119 | auth | updateUser | email | — |
| src/app/(app)/profile/page.tsx:1119 | auth | updateUser | password | — |
| src/app/(app)/profile/page.tsx:~620 | stories | insert | creator_id, media_url, media_type, caption, expires_at:+24h | — |
| src/app/(app)/profile/page.tsx:1729 | token_packages | select | id, token_amount, price_cents, label | is_active=true, limit 6 |
| src/app/(app)/profile/[id]/page.tsx:280 | profiles | select | id, avatar_url, display_name, bio, cx_verified, city, location, card_show_age, card_show_bio, card_show_height, date_of_birth, height_cm, content_unlock_price, exclusive_content_urls, available_now | id=profileId |
| src/app/(app)/profile/[id]/page.tsx:280 | creator_listings | select | accept_bookings, booking_audience, fan_rates, creator_rates, agency_rates, studio_rate_type, studio_rate, rates_roster_only, visible | profile_id=profileId |
| src/app/(app)/profile/[id]/page.tsx:280 | tokens | select | balance, total_earned | user_id=profileId |
| src/app/(app)/profile/[id]/page.tsx:280 | stories | select | id, media_url, media_type, caption, created_at, expires_at | creator_id=profileId, expires_at>now, is_archived=false |
| src/app/(app)/profile/[id]/page.tsx:280 | reels | select | id, video_url, thumbnail_url, caption, token_count, like_count, views, created_at | creator_id=profileId, order created_at desc |
| src/app/(app)/profile/[id]/page.tsx:280 | roster | select | * (count, head:true) | creator_id=profileId, status in [trial,subscribed] |
| src/app/(app)/profile/[id]/page.tsx:280 | roster | select | * (count, head:true) | fan_id=profileId, status in [trial,subscribed] |
| src/app/(app)/profile/[id]/page.tsx:280 | reel_tags | select | reel_id | creator_id=profileId |
| src/app/(app)/profile/[id]/page.tsx:280 | reels | select | id, video_url, thumbnail_url, creator:profiles!creator_id | id in reel_ids (tagged) |
| src/app/(app)/profile/[id]/page.tsx:343 | roster | select | fan_id | fan_id=me, creator_id=profileId, status in [trial,subscribed] |
| src/app/(app)/profile/[id]/page.tsx:343 | content_access | select | user_id | user_id=me, creator_id=profileId |
| src/app/(app)/profile/[id]/page.tsx:343 | content_access | select | expires_at | fan_id=me, creator_id=profileId, access_type=vault_subscription |
| src/app/(app)/profile/[id]/page.tsx:356 | roster | insert | fan_id, creator_id, status:'trial', trial_started_at | — |
| src/app/(app)/profile/[id]/page.tsx:374 | roster | delete | — | fan_id=viewer, creator_id=profileId |
| src/app/(app)/profile/[id]/page.tsx:374 | roster | delete | — | fan_id=profileId, creator_id=viewer (bidirectional) |
| src/app/(app)/feed/page.tsx:1127 | notifications | select | id (count, head:true) | user_id=userId, read=false |
| src/app/(app)/feed/page.tsx:1147 | notifications | select | * | user_id=userId, order created_at desc, limit 50 |
| src/app/(app)/feed/page.tsx:1148 | notifications | update | read:true | user_id=userId |
| src/app/(app)/feed/page.tsx:1284 | roster | select | creator_id | fan_id=userId, status in [trial,subscribed] |
| src/app/(app)/feed/page.tsx:1284 | reels | select | *, profiles!creator_id(display_name,avatar_url,cx_verified) | creator_id in creatorIds, order created_at desc, range(0,19) |
| src/app/(app)/feed/page.tsx:1284 | tokens | select | balance, total_earned | user_id=userId |
| src/app/(app)/feed/page.tsx:1284 | likes | select | reference_id | user_id=userId, reference_type=reel, limit 500 |
| src/app/(app)/feed/page.tsx:1284 | saved_reels | select | reel_id | user_id=userId, limit 500 |
| src/app/(app)/feed/page.tsx:1361 | reels | select | * | creator_id in creatorIds, range(offset, offset+19) |
| src/app/(app)/feed/page.tsx:1522 | likes | delete | — | user_id=userId, reference_id=reelId, reference_type=reel |
| src/app/(app)/feed/page.tsx:1522 | likes | upsert | user_id, reference_id, reference_type:'reel' | user_id,reference_id,reference_type (onConflict, ignoreDuplicates) |
| src/app/(app)/feed/page.tsx:1564 | tokens | upsert | user_id, balance:balance-amount | user_id (onConflict) |
| src/app/(app)/feed/page.tsx:1564 | tokens | upsert | user_id, balance:balance+amount, total_earned:total_earned+amount | user_id (onConflict — creator) |
| src/app/(app)/feed/page.tsx:1564 | token_transactions | insert | from_user_id, to_user_id, amount, type:'tip', reference_id, reference_type:'reel' | — |
| src/app/(app)/feed/page.tsx:1635 | saved_reels | delete | — | user_id=userId, reel_id=reelId |
| src/app/(app)/feed/page.tsx:1635 | saved_reels | upsert | user_id, reel_id | user_id,reel_id (onConflict) |
| src/app/(app)/feed/page.tsx:1680 | creator_listings | select | agency_rates, fan_rates, creator_rates, booking_audience | profile_id=creatorId |
| src/app/(app)/feed/page.tsx:712 | upload_attempts | insert | user_id, file_size_bytes, file_name | — |
| src/app/(app)/feed/page.tsx:712 | reels | insert | creator_id, video_url, thumbnail_url, caption, token_count:0 | — |
| src/app/(app)/feed/page.tsx:468 | conversations | insert | participant_1, participant_2, is_ghost:false | — |
| src/app/(app)/feed/page.tsx:468 | messages | insert | conversation_id, sender_id, content | — |
| src/app/(app)/likes/page.tsx:47 | swipe_likes | select | swiper_id, swipe_type, created_at | swiped_id=userId |
| src/app/(app)/likes/page.tsx:47 | profiles | select | likes_access_until | id=userId |
| src/app/(app)/likes/page.tsx:47 | swipe_likes | select | swiped_id | swiper_id=userId, swipe_type=right |
| src/app/(app)/likes/page.tsx:47 | profiles | select | id, display_name, avatar_url, discovery_card_urls, city, cx_verified | id in swiperIds |
| src/app/(app)/likes/page.tsx:121 | swipe_likes | upsert | swiper_id, swiped_id, swipe_type:'right' | swiper_id,swiped_id (onConflict) |
| src/app/(app)/likes/page.tsx:121 | rpc | create_match | other_id | — |
| src/app/(app)/likes/page.tsx:149 | seen_creators | upsert | user_id, creator_id, seen_at | user_id,creator_id (onConflict) |
| src/app/(app)/roster/page.tsx:175 | roster | select | *, profiles!roster_creator_id_fkey(id,display_name,city,avatar_url,subscription_price) | fan_id=userId, order created_at desc |
| src/app/(app)/roster/page.tsx:175 | conversations | select | id, participant_1, participant_2 | participant_1=me OR participant_2=me |
| src/app/(app)/roster/page.tsx:175 | messages | select | conversation_id, content, created_at, sender_id | conversation_id in convIds, order created_at desc, limit 500 |
| src/app/(app)/roster/page.tsx:231 | roster | update | is_favorite | id=entry.id |
| src/app/(app)/roster/page.tsx:231 | notifications | insert | user_id:creator_id, type:'roster_favorite' | — |
| src/app/(app)/credits/page.tsx:63 | token_packages | select | id, token_amount, price_cents, label | is_active=true, limit 6 |
| src/app/(app)/credits/page.tsx:74 | tokens | select | balance, total_earned | user_id=userId |
| src/app/(app)/credits/page.tsx:31 | tokens | select | balance | user_id=userId (2s polling on ?tokens=success, up to 5 attempts) |
| src/app/(app)/browse/page.tsx:52 | (POST /api/boosts/expire) | boosts | — | fire-and-forget on cache miss |
| src/app/(app)/browse/page.tsx:53 | creator_listings | select | *, profile:profiles(*) | visible=true, order is_boosted desc, boost_expires_at desc, created_at desc |
| src/app/(app)/available/page.tsx:24 | creator_listings | select | *, profile:profiles(*) | visible=true, accept_bookings=true |
| src/app/(app)/available/page.tsx:36 | conversations | select | id | participant combo OR |
| src/app/(app)/available/page.tsx:36 | conversations | insert | participant_1, participant_2, is_ghost:false | — |
| src/app/(app)/studio/page.tsx:31 | rpc | get_weighted_creators | — | — |
| src/app/(app)/studio/page.tsx:31 | creator_listings | select | *, profiles(*) | visible=true, order is_boosted desc (fallback) |
| src/app/(app)/me/dashboard/page.tsx:28 | token_transactions | select | id, amount, type, created_at | to_user_id=userId, type in [purchase,gift] |
| src/app/(app)/me/dashboard/page.tsx:28 | bookings | select | id, amount_cents, status, payment_status, created_at | creator_id=userId |
| src/app/(app)/me/dashboard/page.tsx:28 | roster | select | id (count, head:true) | creator_id=userId, status in [trial,subscribed] |
| src/app/(app)/me/dashboard/page.tsx:28 | creator_listings | select | is_boosted, boost_expires_at | profile_id=userId |
| src/app/(app)/me/dashboard/page.tsx:63 | bookings | select | id, status, amount_cents, shoot_date, booker_id | creator_id=userId, order created_at desc, limit 5 |
| src/app/(app)/me/dashboard/page.tsx:63 | profiles | select | id, display_name, avatar_url | id in bookerIds |
| src/app/(app)/me/dashboard/page.tsx:63 | token_transactions | select | id, type, amount, created_at | to_user_id=userId, order created_at desc, limit 5 |
| src/app/(app)/me/archive/page.tsx:21 | stories | select | id, media_url, expires_at, is_archived, created_at | creator_id=userId, expires_at≤now OR is_archived=true, order created_at desc |
| src/app/(app)/me/earnings/page.tsx:62 | tokens | select | balance, total_earned | user_id=userId |
| src/app/(app)/me/earnings/page.tsx:62 | token_transactions | select | id, created_at, amount, type, reference_type, from_user_id | from_user_id=userId OR to_user_id=userId, order created_at desc, limit 21 |
| src/app/(app)/me/earnings/page.tsx:101 | profiles | select | payout_method | id=userId |
| src/app/(app)/me/earnings/page.tsx:116 | token_transactions | select | id, created_at, amount, type, reference_type, from_user_id | range(offset, offset+20) |
| src/app/(app)/me/earnings/page.tsx:143 | profiles | update | payout_method | id=userId |
| src/app/(app)/me/earnings/page.tsx:143 | token_transactions | insert | from_user_id, to_user_id:null, amount, type:'withdrawal', reference_type:'payout' | — |
| src/app/(app)/me/earnings/page.tsx:143 | tokens | upsert | user_id, balance:balance-amount | user_id (onConflict) |
| src/app/(app)/me/support/page.tsx:36 | conversations | select | id | participant combo with ADMIN_USER_ID |
| src/app/(app)/me/support/page.tsx:49 | conversations | insert | participant_1:userId, participant_2:ADMIN_USER_ID | — |
| src/app/(app)/me/support/page.tsx:60 | messages | select | * | conversation_id=convId, order created_at asc |
| src/app/(app)/me/support/page.tsx:100 | messages | insert | conversation_id, sender_id, content | — |
| src/app/(app)/me/cards/page.tsx:73 | profiles | select | discovery_card_urls | id=userId |
| src/app/(app)/me/cards/page.tsx:103 | profiles | update | discovery_card_urls | id=userId |
| src/app/(app)/me/cards/page.tsx:142 | profiles | update | discovery_card_urls | id=userId (slot removal) |
| src/app/(app)/me/edit/page.tsx:88 | profiles | select | display_name, bio, phone, city, state, height_cm, card_show_age, card_show_bio, card_show_height, avatar_url | id=userId |
| src/app/(app)/me/edit/page.tsx:88 | creator_listings | select | categories | profile_id=userId |
| src/app/(app)/me/edit/page.tsx:121 | avatars (storage) | upload/upsert | file | userId/avatar.ext |
| src/app/(app)/me/edit/page.tsx:132 | profiles | update | avatar_url | id=userId |
| src/app/(app)/me/edit/page.tsx:142 | profiles | update | display_name, bio, phone, city, location, height_cm, card_show_age, card_show_bio, card_show_height | id=userId |
| src/app/(app)/me/edit/page.tsx:165 | creator_listings | upsert | profile_id, categories | profile_id (onConflict) |
| src/app/(app)/me/preferences/page.tsx:46 | profiles | select | available_now | id=userId |
| src/app/(app)/me/preferences/page.tsx:46 | creator_listings | select | accept_bookings | profile_id=userId |
| src/app/(app)/me/preferences/page.tsx:63 | creator_listings | update | accept_bookings | profile_id=userId |
| src/app/(app)/me/preferences/page.tsx:71 | profiles | update | available_now | id=userId |
| src/app/(app)/me/bookings/page.tsx:76 | creator_listings | select | agency_bookings_enabled, fan_meetup_bookings_enabled, creator_bookings_enabled, ask_for_offers_agency, ask_for_offers_fans, ask_for_offers_creators, agency_rates, fan_rates, creator_rates, agency_min_rating, fan_min_rating, creator_min_rating, rates_roster_only, booker_note | profile_id=userId |
| src/app/(app)/me/bookings/page.tsx:114 | creator_listings | update | [field]:value (instantSave) | profile_id=userId |
| src/app/(app)/me/bookings/page.tsx:119 | creator_listings | update | creator_rates | profile_id=userId |
| src/app/(app)/me/bookings/page.tsx:133 | creator_listings | update | booker_note | profile_id=userId |
| src/app/(app)/me/bookings/page.tsx:147 | creator_listings | update | creator_min_rating | profile_id=userId |
| src/app/payment/[bookingId]/page.tsx:51 | bookings | select | *, creator:profiles!creator_id(display_name) | id=bookingId |
| src/app/payment/[bookingId]/page.tsx:106 | bookings | update | status:'pending' | id=bookingId |
| src/app/admin/page.tsx:96 | profiles | select | id (count) | user_type in [creator,verified_creator] |
| src/app/admin/page.tsx:96 | bookings | select | id (count) | — |
| src/app/admin/page.tsx:96 | purchases | select | amount_cents | type=token_purchase, status=completed |
| src/app/admin/page.tsx:96 | verifications | select | id (count) | status=pending |
| src/app/admin/page.tsx:96 | token_transactions | select | * | limit 10 (recent activity) |
| src/app/admin/page.tsx:188 | token_transactions | select | * | date range, type filter, paginated (PAGE_FIN=25) |
| src/app/admin/page.tsx:281 | profiles | select | * | type filter, status filter, name search, paginated (PAGE_USR=20) |
| src/app/admin/page.tsx:281 | profiles | update | suspended | id=userId |
| src/app/admin/page.tsx:366 | verifications | select | * | status=pending OR reviewed |
| src/app/admin/page.tsx:366 | verifications | update | status:'approved' | id=verificationId |
| src/app/admin/page.tsx:366 | profiles | update | cx_verified:true, verification_status:'verified', user_type:'verified_creator' | id=profileId |
| src/app/admin/page.tsx:366 | verifications | update | status:'rejected' | id=verificationId |
| src/app/admin/page.tsx:366 | profiles | update | verification_status:'rejected' | id=profileId |
| src/app/creator/setup/page.tsx:729 | profiles | select | * | id=userId (resume waterfall) |
| src/app/creator/setup/page.tsx:729 | creator_listings | select | * | profile_id=userId |
| src/app/creator/setup/page.tsx:751 | profiles | update | setup_step | id=userId |
| src/app/creator/setup/page.tsx:206 | upload_attempts | insert | user_id, file_size_bytes, file_name | — |
| src/app/creator/setup/page.tsx:1073 | profiles | update | avatar_url | id=userId (screen 2) |
| src/app/creator/setup/page.tsx:1096 | profiles | update | display_name | id=userId (screen 3) |
| src/app/creator/setup/page.tsx:1107 | profiles | update | date_of_birth, card_show_age | id=userId (screen 4) |
| src/app/creator/setup/page.tsx:1135 | profiles | update | gender | id=userId (screen 5) |
| src/app/creator/setup/page.tsx:1161 | profiles | update | interested_in | id=userId (screen 6) |
| src/app/creator/setup/page.tsx:1195 | profiles | update | phone | id=userId (screen 7) |
| src/app/creator/setup/page.tsx:1247 | profiles | update | bio, card_show_bio | id=userId (screen 8) |
| src/app/creator/setup/page.tsx:1268 | profiles | update | city, location | id=userId (screen 9) |
| src/app/creator/setup/page.tsx:1315 | profiles | update | discovery_card_urls | id=userId (screen 10, per slot) |
| src/app/creator/setup/page.tsx:1363 | profiles | update | height_cm, card_show_height | id=userId (screen 11) |
| src/app/creator/setup/page.tsx:1410 | profiles | update | verification_selfie_url, verification_status:'pending' | id=userId (screen 13) |
| src/app/creator/setup/page.tsx:1410 | verifications | insert | profile_id, selfie_url, x_handle, onlyfans_handle, additional_handles | — |
| src/app/creator/setup/page.tsx:1526 | creator_listings | upsert | profile_id, visible:true, setup_complete:true | profile_id (onConflict) |
| src/app/creator/profile/page.tsx:130 | creator_listings | select | * | profile_id=userId |
| src/app/creator/profile/page.tsx:140 | profiles | update | display_name, bio, location, city, avatar_url, travel_willing, of_handle, x_handle, ig_handle, rates, base_rate | id=userId |
| src/app/creator/profile/page.tsx:167 | creator_listings | upsert | profile_id, categories, visible:true | profile_id (onConflict) |
| src/app/studio/signup/page.tsx:24 | auth | signUp | email, password | — |
| src/app/studio/signup/page.tsx:40 | profiles | insert | id, display_name, user_type:'studio', bio | — |
| src/components/BookingPopup.tsx:212 | bookings | insert | creator_id, booker_id, date, time, location, duration, notes, amount_cents, escrow_held, status:'pending' | — |
| src/components/BookingPopup.tsx:212 | roster | insert | fan_id, creator_id, status:'trial' | — (if no roster entry) |
| src/components/StoryViewer.tsx:135 | story_views | upsert | story_id, viewer_id | story_id,viewer_id (onConflict, ignoreDuplicates) |
| src/components/StoryViewer.tsx:197 | conversations | select | id | participant combo |
| src/components/StoryViewer.tsx:197 | conversations | insert | participant_1, participant_2 | — |
| src/components/StoryViewer.tsx:197 | messages | insert | conversation_id, sender_id, content, payload:{type:'story_reply',story_id,story_thumbnail_url} | — |
| src/components/ReelPlayer.tsx:175 | likes | upsert | user_id, reference_id, reference_type:'reel' | user_id,reference_id,reference_type (onConflict, ignoreDuplicates) |
| src/components/ReelPlayer.tsx:175 | likes | delete | — | user_id=userId, reference_id=reelId, reference_type=reel |
| src/components/CommentSheet.tsx:94 | comments | select | *, author:profiles!author_id(display_name,avatar_url), comment_mentions(mentioned_user_id, profiles!mentioned_user_id(display_name)) | deleted_at IS NULL, order created_at desc |
| src/components/CommentSheet.tsx:94 | comment_likes | select | comment_id | user_id=userId |
| src/components/CommentSheet.tsx:116 | comments | insert | reel_id, author_id, parent_id, body | — |
| src/components/CommentSheet.tsx:116 | comment_mentions | insert | [mention records for pendingMentionIds] | — |
| src/components/CommentSheet.tsx:157 | comment_likes | upsert | user_id, comment_id | — (optimistic) |
| src/components/CommentSheet.tsx:157 | comment_likes | delete | — | user_id=userId, comment_id=commentId |
| src/components/CommentSheet.tsx:174 | comments | update | deleted_at:now | id=commentId, author_id=userId |
| src/components/ImageUpload.tsx:63 | avatars (storage) | upload | file | userId/Date.now()-filename, upsert:false |
| src/components/layout/BottomNav.tsx:74 | stories | select | count | is_archived=false, expires_at>now (polls every 60s) |
| src/app/api/checkout/route.ts:23 | purchases | insert | user_id, type, reference_id, amount_cents, quantity, status:'pending' | — |
| src/app/api/checkout/route.ts:64 | purchases | update | stripe_session_id | id=purchaseId |
| src/app/api/checkout/tokens/route.ts:62 | token_packages | select | token_amount, price_cents, label | id=packageId |
| src/app/api/checkout/vault/route.ts:18 | profiles | select | display_name, content_unlock_price | id=creatorId |
| src/app/api/webhooks/stripe/route.ts:60 | rpc | increment_token_balance | p_user_id, p_amount | (token_purchase) |
| src/app/api/webhooks/stripe/route.ts:60 | token_transactions | insert | user_id, amount, type:'token_purchase' | — |
| src/app/api/webhooks/stripe/route.ts:60 | purchases | insert | status:'completed' | — |
| src/app/api/webhooks/stripe/route.ts:132 | content_access | upsert | fan_id, creator_id, access_type:'vault_subscription', started_at, expires_at:+30days | fan_id,creator_id,access_type (onConflict) |
| src/app/api/webhooks/stripe/route.ts:186 | purchases | update | status:'completed', stripe_session_id | id=purchase_id |
| src/app/api/webhooks/stripe/route.ts:204 | rpc | increment_lifetime_spend | user_id, amount | — |
| src/app/api/webhooks/stripe/route.ts:210 | bookings | update | payment_status:'paid' | id=bookingId (legacy path) |
| src/app/api/webhooks/stripe/route.ts:210 | booking_requests | select | * | id=referenceId |
| src/app/api/webhooks/stripe/route.ts:210 | booking_requests | update | status:'confirmed' | id=requestId |
| src/app/api/webhooks/stripe/route.ts:210 | rpc | increment_token_balance | creator_id, agreedCents | — |
| src/app/api/webhooks/stripe/route.ts:210 | token_transactions | insert | type:'booking' | — |
| src/app/api/webhooks/stripe/route.ts:210 | messages | insert | message_type:'booking_confirmed' | — |
| src/app/api/webhooks/stripe/route.ts:274 | creator_listings | update | boost_credits:+qty | profile_id=creatorId |
| src/app/api/webhooks/stripe/route.ts:307 | profiles | update | has_likes_access:true, likes_access_until:+30days | id=userId |
| src/app/api/webhooks/stripe/route.ts:324 | content_access | upsert | user_id, creator_id, granted_at | user_id,creator_id (onConflict) |
| src/app/api/webhooks/nowpayments/route.ts:48 | bookings | update | status:'pending' OR 'cancelled' | order_id prefix 'booking-' |
| src/app/api/webhooks/nowpayments/route.ts:64 | subscriptions | upsert | creator_id, subscriber_id, active:true, started_at, next_billing_date:+1month | creator_id,subscriber_id (onConflict) |
| src/app/api/boosts/expire/route.ts:16 | creator_listings | update | is_boosted:false | is_boosted=true, boost_expires_at < now |
| src/app/api/stories/expire/route.ts:16 | stories | update | is_archived:true | is_archived=false, expires_at ≤ now |
| src/app/api/account/delete/route.ts:16 | auth | getUser | — | from Bearer token |
| src/app/api/account/delete/route.ts:27 | auth.admin | deleteUser | — | userId |
| src/app/api/push/subscribe/route.ts:13 | push_subscriptions | upsert | user_id, endpoint, p256dh, auth | endpoint (onConflict) |
| src/app/api/notify/message/route.ts:16 | profiles | select | last_active | id=recipientId |
| src/app/api/roster/match/route.ts:17 | swipe_likes | select | * | mutual both directions |
| src/app/api/roster/match/route.ts:27 | roster | upsert | fan_id, creator_id, status:'trial', trial_started_at, expires_at | both directions |
