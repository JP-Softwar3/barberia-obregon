/* Versión con Supabase para GitHub Pages: las mismas rutas /api/... de la app,
   respondidas por la Edge Function "api" de Supabase (los datos quedan en la base,
   no en el teléfono). El panel pide iniciar sesión con Supabase Auth. */
(() => {
  'use strict';
  const CFG = window.SB_CONFIG;                 // { url, key } — la llave pública (publishable) de Supabase
  const FN = CFG.url.replace(/\/$/, '') + '/functions/v1/api/';
  const AUTH = CFG.url.replace(/\/$/, '') + '/auth/v1';
  const SKEY = 'barberia.sb.session';
  const realFetch = window.fetch.bind(window);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Sesión del panel ----------
  // La sesión vive sólo mientras el panel está abierto (sessionStorage): al volver a abrirlo
  // siempre pide correo y contraseña. El servidor (Edge Function) la verifica en cada consulta.
  const getSession = () => { try { return JSON.parse(sessionStorage.getItem(SKEY)); } catch { return null; } };
  const setSession = (s) => { try { if (s) sessionStorage.setItem(SKEY, JSON.stringify(s)); else sessionStorage.removeItem(SKEY); } catch { /* sin almacenamiento */ } };
  const lastEmail = () => { try { return localStorage.getItem(SKEY + '.email') || ''; } catch { return ''; } };
  async function authCall(grant, body) {
    const r = await realFetch(`${AUTH}/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(/invalid/i.test(d.error_description || d.msg || d.error || '') ? 'Correo o contraseña incorrectos.' : (d.error_description || d.msg || 'No se pudo iniciar sesión.'));
    const s = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600), email: d.user?.email || '' };
    setSession(s);
    try { if (s.email) localStorage.setItem(SKEY + '.email', s.email); } catch { /* sin almacenamiento */ }
    return s;
  }
  /** Token vigente (se renueva solo un minuto antes de vencer). */
  async function token() {
    let s = getSession();
    if (!s) return null;
    if (s.expires_at * 1000 - Date.now() < 60000) {
      try { s = await authCall('refresh_token', { refresh_token: s.refresh_token }); } catch { setSession(null); return null; }
    }
    return s.access_token;
  }

  // ---------- Las llamadas a /api/ van a la función de Supabase ----------
  async function callFn(path, opts = {}) {
    const headers = { apikey: CFG.key, Authorization: `Bearer ${CFG.key}` };
    if (path.startsWith('admin/') || path === 'boot/agenda') {
      const t = await token();
      if (t) headers['x-user-token'] = t;
    }
    if (opts.body && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    return realFetch(FN + path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers, body: opts.body });
  }
  window.fetch = async (input, opts = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const m = url.match(/\/api\/([^?]+(?:\?.*)?)$/);
    if (!m) return realFetch(input, opts);
    try {
      return await callFn(m[1], opts);
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'Sin conexión. Revisa tu internet e inténtalo de nuevo.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
    }
  };

  // "Salir" del panel: cierra la sesión y regresa al inicio
  const realSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    if (/admin\/logout/.test(this.getAttribute('action') || '')) {
      const s = getSession();
      if (s) realFetch(`${AUTH}/logout`, { method: 'POST', headers: { apikey: CFG.key, Authorization: `Bearer ${s.access_token}` } }).catch(() => {});
      setSession(null);
      location.href = './';
      return;
    }
    return realSubmit.call(this);
  };

  // ---------- Pantallas de carga, error e inicio de sesión ----------
  const SCISSORS = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/></svg>';
  function screen(html) {
    let el = document.getElementById('sbScreen');
    if (!el) { el = document.createElement('div'); el.id = 'sbScreen'; el.className = 'sb-screen'; document.body.appendChild(el); }
    el.innerHTML = html;
    return el;
  }
  const clearScreen = () => document.getElementById('sbScreen')?.remove();
  const loading = () => screen('<div class="sb-card sb-center"><span class="sb-spin" aria-hidden="true"></span><p>Cargando…</p></div>');

  function loginForm(msg = '') {
    return new Promise((resolve) => {
      const el = screen(`<form class="sb-card" novalidate>
        <span class="sb-mark">${SCISSORS}</span>
        <h1>Panel de la barbería</h1>
        <p class="sb-sub">Entra con tu correo y contraseña.</p>
        <label class="field"><span>Correo</span><input name="email" type="email" autocomplete="username" inputmode="email" value="${esc(lastEmail())}" required></label>
        <label class="field"><span>Contraseña</span><input name="pass" type="password" autocomplete="current-password" required></label>
        <p class="sb-err" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Entrar</button>
        <a class="sb-link" href="./">Ir a la página de clientes</a>
      </form>`);
      const f = el.querySelector('form');
      setTimeout(() => (f.email.value ? f.pass : f.email).focus(), 50);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = f.querySelector('button');
        const err = f.querySelector('.sb-err');
        if (!f.email.value.trim() || !f.pass.value) { err.hidden = false; err.textContent = 'Escribe tu correo y tu contraseña.'; return; }
        btn.disabled = true;
        btn.textContent = 'Entrando…';
        try {
          await authCall('password', { email: f.email.value.trim(), password: f.pass.value });
          resolve();
        } catch (ex) {
          err.hidden = false;
          err.textContent = ex.message;
          btn.disabled = false;
          btn.textContent = 'Entrar';
        }
      });
    });
  }

  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.body.appendChild(s); });

  window.SB = {
    /** Carga los datos iniciales desde Supabase y luego los scripts de la página. */
    async start(kind, scripts) {
      loading();
      let boot = null;
      let msg = '';
      for (;;) {
        if (kind === 'agenda' && !(await token())) { await loginForm(msg); loading(); }
        let r;
        try { r = await callFn('boot/' + kind); } catch { r = null; }
        const d = r ? await r.json().catch(() => null) : null;
        if (r && r.ok && d) { boot = d; break; }
        if (kind === 'agenda' && r && (r.status === 401 || r.status === 403)) { setSession(null); msg = d?.error || 'Inicia sesión.'; continue; }
        await new Promise((res) => {
          const el = screen(`<div class="sb-card sb-center"><h1>No se pudo cargar</h1><p class="sb-sub">${esc(d?.error || 'Revisa tu conexión a internet.')}</p>
            <button class="btn btn-primary btn-lg btn-block" type="button">Intentar de nuevo</button></div>`);
          el.querySelector('button').addEventListener('click', () => { loading(); res(); });
        });
      }
      if (kind === 'agenda') {
        boot.bookingUrl = new URL('./', location.href).href;
        boot.user = getSession()?.email || '';
        window.AGENDA_BOOT = boot;
      } else {
        window.BOOK_BOOT = boot;
        if (!boot.barbers.length) {
          const main = document.getElementById('capp');
          if (main) main.innerHTML = '<div class="done"><h2>Muy pronto</h2><p>Estamos preparando las reservas en línea. Mientras tanto, llámanos para agendar tu cita.</p></div>';
        }
      }
      for (const src of scripts) await loadScript(src);
      clearScreen();
    },
    /** La sesión venció a media operación: se vuelve a pedir y se recarga. */
    async relogin(msg) {
      setSession(null);
      await loginForm(msg || 'Tu sesión terminó. Inicia sesión de nuevo.');
      location.reload();
    },
  };
})();
