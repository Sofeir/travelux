/* Travelux client API. TLX_API empty = demo mode (data lives in this browser only). After deploying worker/, put its URL in config.js. */
(() => {
  const BASE = (window.TLX_API || '').replace(/\/$/, ''), ls = localStorage;
  const J = (k, d) => JSON.parse(ls.getItem(k) || d), S = (k, v) => ls.setItem(k, JSON.stringify(v));
  const norm = s => String(s || '').trim().toLowerCase().replace(/^@/, '');
  const PRICE = { 'Базовый': 990, 'Стандарт': 2490, 'Премиум': 4990 };
  const D = 864e5;

  async function http(path, body) {
    const t = ls.getItem('tlx_tok');
    const r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: body && JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Нет связи с сервером');
    return j;
  }

  /* demo mode */
  const sess = () => ls.getItem('tlx_sess');
  const seed = owner => { const n = Date.now(), h = (s, d) => ({ s, t: n - d * D });
    return [
      { id: 'TX-1001', owner, stops: ['Пекин', 'Шанхай'], from: n - 40 * D, to: n - 33 * D, plan: 'Стандарт', price: 2490, status: 'done', history: [h('new', 12), h('paid', 12), h('work', 11), h('done', 9)], link: '#', pdf: '#', created: n - 12 * D },
      { id: 'TX-1002', owner, stops: ['Париж', 'Рим', 'Венеция'], from: n + 30 * D, to: n + 40 * D, plan: 'Премиум', price: 4990, status: 'work', history: [h('new', 3), h('paid', 3), h('work', 2)], created: n - 3 * D },
      { id: 'TX-1003', owner, stops: ['Токио', 'Киото'], from: n + 75 * D, to: n + 85 * D, plan: 'Базовый', price: 990, status: 'new', history: [h('new', 0)], created: n }
    ]; };
  const demo = {
    async register({ name, login, pass, via }) {
      const u = J('tlx_users', '{}'), k = norm(login);
      if (!k) throw new Error('Укажите Telegram или почту');
      if (pass.length < 6) throw new Error('Пароль: минимум 6 символов');
      if (u[k]) throw new Error('Этот логин уже занят');
      u[k] = { name: name.trim() || 'Путешественник', login: login.trim(), pass, via }; S('tlx_users', u);
      S('tlx_orders', J('tlx_orders', '[]').concat(seed(k))); ls.setItem('tlx_sess', k); return u[k];
    },
    async login({ login, pass }) {
      const u = J('tlx_users', '{}')[norm(login)];
      if (!u || u.pass !== pass) throw new Error('Неверный логин или пароль');
      ls.setItem('tlx_sess', norm(login)); return u;
    },
    async me() { return J('tlx_users', '{}')[sess()] || null; },
    async orders() { const k = sess(); return J('tlx_orders', '[]').filter(x => x.owner === k).sort((a, b) => b.created - a.created); },
    async createOrder(o) {
      const all = J('tlx_orders', '[]'), n = Date.now(), k = sess(), contact = norm(o.contact);
      const x = { id: 'TX-' + (1000 + all.length + 1), owner: k || null, contact, stops: o.stops, from: o.from, to: o.to, plan: o.plan, price: PRICE[o.plan] || 0, status: 'new', history: [{ s: 'new', t: n }], created: n, citizenship: o.citizenship, depart: o.depart, travelers: o.travelers, wishes: o.wishes || '' };
      all.push(x); S('tlx_orders', all); return x;
    },
    async logout() { ls.removeItem('tlx_sess'); },
    async saveProfile(p) { const u = J('tlx_users', '{}'), k = sess(); Object.assign(u[k], p); S('tlx_users', u); return u[k]; },
    async route() { throw new Error('В демо-режиме маршрута нет'); }
  };

  const real = {
    async register(b) { const r = await http('/api/register', b); ls.setItem('tlx_tok', r.token); return r.user; },
    async login(b) { const r = await http('/api/login', b); ls.setItem('tlx_tok', r.token); return r.user; },
    async me() { if (!ls.getItem('tlx_tok')) return null; try { return (await http('/api/me')).user; } catch { ls.removeItem('tlx_tok'); return null; } },
    async orders() { return (await http('/api/orders')).orders; },
    createOrder: o => http('/api/orders', o),
    async logout() { try { await http('/api/logout', {}); } catch {} ls.removeItem('tlx_tok'); },
    async saveProfile(p) { return (await http('/api/profile', p)).user; },
    async route(id) {   // route page as text: it is served only with the owner's token
      const r = await fetch(BASE + '/api/route?id=' + encodeURIComponent(id), { headers: { authorization: 'Bearer ' + ls.getItem('tlx_tok') } });
      if (!r.ok) throw new Error('Маршрут пока недоступен');
      return r.text();
    }
  };

  window.tlx = { ...(BASE ? real : demo), demo: !BASE };
})();
