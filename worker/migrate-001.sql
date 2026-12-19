-- 2026-12-20: request form fields. Run once on the live DB: npx wrangler d1 execute travelux --remote --file=migrate-001.sql
ALTER TABLE orders ADD COLUMN citizenship TEXT;
ALTER TABLE orders ADD COLUMN depart TEXT;
ALTER TABLE orders ADD COLUMN travelers TEXT;
ALTER TABLE orders ADD COLUMN wishes TEXT;
