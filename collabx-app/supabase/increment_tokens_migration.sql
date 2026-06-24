CREATE OR REPLACE FUNCTION increment_token_balance(p_user_id uuid, p_amount integer)
RETURNS void AS $$
BEGIN
  INSERT INTO public.tokens (user_id, balance, total_earned, updated_at)
  VALUES (p_user_id, p_amount, 0, now())
  ON CONFLICT (user_id)
  DO UPDATE SET
    balance = tokens.balance + p_amount,
    updated_at = now();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
