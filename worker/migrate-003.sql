-- when the client ticked the consent to personal data processing (152-FZ, art. 9: the operator must be able to prove it)
ALTER TABLE users ADD COLUMN consent INTEGER;
ALTER TABLE orders ADD COLUMN consent INTEGER;
