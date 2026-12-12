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
    // Nunca esperar para siempre (redes móviles lentas o que se traban): 20 s, o 60 s si se sube una foto
    const ctl = 'AbortController' in window ? new AbortController() : null;
    const t = ctl && setTimeout(() => ctl.abort(), body instanceof FormData ? 60000 : 20000);
    try {
      return await realFetch(FN + path, { method: opts.method || (body ? 'POST' : 'GET'), headers, body, signal: ctl?.signal });
    } finally { clearTimeout(t); }
  }
  async function callJson(path, body) {
    let r;
    try { r = await callFn(path, body ? { body } : {}); } catch (e) {
      window.SB_NET = e?.name === 'AbortError' ? 'a tiempo los datos del servidor (Supabase)' : 'los datos del servidor (Supabase)';
      throw new Error(e?.name === 'AbortError' ? 'El servidor tardó demasiado en contestar. Revisa tu señal e inténtalo de nuevo.' : 'Sin conexión con el servidor. Revisa tu internet e inténtalo de nuevo.');
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) throw Object.assign(new Error(d.error || 'No se pudo conectar. Revisa tu internet.'), { status: r.status });
    return d;
  }
  // Android/Chrome avisa una sola vez que la app se puede instalar: se guarda para el botón "Instalar app"
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__bip = e; });

  // Los datos se piden desde el <head>, mientras el teléfono descarga estilos y scripts
  const KIND = window.SB_KIND || '';
  let early = KIND === 'book' || (KIND === 'agenda' && getSession()) ? callJson('boot/' + KIND) : null;
  early?.catch(() => { /* se reintenta en start() */ });
  const BOOT_KEY = 'barberia.sb.boot.book';
  const readBoot = () => { try { return JSON.parse(localStorage.getItem(BOOT_KEY)); } catch { return null; } };
  const saveBoot = (b) => { try { localStorage.setItem(BOOT_KEY, JSON.stringify(b)); } catch { /* sin espacio */ } };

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

  // "Salir" del panel: este teléfono deja de recibir avisos, se borra la sesión y regresa a la página de clientes
  const realSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    if (/admin\/logout/.test(this.getAttribute('action') || '')) {
      (async () => {
        try { await Promise.race([window.UI?.pushUnsubscribe?.(), new Promise((r) => setTimeout(r, 2500))]); } catch { /* se borra solo al vencer */ }
        setSession(null);
        location.href = './';
      })();
      return;
    }
    return realSubmit.call(this);
  };

  // ---------- Pantallas de carga, error, crear administrador y entrar ----------
  function screen(html) {
    let el = document.getElementById('sbScreen');
    if (!el) { el = document.createElement('div'); el.id = 'sbScreen'; el.className = 'sb-screen'; document.body.appendChild(el); }
    el.innerHTML = html;
    return el;
  }
  const clearScreen = () => {
    const el = document.getElementById('sbScreen');
    if (!el) return;
    el.classList.add('out'); // se desvanece sobre la página ya lista
    setTimeout(() => el.remove(), 260);
  };
  // Esqueleto con la forma de la página mientras llegan los datos (en vez de un "Cargando…")
  const SK = (w, h, r = 10, extra = '') => `<i class="sk" style="width:${w};height:${h};border-radius:${r}px;${extra}"></i>`;
  const SKELETON = {
    book: () => `<div class="sk-page sk-book">
        <div class="sk-top">${SK('38px', '38px', 19)}${SK('140px', '14px', 7)}</div>
        ${SK('100%', 'auto', 0, 'aspect-ratio:1/1;display:block')}
        <div class="sk-pad">${SK('100%', '56px', 14)}<div class="sk-row">${SK('auto', '56px', 14, 'flex:1')}${SK('auto', '56px', 14, 'flex:1')}</div>
        ${SK('60%', '16px', 8, 'margin-top:12px')}<div class="sk-row">${SK('132px', '150px', 14)}${SK('132px', '150px', 14)}${SK('132px', '150px', 14)}</div></div></div>`,
    agenda: () => `<div class="sk-page sk-agenda">
        <div class="sk-top">${SK('38px', '38px', 19)}<span class="sk-col">${SK('160px', '16px', 8)}${SK('110px', '12px', 6)}</span></div>
        ${SK('100%', '110px', 16)}<div class="sk-grid">${SK('100%', '86px', 14)}${SK('100%', '86px', 14)}${SK('100%', '86px', 14)}${SK('100%', '86px', 14)}</div>
        ${SK('100%', '120px', 16)}</div>`,
  };
  const loading = (kind = KIND || 'book') => screen(SKELETON[kind] ? SKELETON[kind]() : SKELETON.book());
  const field = (name, label, type, extra = '') => `<label class="field"><span>${label}</span><input name="${name}" type="${type}" ${extra}></label>`;

  /** Formulario genérico: muestra el error que devuelva el servidor y se queda hasta que salga bien. */
  function form(html, focus, send) {
    return new Promise((resolve) => {
      const el = screen(html);
      window.SB_DONE?.(); // ya se ve algo con qué trabajar
      const f = el.querySelector('form');
      // El teclado no se abre solo: se toca el campo para escribir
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
      <img class="sb-mark" src="assets/img/logo.svg" alt="">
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
      <img class="sb-mark" src="assets/img/logo.svg" alt="">
      <h1>Crea tu acceso</h1>
      <p class="sb-sub">Es la primera vez que se abre el panel. Elige el usuario y la contraseña del administrador.</p>
      ${field('name', 'Tu nombre', 'text', 'autocomplete="name" maxlength="100"')}
      ${field('username', 'Usuario', 'text', 'autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" placeholder="Ej. jorge"')}
      ${field('password', 'Contraseña', 'password', 'autocomplete="new-password" placeholder="Mínimo 6 caracteres"')}
      ${field('password2', 'Repite la contraseña', 'password', 'autocomplete="new-password"')}
      <p class="sb-err" hidden></p>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Crear y entrar</button>
    </form>`, '[name=name]', (f) => callJson('auth/setup', { name: f.name.value.trim(), username: f.username.value.trim(), password: f.password.value, password2: f.password2.value }));

  // Un script que no llega en 15 s se vuelve a pedir una vez; si tampoco, se avisa (nunca pantalla en blanco)
  const loadOne = (src) => new Promise((res, rej) => {
    const s = document.createElement('script');
    const t = setTimeout(() => { s.remove(); rej(new Error('timeout')); }, 15000);
    s.src = src;
    s.onload = () => { clearTimeout(t); res(); };
    s.onerror = () => { clearTimeout(t); s.remove(); rej(new Error('error')); };
    document.body.appendChild(s);
  });
  async function loadScripts(scripts) {
    for (const src of scripts) {
      if (src.includes('common.js') && window.UI) continue;
      try { await loadOne(src); } catch { try { await loadOne(src + (src.includes('?') ? '&' : '?') + 'r=' + Date.now()); } catch { window.SB_NET = 'los scripts de la app'; throw new Error('No se pudieron descargar los archivos de la app. Revisa tu señal e inténtalo de nuevo.'); } }
    }
  }
  function retry(msg) {
    return new Promise((res) => {
      const el = screen(`<div class="sb-card sb-center"><h1>No se pudo cargar</h1><p class="sb-sub">${esc(msg || 'Revisa tu conexión a internet.')}</p>
        <button class="btn btn-primary btn-lg btn-block" type="button">Intentar de nuevo</button></div>`);
      window.SB_DONE?.();
      el.querySelector('button').addEventListener('click', () => { loading(); res(); });
    });
  }

  window.SB = {
    /** Carga los datos iniciales desde Supabase (en el panel, después de entrar) y luego los scripts. */
    async start(kind, scripts) {
      // Clientes: si ya abrió antes, la página sale al instante con los datos guardados
      // y se actualiza sola en cuanto contesta el servidor
      const cached = kind === 'book' ? readBoot() : null;
      if (cached?.barbers?.length) {
        window.BOOK_BOOT = cached;
        for (;;) { try { await loadScripts(scripts); break; } catch (ex) { await retry(ex.message); } }
        clearScreen();
        window.SB_DONE?.();
        const fresh = early || callJson('boot/book');
        early = null;
        fresh.then((b) => {
          saveBoot(b);
          if (JSON.stringify(b) !== JSON.stringify(cached)) window.dispatchEvent(new CustomEvent('sb:boot', { detail: b }));
        }).catch(() => { /* sin internet: se queda con lo guardado */ });
        return;
      }
      loading(kind);
      let boot = null;
      let msg = '';
      for (;;) {
        try {
          if (kind === 'agenda' && !getSession()) {
            early = null;
            const st = await callJson('auth/status');
            if (st.needsSetup) await setupForm(); else await loginForm(msg);
            loading(kind);
          }
          boot = await (early || callJson('boot/' + kind));
          early = null;
          break;
        } catch (ex) {
          early = null;
          if (kind === 'agenda' && (ex.status === 401 || ex.status === 403)) { setSession(null); msg = ex.message; continue; }
          await retry(ex.message);
        }
      }
      if (kind === 'agenda') {
        try { boot.bookingUrl = new URL('./', location.href).href; } catch { boot.bookingUrl = location.href.replace(/admin(\.html)?([?#].*)?$/, ''); }
        window.AGENDA_BOOT = boot;
      } else {
        saveBoot(boot);
        window.BOOK_BOOT = boot;
        if (!boot.barbers.length) {
          const main = document.getElementById('capp');
          if (main) main.innerHTML = '<div class="done"><h2>Muy pronto</h2><p>Estamos preparando las reservas en línea. Mientras tanto, llámanos para agendar tu cita.</p></div>';
        }
      }
      for (;;) { try { await loadScripts(scripts); break; } catch (ex) { await retry(ex.message); loading(kind); } }
      clearScreen();
      window.SB_DONE?.();
    },
    /** El pase venció a media operación: se vuelve a pedir y se recarga. */
    async relogin(msg) {
      setSession(null);
      await loginForm(msg || 'Tu sesión terminó. Inicia sesión de nuevo.');
      location.reload();
    },
  };
})();
