DELETE FROM token_packages;

INSERT INTO token_packages (token_amount, price_cents, label, is_active)
VALUES
  (150,  899,  '150 Tokens', true),
  (200,  1300, '200 Tokens', true),
  (500,  1499, '500 Tokens', true),
  (1000, 2499, '1000 Tokens', true);
