DROP FUNCTION IF EXISTS public.review_verification(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.review_verification(uuid, uuid, text, text);

CREATE OR REPLACE FUNCTION public.review_verification(
  p_verification_id uuid,
  p_profile_id uuid,
  p_action text,
  p_reason text DEFAULT NULL,
  p_admin_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE affected integer; support_conversation uuid;
BEGIN
  IF p_action NOT IN ('approve', 'reject') THEN RAISE EXCEPTION 'Invalid verification action'; END IF;
  IF p_action = 'reject' AND nullif(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'A reason is required'; END IF;

  UPDATE public.verifications
  SET status = CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'needs_info' END,
      reviewer_notes = CASE WHEN p_action = 'reject' THEN left(trim(p_reason), 1000) ELSE reviewer_notes END,
      reviewed_at = statement_timestamp()
  WHERE id = p_verification_id AND profile_id = p_profile_id AND status IN ('pending', 'needs_info');
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'Reviewable verification not found'; END IF;

  IF p_action = 'approve' THEN
    UPDATE public.profiles SET cx_verified = true, verification_status = 'verified', user_type = 'verified_creator' WHERE id = p_profile_id;
  ELSE
    UPDATE public.profiles SET verification_status = 'needs_info' WHERE id = p_profile_id;
    IF p_admin_id IS NULL THEN RAISE EXCEPTION 'Admin identity required'; END IF;
    SELECT id INTO support_conversation FROM public.conversations
      WHERE (participant_1 = p_admin_id AND participant_2 = p_profile_id)
         OR (participant_1 = p_profile_id AND participant_2 = p_admin_id)
      ORDER BY created_at LIMIT 1;
    IF support_conversation IS NULL THEN
      INSERT INTO public.conversations(participant_1, participant_2) VALUES (p_admin_id, p_profile_id) RETURNING id INTO support_conversation;
    END IF;
    INSERT INTO public.messages(conversation_id, sender_id, content, message_type)
      VALUES (support_conversation, p_admin_id, 'Verification update: ' || left(trim(p_reason), 1000), 'text');
  END IF;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'Verification profile not found'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.review_verification(uuid, uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_verification(uuid, uuid, text, text, uuid) TO service_role;
