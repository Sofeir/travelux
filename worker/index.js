// Travelux API on Cloudflare Workers + D1. Deploy steps are in wrangler.toml.
const PLANS = { 'Базовый': 990, 'Стандарт': 2490, 'Премиум': 4990 };
const STATUSES = ['new', 'paid', 'work', 'done', 'cancel'];
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,authorization,x-admin-key', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', ...CORS } });
const fail = (m, s = 400) => json({ error: m }, s);
const norm = s => String(s || '').trim().toLowerCase().replace(/^@/, '');
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));

async function hash(pass, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, k, 256));
}
const pub = u => ({ name: u.name, login: u.login, via: u.via, citizenship: u.citizenship || '', depart: u.depart || '' });
const admin = (req, env) => env.ADMIN_KEY && req.headers.get('x-admin-key') === env.ADMIN_KEY;
const num = id => parseInt(String(id).replace('TX-', ''), 10) - 1000;
const row = r => ({ id: 'TX-' + (1000 + r.n), stops: JSON.parse(r.stops), from: r.d_from, to: r.d_to, plan: r.plan, price: r.price, status: r.status, history: JSON.parse(r.history), link: r.link, pdf: r.pdf, created: r.created, citizenship: r.citizenship, depart: r.depart, travelers: r.travelers, wishes: r.wishes });

async function session(req, env) {
  const t = (req.headers.get('authorization') || '').replace('Bearer ', '');
  if (!t) return null;
  return env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=?').bind(t).first();
}
async function open(env, u) {
  const token = rnd(24);
  await env.DB.prepare('INSERT INTO sessions(token,user_id,created) VALUES(?,?,?)').bind(token, u.id, Date.now()).run();
  // shortcut: guest orders (no login) are not attached by contact, anyone could claim a stranger's @handle. Add a code check via Telegram/email first.
  return json({ token, user: pub(u) });
}
async function notify(env, o) {
  const text = `Новая заявка ${o.id}\n${o.stops.join(' → ')}\n${o.plan}, ${o.price} ₽\nВылет из: ${o.depart}\nГражданство: ${o.citizenship}\nКто едет: ${o.travelers}${o.wishes ? '\nПожелания: ' + o.wishes : ''}\nКонтакт: ${o.contact}`;
  const jobs = [];
  if (env.TG_TOKEN && env.TG_CHAT) jobs.push(fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: env.TG_CHAT, text }) }));
  if (env.RESEND_KEY && env.MAIL_TO) jobs.push(fetch('https://api.resend.com/emails', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.RESEND_KEY }, body: JSON.stringify({ from: env.MAIL_FROM || 'Travelux <onboarding@resend.dev>', to: env.MAIL_TO, subject: 'Новая заявка ' + o.id, text }) }));
  await Promise.allSettled(jobs);
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url), path = url.pathname;
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    try {
      if (path === '/api/register') {
        const login = String(body.login || '').trim(), k = norm(login), pass = String(body.pass || '');
        if (!k || k.length > 100) return fail('Укажите Telegram или почту');
        if (pass.length < 6 || pass.length > 200) return fail('Пароль: минимум 6 символов');
        if (body.consent !== true) return fail('Отметьте согласие на обработку данных');
        if (await env.DB.prepare('SELECT 1 FROM users WHERE login_key=?').bind(k).first()) return fail('Этот логин уже занят', 409);
        const salt = rnd(16), u = { name: String(body.name || '').trim().slice(0, 60) || 'Путешественник', login, via: /@.+\./.test(login) ? 'mail' : 'tg' };
        const r = await env.DB.prepare('INSERT INTO users(login_key,login,name,via,salt,hash,created,consent) VALUES(?,?,?,?,?,?,?,?)').bind(k, login, u.name, u.via, salt, await hash(pass, salt), Date.now(), Date.now()).run();
        return open(env, { ...u, id: r.meta.last_row_id });
      }
      if (path === '/api/login') {
        const u = await env.DB.prepare('SELECT * FROM users WHERE login_key=?').bind(norm(body.login)).first();
        if (!u || (await hash(String(body.pass || ''), u.salt)) !== u.hash) return fail('Неверный логин или пароль', 401);
        return open(env, u);
      }
      if (path === '/api/logout') {
        const t = (req.headers.get('authorization') || '').replace('Bearer ', '');
        if (t) await env.DB.prepare('DELETE FROM sessions WHERE token=?').bind(t).run();
        return json({ ok: true });
      }
      if (path === '/api/profile') {
        const u = await session(req, env); if (!u) return fail('Нужен вход', 401);
        const t = (v, n) => String(v || '').trim().slice(0, n);
        await env.DB.prepare('UPDATE users SET name=?,citizenship=?,depart=? WHERE id=?').bind(t(body.name, 60) || u.name, t(body.citizenship, 60), t(body.depart, 60), u.id).run();
        return json({ user: pub({ ...u, name: t(body.name, 60) || u.name, citizenship: t(body.citizenship, 60), depart: t(body.depart, 60) }) });
      }
      if (path === '/api/route') {   // the finished route page: only the owner, only when the order is done
        const u = await session(req, env); if (!u) return fail('Нужен вход', 401);
        const n = num(url.searchParams.get('id')), o = await env.DB.prepare('SELECT user_id,status FROM orders WHERE n=?').bind(n).first();
        const html = o && o.user_id === u.id && o.status === 'done' && await env.ROUTES.get('route:' + n);
        return html ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', ...CORS } }) : fail('Маршрут не найден', 404);
      }
      if (path === '/api/me') { const u = await session(req, env); return u ? json({ user: pub(u) }) : fail('Нужен вход', 401); }
      if (path === '/api/orders' && req.method === 'GET') {
        const u = await session(req, env); if (!u) return fail('Нужен вход', 401);
        const { results } = await env.DB.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY created DESC').bind(u.id).all();
        return json({ orders: results.map(row) });
      }
      if (path === '/api/orders') {
        const stops = Array.isArray(body.stops) ? body.stops.map(s => String(s).slice(0, 60)).filter(Boolean).slice(0, 12) : [];
        const contact = norm(body.contact), t = (v, n) => String(v || '').trim().slice(0, n);
        const citizenship = t(body.citizenship, 60), depart = t(body.depart, 60), travelers = t(body.travelers, 120), wishes = t(body.wishes, 300);
        if (!stops.length || !contact || contact.length > 100 || !citizenship || !depart || !travelers || !PLANS[body.plan] || !(body.from > 0) || !(body.to >= body.from)) return fail('Заполните все поля заявки');
        if (body.consent !== true) return fail('Отметьте согласие на обработку данных');
        const u = await session(req, env), now = Date.now(), hist = JSON.stringify([{ s: 'new', t: now }]);
        const r = await env.DB.prepare('INSERT INTO orders(user_id,contact,stops,d_from,d_to,plan,price,status,history,created,citizenship,depart,travelers,wishes,consent) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(u ? u.id : null, contact, JSON.stringify(stops), body.from, body.to, body.plan, PLANS[body.plan], 'new', hist, now, citizenship, depart, travelers, wishes || null, now).run();
        const o = { id: 'TX-' + (1000 + r.meta.last_row_id), stops, plan: body.plan, price: PLANS[body.plan], contact, citizenship, depart, travelers, wishes };
        ctx.waitUntil(notify(env, o));
        return json({ id: o.id });
      }
      if (path.startsWith('/api/admin/') && !admin(req, env)) return fail('Нет доступа', 403);
      if (path === '/api/admin/orders') {
        const { results } = await env.DB.prepare('SELECT * FROM orders ORDER BY created DESC LIMIT 300').all();
        return json({ orders: results.map(r => ({ ...row(r), contact: r.contact, guest: !r.user_id })) });
      }
      if (path === '/api/admin/route') {   // POST {id, html}: stores the rendered route; the owner opens it from the cabinet
        const n = num(body.id), html = String(body.html || '');
        if (!(await env.DB.prepare('SELECT 1 FROM orders WHERE n=?').bind(n).first()) || !html.startsWith('<!doctype html>')) return fail('Заказ или файл не найден', 404);
        await env.ROUTES.put('route:' + n, html);
        await env.DB.prepare("UPDATE orders SET link='api' WHERE n=?").bind(n).run();
        return json({ ok: true, kb: Math.round(html.length / 1024) });
      }
      if (path === '/api/admin/status') {   // POST {id:'TX-1001', status:'work'} with header x-admin-key
        const n = num(body.id);
        const o = await env.DB.prepare('SELECT * FROM orders WHERE n=?').bind(n).first();
        if (!o || !STATUSES.includes(body.status)) return fail('Заказ или статус не найден', 404);
        const h = JSON.parse(o.history); h.push({ s: body.status, t: Date.now() });
        await env.DB.prepare('UPDATE orders SET status=?,history=?,link=COALESCE(?,link),pdf=COALESCE(?,pdf) WHERE n=?').bind(body.status, JSON.stringify(h), body.link || null, body.pdf || null, n).run();
        return json({ ok: true });
      }
      return fail('Не найдено', 404);
    } catch (e) { return fail('Ошибка сервера', 500); }
  }
};
// shortcut: no rate limit on login/register, add Cloudflare rate-limit rules before public launch.
