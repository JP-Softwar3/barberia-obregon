/* Versión con Supabase para GitHub Pages: las mismas rutas /api/... de la app,
   respondidas por la Edge Function "api" de Supabase (los datos quedan en la base,
   no en el teléfono). El panel pide usuario y contraseña; el servidor los verifica
   y revisa el pase en cada consulta del panel. */
(() => {
  'use strict';
  const CFG = window.SB_CONFIG;                 // { url, key } — la llave pública (anon) de Supabase
  const FN = CFG.url.replace(/\/$/, '') + '/functions/v1/api/';
  const SKEY = 'barberia.sb.session';
  const realFetch = window.fetch.bind(window);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Sesión del panel ----------
  // Vive sólo mientras el panel está abierto (sessionStorage): al volver a abrirlo siempre
  // pide usuario y contraseña. El servidor verifica el pase en cada consulta.
  const getSession = () => { try { return JSON.parse(sessionStorage.getItem(SKEY)); } catch { return null; } };
  const setSession = (s) => { try { if (s) sessionStorage.setItem(SKEY, JSON.stringify(s)); else sessionStorage.removeItem(SKEY); } catch { /* sin almacenamiento */ } };
  const lastUser = () => { try { return localStorage.getItem(SKEY + '.user') || ''; } catch { return ''; } };

  // ---------- Las llamadas a /api/ van a la función de Supabase ----------
  async function callFn(path, opts = {}) {
    const headers = { apikey: CFG.key, Authorization: `Bearer ${CFG.key}` };
    const s = getSession();
    if (s && (path.startsWith('admin/') || path === 'boot/agenda')) headers['x-user-token'] = s.token;
    let body = opts.body;
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      if (typeof body !== 'string') body = JSON.stringify(body);
    }
    return realFetch(FN + path, { method: opts.method || (body ? 'POST' : 'GET'), headers, body });
  }
  async function callJson(path, body) {
    const r = await callFn(path, body ? { body } : {});
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) throw Object.assign(new Error(d.error || 'No se pudo conectar. Revisa tu internet.'), { status: r.status });
    return d;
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

  // "Salir" del panel: borra la sesión y regresa a la página de clientes
  const realSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    if (/admin\/logout/.test(this.getAttribute('action') || '')) { setSession(null); location.href = './'; return; }
    return realSubmit.call(this);
  };

  // ---------- Pantallas de carga, error, crear administrador y entrar ----------
  const SCISSORS = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/></svg>';
  function screen(html) {
    let el = document.getElementById('sbScreen');
    if (!el) { el = document.createElement('div'); el.id = 'sbScreen'; el.className = 'sb-screen'; document.body.appendChild(el); }
    el.innerHTML = html;
    return el;
  }
  const clearScreen = () => document.getElementById('sbScreen')?.remove();
  const loading = () => screen('<div class="sb-card sb-center"><span class="sb-spin" aria-hidden="true"></span><p>Cargando…</p></div>');
  const field = (name, label, type, extra = '') => `<label class="field"><span>${label}</span><input name="${name}" type="${type}" ${extra}></label>`;

  /** Formulario genérico: muestra el error que devuelva el servidor y se queda hasta que salga bien. */
  function form(html, focus, send) {
    return new Promise((resolve) => {
      const el = screen(html);
      const f = el.querySelector('form');
      setTimeout(() => (f.querySelector(focus) || f.querySelector('input')).focus(), 50);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = f.querySelector('button[type=submit]');
        const err = f.querySelector('.sb-err');
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = 'Un momento…';
        try {
          const d = await send(f);
          setSession({ token: d.token, user: d.user });
          try { localStorage.setItem(SKEY + '.user', d.user.username); } catch { /* sin almacenamiento */ }
          resolve();
        } catch (ex) {
          err.hidden = false;
          err.textContent = ex.message;
          btn.disabled = false;
          btn.textContent = label;
        }
      });
    });
  }
  const loginForm = (msg = '') => form(`<form class="sb-card" novalidate autocomplete="on">
      <span class="sb-mark">${SCISSORS}</span>
      <h1>Panel de la barbería</h1>
      <p class="sb-sub">Entra con tu usuario y contraseña.</p>
      ${field('username', 'Usuario', 'text', `autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(lastUser())}"`)}
      ${field('password', 'Contraseña', 'password', 'autocomplete="current-password"')}
      <p class="sb-err" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Entrar</button>
      <a class="sb-link" href="./">Ir a la página de clientes</a>
    </form>`, lastUser() ? '[name=password]' : '[name=username]', (f) => {
    if (!f.username.value.trim() || !f.password.value) throw new Error('Escribe tu usuario y tu contraseña.');
    return callJson('auth/login', { username: f.username.value.trim(), password: f.password.value });
  });
  const setupForm = () => form(`<form class="sb-card" novalidate>
      <span class="sb-mark">${SCISSORS}</span>
      <h1>Crea tu acceso</h1>
      <p class="sb-sub">Es la primera vez que se abre el panel. Elige el usuario y la contraseña del administrador.</p>
      ${field('name', 'Tu nombre', 'text', 'autocomplete="name" maxlength="100"')}
      ${field('username', 'Usuario', 'text', 'autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" placeholder="Ej. jorge"')}
      ${field('password', 'Contraseña', 'password', 'autocomplete="new-password" placeholder="Mínimo 6 caracteres"')}
      ${field('password2', 'Repite la contraseña', 'password', 'autocomplete="new-password"')}
      <p class="sb-err" hidden></p>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Crear y entrar</button>
    </form>`, '[name=name]', (f) => callJson('auth/setup', { name: f.name.value.trim(), username: f.username.value.trim(), password: f.password.value, password2: f.password2.value }));

  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.body.appendChild(s); });
  function retry(msg) {
    return new Promise((res) => {
      const el = screen(`<div class="sb-card sb-center"><h1>No se pudo cargar</h1><p class="sb-sub">${esc(msg || 'Revisa tu conexión a internet.')}</p>
        <button class="btn btn-primary btn-lg btn-block" type="button">Intentar de nuevo</button></div>`);
      el.querySelector('button').addEventListener('click', () => { loading(); res(); });
    });
  }

  window.SB = {
    /** Carga los datos iniciales desde Supabase (en el panel, después de entrar) y luego los scripts. */
    async start(kind, scripts) {
      loading();
      let boot = null;
      let msg = '';
      for (;;) {
        try {
          if (kind === 'agenda' && !getSession()) {
            const st = await callJson('auth/status');
            if (st.needsSetup) await setupForm(); else await loginForm(msg);
            loading();
          }
          boot = await callJson('boot/' + kind);
          break;
        } catch (ex) {
          if (kind === 'agenda' && (ex.status === 401 || ex.status === 403)) { setSession(null); msg = ex.message; continue; }
          await retry(ex.message);
        }
      }
      if (kind === 'agenda') {
        boot.bookingUrl = new URL('./', location.href).href;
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
    /** El pase venció a media operación: se vuelve a pedir y se recarga. */
    async relogin(msg) {
      setSession(null);
      await loginForm(msg || 'Tu sesión terminó. Inicia sesión de nuevo.');
      location.reload();
    },
  };
})();
