-- Travelux in PostgreSQL: the same tables as D1 (../schema.sql), plus routes (now in Cloudflare KV).
-- Move data from D1 (run in worker/):
--   npx wrangler d1 export travelux --remote --no-schema --output=d1-data.sql
--   python postgres/d1_to_pg.py d1-data.sql > pg-data.sql
--   psql "$DATABASE_URL" -f postgres/schema.sql -f pg-data.sql
-- The Worker still talks to D1. To switch it: Cloudflare Hyperdrive + the "postgres" npm driver,
-- and rewrite the env.DB.prepare(...) calls in index.js (placeholders ? become $1, $2...).
CREATE TABLE IF NOT EXISTS users(
  id BIGSERIAL PRIMARY KEY, login_key TEXT UNIQUE NOT NULL, login TEXT NOT NULL, name TEXT NOT NULL,
  via TEXT NOT NULL CHECK (via IN ('tg','mail')), salt TEXT NOT NULL, hash TEXT NOT NULL, created BIGINT NOT NULL,
  citizenship TEXT, depart TEXT, consent BIGINT);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS orders(
  n BIGSERIAL PRIMARY KEY, user_id BIGINT REFERENCES users(id) ON DELETE SET NULL, contact TEXT NOT NULL,
  stops JSONB NOT NULL, d_from BIGINT NOT NULL, d_to BIGINT NOT NULL, plan TEXT NOT NULL, price INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new','paid','work','done','cancel')), history JSONB NOT NULL,
  link TEXT, pdf TEXT, created BIGINT NOT NULL, citizenship TEXT, depart TEXT, travelers TEXT, wishes TEXT, consent BIGINT);
CREATE TABLE IF NOT EXISTS routes(n BIGINT PRIMARY KEY REFERENCES orders(n) ON DELETE CASCADE, html TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS orders_contact ON orders(contact);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
