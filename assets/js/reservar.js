/* Página del cliente: inicio → horarios → agendar en 4 pasos → cita solicitada,
   más "Mi cita" y "Agenda del día" (como la ve el barbero, sin nombres).
   Pasos: 1 barbero · 2 servicio · 3 fecha y hora · 4 tus datos (con resumen). */
(() => {
  'use strict';
  const { icon, api, esc, toast, cap, label12, hourLabel, toMin, longDate, avatar, BASE, CSRF } = UI;
  const B = window.BOOK_BOOT;
  // Mientras una pantalla sale deslizándose sigue en la página: las búsquedas la ignoran
  let curEl = null;
  const live = (x) => !x.closest('.leaving');
  const $ = (s, r) => [...(r || curEl || document).querySelectorAll(s)].find(live) || null;
  const $$ = (s, r) => [...(r || curEl || document).querySelectorAll(s)].filter(live);
  const root = document.getElementById('capp');
  if (!root || !B.barbers.length) return;

  const STORE_ME = 'barberia.cliente';
  const STORE_CITAS = 'barberia.citas';
  const STORE_TIP = 'barberia.tip';
  const safe = (fn) => { try { fn(); } catch { /* navegador sin historial o sin almacenamiento */ } };
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  let team = B.barbers.filter((b) => !b.any);
  // Una sola opción (p. ej. aún no hay barberos: "cualquiera"): se salta el paso de elegir barbero
  let oneBarber = B.barbers.length === 1;
  // Servicios (Ajustes → Servicios): se pueden elegir varios y se guardan juntos: "corte,cejas"
  const SVC = {}, SVC_SUB = {};
  const SVC_IC = { corte: 'scissors', barba: 'user', cejas: 'eye' };
  function loadSvc() {
    const list = B.services?.length ? B.services : [{ id: 'corte', name: 'Corte', sub: 'Tijera o máquina' }, { id: 'barba', name: 'Barba', sub: 'Perfilado con navaja' }, { id: 'cejas', name: 'Cejas', sub: 'Perfilado de cejas' }];
    Object.keys(SVC).forEach((k) => { delete SVC[k]; delete SVC_SUB[k]; });
    list.forEach((x) => { SVC[x.id] = x.name; SVC_SUB[x.id] = x.sub || ''; });
  }
  loadSvc();
  const svcArr = (s) => (s === 'ambos' ? ['corte', 'barba'] : String(s || '').split(',')).filter((k) => SVC[k]);
  const svcLabel = (s) => { const n = svcArr(s).map((k) => SVC[k].toLowerCase()); const last = n.pop() || ''; const t = n.length ? `${n.join(', ')} y ${last}` : last; return t.charAt(0).toUpperCase() + t.slice(1); };
  const minsOf = (b, s) => svcArr(s).reduce((t, k) => t + (b.durations?.[k] || 0), 0);
  const STEPS = ['Barbero', 'Servicio', 'Fecha y hora', 'Tus datos'];
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const DIAS_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const PERIODS = [['Mañana', 0, 720], ['Tarde', 720, 1080], ['Noche', 1080, 1440]];
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const phoneFmt = (p) => { p = digits(p); return p.length === 10 ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p; };
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const s12 = (m) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')}`;
  const isoMin = (s) => +s.slice(11, 13) * 60 + +s.slice(14, 16);
  const LOGO = (cls, light) => `<img class="${cls}" src="${UI.BASE}/assets/img/logo${light ? '-light' : ''}.svg" alt="" aria-hidden="true">`;
  const WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.08-.13-.28-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88a9.82 9.82 0 0 1 6.99 2.9 9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89a11.82 11.82 0 0 0-3.48-8.41z"/></svg>';
  const CHK = `<span class="chk">${icon('check', 14)}</span>`;
  const ph = (b, cls = '') => `<span class="ph ${cls}">${b.any ? icon('shuffle', 22) : b.photo ? `<img src="${esc(b.photo)}" alt="">` : esc(b.initials)}</span>`;
  const waHref = (num, text) => `https://wa.me/${num}${text ? '?text=' + encodeURIComponent(text) : ''}`;
  const mapQuery = () => (B.address ? `${B.shop}, ${B.address}` : B.shop); // el mapa insertado sólo con dirección (el nombre solo da otros lugares)
  // Coordenadas de Ajustes (punto exacto); si no hay, nombre y dirección
  const coords = () => { const m = String(B.coords || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/); return m ? `${m[1]},${m[2]}` : ''; };
  const mapEmbed = () => (coords() ? `https://www.google.com/maps?q=${coords()}&z=17&output=embed&hl=es` : `https://www.google.com/maps?q=${encodeURIComponent(mapQuery())}&output=embed&hl=es`);
  // "Abrir en Google Maps": a las coordenadas de Ajustes; si no hay, al enlace o a la dirección
  const mapsHref = () => (coords() ? `https://www.google.com/maps/search/?api=1&query=${coords()}` : B.maps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery())}`);
  const shortAddr = () => String(B.address || '').replace(/\s*\b\d{5}\b\s*/, ' ').replace(/\s+,/g, ',').replace(/,\s*,/g, ',').trim(); // sin código postal

  const me = readJSON(STORE_ME, {});
  let bk = null;      // reserva en curso
  let result = null;  // cita recién agendada
  let citaCode = null;
  let dayCtx = null;  // { date, barberId, mine, preview }

  // ---------- Navegación entre pantallas ----------
  const ORDER = { home: 0, hours: 1, book: 1, lookup: 1, cita: 2, done: 2, day: 3 };
  const HASH = { hours: '#horarios', book: '#agendar', done: '#listo', day: '#agenda', lookup: '#consultar' };
  let cur = null;
  const renamed = {};   // cita cambiada de horario: código viejo → nuevo
  let notice = null;     // aviso que se muestra al volver a "Mi cita"
  // Al recargar se queda en la misma pantalla (y en el mismo paso al agendar)
  const STORE_NAV = 'barberia.nav';
  function remember() {
    safe(() => sessionStorage.setItem(STORE_NAV, JSON.stringify({
      s: cur, code: citaCode, day: dayCtx, result,
      bk: bk && { ...bk, days: {}, slots: {}, first: null },
    })));
  }
  function go(name, { push = true, back = false, p = null, replace = false, instant = false } = {}) {
    if (name === 'cita' && p?.code) {
      citaCode = renamed[p.code] || p.code;
      if (renamed[p.code] && !push) safe(() => history.replaceState({ s: 'cita', p: { code: citaCode } }, '', '#cita=' + citaCode));
    }
    if (name === 'day' && p?.date) dayCtx = p;
    if ((name === 'done' && !result) || (name === 'cita' && !citaCode) || (name === 'day' && !dayCtx)) name = 'home';
    if (name === 'book' && !bk) newBooking();
    const dir = !cur || instant ? 0 : back || ORDER[name] < ORDER[cur] ? -1 : 1;
    cur = name;
    // La pantalla anterior sale deslizándose; la nueva entra del otro lado
    root.querySelectorAll('.cs.leaving').forEach((x) => x.remove());
    const old = root.querySelector('.cs');
    if (old) UI.slideOut(old, dir, { done: () => old.remove() });
    document.body.dataset.s = name;
    const el = document.createElement('section');
    el.className = 'cs';
    root.appendChild(el);
    curEl = el;
    ({ home: renderHome, hours: renderHours, book: renderBook, done: renderDone, cita: renderCita, day: renderDay, lookup: renderLookup })[name](el);
    window.scrollTo(0, 0);
    UI.slideIn(el, dir);
    remember();
    syncFab();
    if (push) {
      const hash = name === 'cita' ? '#cita=' + citaCode : HASH[name];
      const state = { s: name, p: name === 'cita' ? { code: citaCode } : name === 'day' ? dayCtx : null };
      // Al salir de "Cita agendada" se reemplaza: regresar nunca vuelve a esa pantalla
      safe(() => history[replace ? 'replaceState' : 'pushState'](state, '', hash || location.href.split('#')[0]));
    }
  }
  addEventListener('popstate', (e) => go(e.state?.s || 'home', { push: false, back: true, p: e.state?.p }));
  function goBack() {
    if (history.state?.s && history.state.s !== 'home' && history.length > 1 && cur !== 'done') history.back();
    else go('home', { back: true });
  }

  function syncFab() {
    const fab = document.getElementById('waFab');
    if (!fab) return;
    fab.hidden = !B.whatsapp || !['home', 'hours'].includes(cur);
    if (B.whatsapp) { fab.href = waHref(B.whatsapp, `Hola, quiero información de ${B.shop}.`); fab.innerHTML = WA; }
  }

  // ---------- Horario de la barbería ----------
  const dayHours = (dow) => { const d = B.hours?.[dow] ?? B.hours?.[String(dow)]; return d && d.on ? d : null; };
  const range12 = (h) => `${label12(toMin(h.start))} – ${label12(toMin(h.end))}`;
  function shopState() {
    const now = new Date(), n = nowMin(), today = dayHours(now.getDay());
    if (today && n >= toMin(today.start) && n < toMin(today.end)) return { open: true, text: `Abierto · cierra ${label12(toMin(today.end))}` };
    if (today && n < toMin(today.start)) return { open: false, text: `Cerrado · abre hoy ${label12(toMin(today.start))}` };
    for (let i = 1; i <= 7; i++) {
      const dow = (now.getDay() + i) % 7, d = dayHours(dow);
      if (d) return { open: false, text: `Cerrado · abre ${i === 1 ? 'mañana' : 'el ' + DIAS[dow].toLowerCase()} ${label12(toMin(d.start))}` };
    }
    return { open: false, text: 'Cerrado' };
  }
  /** "Lun a Sáb · 10:00 am – 8:00 pm", "Dom · Cerrado" */
  function hoursSummary() {
    const order = [1, 2, 3, 4, 5, 6, 0];
    const groups = [];
    for (const d of order) {
      const h = dayHours(d);
      const v = h ? range12(h) : 'Cerrado';
      const g = groups[groups.length - 1];
      if (g && g.v === v) g.to = d; else groups.push({ from: d, to: d, v });
    }
    return groups.map((g) => [g.from === g.to ? DIAS_C[g.from] : `${DIAS_C[g.from]} a ${DIAS_C[g.to]}`, g.v]);
  }

  // ---------- Inicio ----------
  function renderHome(el) {
    const st = shopState();
    const tag = esc(B.tagline || 'Agenda tu cita en línea.').replace(/,\s*/, ',<br>');
    const img = B.heroImage;
    const tip = !UI.app.standalone() && !readJSON(STORE_TIP, false);
    const mapOk = !!(B.address || B.maps || coords());
    el.innerHTML = `
      <header class="ctop"><div class="brand">${LOGO('brand-logo')}<span>${esc(B.shop)}</span></div></header>
      <div class="hero ${img ? 'has-img' : ''}" ${img ? `style="--img:url('${esc(img)}')"` : ''}>
        <div class="hero-t"><h1>${tag}</h1>
          <span class="state ${st.open ? '' : 'off'}"><i></i>${esc(st.text)}</span></div>
        ${img ? '' : LOGO('hero-logo', true)}
      </div>
      <div id="upcoming"></div>
      <div class="cpad stack">
        <button class="btn btn-primary btn-xl btn-block" type="button" data-go="book">${icon('calendar-plus')} Agendar cita</button>
        <div class="row2">
          <button class="btn btn-xl" type="button" data-go="lookup">${icon('search')} Consultar cita</button>
          <button class="btn btn-xl" type="button" data-go="hours">${icon('clock')} Horarios</button>
        </div>
      </div>
      ${tip ? `<div class="itip"><span class="ic">${icon('smartphone', 18)}</span>
        <span class="t"><b>Instala la app</b><small>Agenda más rápido desde tu pantalla de inicio</small></span>
        <button class="btn btn-sm" type="button" data-install>Instalar</button>
        <button class="icon-btn sm" type="button" data-tipx aria-label="Ocultar">${icon('x', 14)}</button></div>` : ''}
      ${team.length ? `<section class="csec">
        <div class="csec-h"><h3>Nuestros barberos</h3><small>Toca uno para agendar con él</small></div>
        <div class="bwrap">${team.map((b) => `
          <button class="bcard" type="button" data-start="${b.id}">${ph(b)}
            <b>${esc(b.name)}</b><small>${esc(b.specialty || 'Barbero')}</small></button>`).join('')}</div>
      </section>` : ''}
      ${mapOk ? `<section class="csec cmap">
        <div class="csec-h"><h3>Cómo llegar</h3>${B.address ? `<small>${esc(shortAddr())}</small>` : ''}</div>
        ${B.address || coords() ? `<div class="map-frame"><iframe src="${esc(mapEmbed())}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Mapa de ${esc(B.shop)}" allowfullscreen></iframe></div>` : ''}
        <a class="btn btn-xl btn-block" href="${esc(mapsHref())}" target="_blank" rel="noopener">${icon('map-pin')} Abrir en Google Maps</a>
      </section>` : ''}
      <footer class="cfoot">
        <div class="brand">${LOGO('brand-logo', true)}<span>${esc(B.shop)}</span></div>
        <div class="cf-cols">
          <div><small>Horario</small>${hoursSummary().map(([d, v]) => `<span><b>${esc(d)}</b>${esc(v)}</span>`).join('')}</div>
          <div><small>Contacto</small>
            ${B.phone ? `<a href="tel:${esc(digits(B.phone))}">${icon('phone', 14)} ${esc(phoneFmt(B.phone))}</a>` : ''}
            ${B.whatsapp ? `<a href="${esc(waHref(B.whatsapp))}" target="_blank" rel="noopener">${icon('message', 14)} WhatsApp</a>` : ''}
            ${mapOk ? `<a href="${esc(mapsHref())}" target="_blank" rel="noopener">${icon('map-pin', 14)} ${B.address ? esc(shortAddr()) : 'Ver en el mapa'}</a>` : ''}
          </div>
        </div>
        <div class="cf-links">
          ${UI.app.standalone() ? '' : `<button type="button" data-install>${icon('smartphone', 14)} Instalar app</button>`}
          ${B.adminPost
            ? `<form method="post" action="${esc(B.admin)}"><input type="hidden" name="_csrf" value="${esc(CSRF)}"><button type="submit">${icon('scissors', 14)} Acceso barberos</button></form>`
            : `<a href="${esc(B.admin)}">${icon('scissors', 14)} Acceso barberos</a>`}
        </div>
        <a class="cf-copy" href="https://jorge-peraza.github.io/jp/" target="_blank" rel="noopener">© ${new Date().getFullYear()} JP SOFTWARE</a>
      </footer>`;
    renderUpcoming(el);
  }

  function myCitas() {
    return readJSON(STORE_CITAS, []).filter((x) => new Date(x.end) > new Date()).sort((a, b) => a.start.localeCompare(b.start));
  }
  function renderUpcoming(el) {
    const c = myCitas()[0];
    $('#upcoming', el).innerHTML = c ? `<button class="upcoming" type="button" data-cita="${esc(c.code)}">${icon('calendar', 18)}
      <span class="t"><b>Tu próxima cita</b><span>${esc(c.label)} · ${esc(c.barber)}</span></span>${icon('chevron-right', 16)}</button>` : '';
  }

  // ---------- Horarios ----------
  function renderHours(el) {
    const td = new Date().getDay();
    el.innerHTML = `
      ${topbar('Horarios', 'Días y horas de servicio', 'chevron-left')}
      <div class="cpad"><div class="hours">${[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const h = dayHours(d);
        return `<div class="${d === td ? 'today' : ''}"><span>${DIAS[d]}${d === td ? ' · hoy' : ''}</span><span>${h ? range12(h) : 'Cerrado'}</span></div>`;
      }).join('')}</div></div>
      ${team.length ? `<section class="csec dayv">
        <div class="csec-h"><h3>Agenda del día</h3></div>
        <div class="cdays" data-hdays>${hoursDays().map((d) => `<button class="cday ${d.off ? 'off' : ''}" type="button" data-hday="${d.date}" ${d.off ? 'disabled' : ''}>
          <span class="dw">${d.dw}</span><span class="dn">${d.day}</span><span class="dm">${d.off ? 'cerrado' : d.month}</span></button>`).join('')}</div>
        ${legend(false)}
        <div class="card ctl"><div class="ag-scroll" data-tlsc></div></div>
        <p class="field-note" data-tlnote></p>
      </section>
      <section class="csec">
        <div class="csec-h"><h3>Próximo horario libre</h3></div>
        ${team.map((b) => `<button class="brow" type="button" data-start="${b.id}">${ph(b, 'sm')}
          <span class="t"><b>${esc(b.name)}</b><small>${b.next ? esc(b.next.label) : 'Sin horarios por ahora'}</small></span>${icon('chevron-right', 16)}</button>`).join('')}
      </section>` : ''}
      <div class="cbar"><button class="btn btn-primary btn-xl btn-block" type="button" data-go="book">Agendar cita</button></div>`;
    // Primero hoy si aún está abierto; si no, el siguiente día que abra
    const days = hoursDays();
    const today = dayHours(new Date().getDay());
    const first = days.find((d, i) => !d.off && (i > 0 || (today && nowMin() < toMin(today.end)))) || days.find((d) => !d.off);
    if (first && team.length) showHoursDay(first.date);
  }
  /** Los próximos 7 días para ver la agenda desde Horarios. */
  function hoursDays() {
    const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i);
      return { date: UI.fmtDate(d), dw: i === 0 ? 'Hoy' : DIAS_C[d.getDay()], day: d.getDate(), month: MES[d.getMonth()], off: !dayHours(d.getDay()) };
    });
  }
  function showHoursDay(date) {
    $$('[data-hday]').forEach((b) => b.classList.toggle('on', b.dataset.hday === date));
    const mine = myCitas().find((c) => c.date === date && c.start_min != null);
    const ctx = { date, barberId: null, mine: mine ? { barber_id: mine.barber_id || 0, pending: !mine.barber_id, start: mine.start_min, end: mine.end_min } : null };
    $('[data-tlnote]').textContent = noteText(ctx);
    drawTimeline($('[data-tlsc]'), ctx);
  }

  const topbar = (title, sub, ic) => `<header class="ctop has-back">
    <button class="icon-btn" type="button" data-back aria-label="${ic === 'x' ? 'Salir' : 'Regresar'}">${icon(ic, 20)}</button>
    <div class="tt"><b>${esc(title)}</b><small data-sub>${esc(sub)}</small></div></header>`;

  // ---------- Agendar ----------
  function newBooking(barberId) {
    const b = barberId ? B.barbers.find((x) => x.id === barberId) : oneBarber ? B.barbers[0] : null;
    bk = { step: b ? 1 : 0, barber: b, svc: null, date: null, slot: null, period: null, days: {}, slots: {}, name: me.name || '', phone: me.phone || '', notes: '' };
  }
  // El cliente nunca ve cuánto dura su cita: sólo qué contrató y a qué hora
  const svcTotal = () => (bk.svc ? `Elegiste: ${svcLabel(bk.svc)}` : 'Puedes elegir más de uno.');
  const phoneOk = (p) => p >= 10 && p <= 15;
  const okStep = (s = bk.step) => (s === 0 ? !!bk.barber : s === 1 ? !!bk.svc : s === 2 ? !!bk.slot : bk.name.trim().length >= 2 && phoneOk(digits(bk.phone).length));

  function renderBook(el) {
    el.classList.add('wz');
    el.innerHTML = `${topbar(bk.resched ? 'Cambiar horario' : 'Agendar cita', '', bk.resched ? 'chevron-left' : 'x')}
      <div class="wz-body" id="stepBody"></div>
      <div class="wz-foot">
        <div class="wz-prog" aria-hidden="true" ${bk.resched ? 'hidden' : ''}>${STEPS.slice(oneBarber ? 1 : 0).map((_, i) => `${i ? '<b><i></i></b>' : ''}<span></span>`).join('')}</div>
        <div class="wz-btns">
          <button class="btn btn-xl" type="button" data-prev>${bk.resched ? 'Cancelar' : icon('chevron-left') + ' Regresar'}</button>
          <button class="btn btn-primary btn-xl" type="button" data-next>Siguiente</button>
        </div>
      </div>`;
    renderStep(0);
  }

  function renderStep(dir) {
    const body = $('#stepBody');
    if (!body) return;
    // El paso anterior sale hacia un lado y el nuevo entra deslizándose del otro
    body.querySelectorAll('.wz-in.leaving').forEach((x) => x.remove());
    const old = body.querySelector('.wz-in');
    if (old && dir) UI.slideOut(old, dir, { abs: true, done: () => old.remove() });
    else old?.remove();
    const inner = document.createElement('div');
    inner.className = 'wz-in';
    inner.innerHTML = [stepBarber, stepSvc, stepTime, stepData][bk.step]();
    body.appendChild(inner);
    body.scrollTop = 0;
    UI.slideIn(inner, dir);
    if (bk.step === 2) loadDays();
    if (bk.step === 3) bindData();
    syncBar();
  }
  function syncBar() {
    remember();
    if (bk.resched) { // sólo se cambia el horario de una cita
      $('[data-sub]').textContent = `Tu cita: ${bk.replaceLabel}`;
      const nb = $('[data-next]');
      nb.disabled = !bk.slot;
      nb.innerHTML = `${icon('check')} Guardar horario`;
      return;
    }
    const off = oneBarber ? 1 : 0; // sin el paso de barbero hay 3 pasos
    const n = bk.step - off;
    $('[data-sub]').textContent = `Paso ${n + 1} de ${STEPS.length - off} · ${STEPS[bk.step]}`;
    $$('.wz-prog span').forEach((s, i) => { s.className = i < n ? 'dn' : i === n ? 'on' : ''; });
    $$('.wz-prog b').forEach((b, i) => b.classList.toggle('dn', i < n));
    const next = $('[data-next]');
    next.disabled = !okStep();
    next.innerHTML = bk.step === 3 ? `${icon('check')} Agendar cita` : `Siguiente ${icon('chevron-right')}`;
  }
  function goStep(n) {
    const dir = n > bk.step ? 1 : -1;
    bk.step = n;
    renderStep(dir);
  }

  // 1. Barbero
  function stepBarber() {
    return `<h2>¿Con quién te quieres cortar?</h2><p class="lead">Elige a tu barbero o al primero que esté libre.</p>
      <div class="opts">${B.barbers.map((b) => `
        <button class="opt ${b.any ? 'any' : ''}" type="button" data-barber="${b.id}" aria-pressed="${bk.barber?.id === b.id}">${ph(b)}
          <span class="t"><b>${esc(b.name)}</b><small>${esc(b.specialty || 'Barbero')}</small>
            <small class="nx">${b.next ? `${icon('clock', 12)} ${esc(b.next.label)}` : 'Sin horarios por ahora'}</small></span>${CHK}</button>`).join('')}</div>`;
  }
  // 2. Servicio
  function stepSvc() {
    const sel = svcArr(bk.svc);
    return `<h2>¿Qué te vas a hacer?</h2><p class="lead">Elige uno o varios servicios.</p>
      <div class="opts">${Object.keys(SVC).map((s) => `
        <button class="opt svc" type="button" data-svc="${s}" aria-pressed="${sel.includes(s)}">
          <span class="ph">${icon(SVC_IC[s] || 'scissors', 20)}</span>
          <span class="t"><b>${esc(SVC[s])}</b>${SVC_SUB[s] ? `<small>${esc(SVC_SUB[s])}</small>` : ''}</span>${CHK}</button>`).join('')}</div>
      <p class="svc-total" data-svctotal>${svcTotal()}</p>`;
  }
  // 3. Fecha y hora
  function stepTime() {
    return `<h2>${bk.resched ? 'Elige tu nuevo horario' : 'Elige fecha y hora'}</h2><p class="lead">${bk.resched ? `Mismo barbero y servicio. Tu cita actual es el ${esc(bk.replaceLabel)}.` : `Con al menos ${leadText()} de anticipación.`}</p>
      <button class="first ${bk.viaFirst && bk.slot ? 'on' : ''}" type="button" data-first>${icon('clock', 18)}<span class="t"><b>Primer horario disponible</b><small data-first-l>Buscando…</small></span>${icon('chevron-right', 16)}</button>
      <div class="cdays" data-days>${'<span class="cday skel"></span>'.repeat(7)}</div>
      <div class="tm-head"><b data-dtitle>&nbsp;</b>${team.length ? `<button class="mini-link" type="button" data-dayview>${icon('timeline', 14)} Agenda del día</button>` : ''}</div>
      <div class="seg tm-seg" data-periods>${PERIODS.map(([n]) => `<button type="button" data-period="${n}" disabled>${n}</button>`).join('')}</div>
      <div data-slots><div class="slots">${'<div class="skel"></div>'.repeat(8)}</div></div>`;
  }
  const leadText = () => { const m = +B.lead || 30; return m >= 1440 ? `${Math.round(m / 1440)} ${m >= 2880 ? 'días' : 'día'}` : m >= 60 ? `${+(m / 60).toFixed(1)} ${m === 60 ? 'hora' : 'horas'}` : `${m} min`; };
  const svcKey = () => `${bk.barber.id}|${bk.svc}`;
  async function loadDays() {
    const k = svcKey();
    try {
      if (!bk.days[k]) bk.days[k] = (await api(`/api/days?barber=${bk.barber.id}&service=${bk.svc}`)).days;
    } catch (err) { $('[data-slots]').innerHTML = `<p class="empty">${esc(err.message)}</p>`; return; }
    if (bk.step !== 2 || svcKey() !== k) return;
    const days = bk.days[k];
    const firstDay = days.find((d) => d.count > 0);
    if (!bk.date || !days.some((d) => d.date === bk.date && d.count > 0)) { bk.date = firstDay?.date || days[0].date; bk.slot = null; }
    $('[data-days]').innerHTML = days.map((d) => `<button class="cday ${d.date === bk.date ? 'on' : ''} ${d.off ? 'off' : d.count ? '' : 'full'}" type="button" data-date="${d.date}" ${d.count ? '' : 'disabled'}>
      <span class="dw">${esc(d.dow === 'Hoy' ? 'Hoy' : d.dshort)}</span><span class="dn">${d.day}</span><span class="dm">${d.off ? 'cerrado' : d.count ? esc(d.month) : 'lleno'}</span></button>`).join('');
    $('[data-days] .on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    const fl = $('[data-first-l]');
    if (!firstDay) { fl.textContent = 'No hay horarios en los próximos días'; $('[data-first]').disabled = true; }
    else {
      const s = await slotsFor(firstDay.date).catch(() => null);
      const f = s?.find((x) => x.free);
      if (fl && f) { fl.textContent = `${dayWord(firstDay)} · ${f.label}`; bk.first = { date: firstDay.date, slot: f }; }
    }
    loadSlots();
  }
  const dayWord = (d) => (d.dow === 'Hoy' || d.dow === 'Mañana' ? d.dow : `${cap(d.long.split(' ')[0])} ${d.day} ${d.month}`);
  async function slotsFor(date) {
    const k = `${svcKey()}|${date}`;
    if (!bk.slots[k]) bk.slots[k] = (await api(`/api/slots?barber=${bk.barber.id}&date=${date}&service=${bk.svc}`)).slots;
    return bk.slots[k];
  }
  async function loadSlots() {
    const box = $('[data-slots]');
    if (!box) return;
    const date = bk.date;
    const d = bk.days[svcKey()].find((x) => x.date === date);
    $('[data-dtitle]').textContent = cap(d.long);
    let slots;
    try { slots = (await slotsFor(date)).filter((s) => s.free); } catch (err) { box.innerHTML = `<p class="empty">${esc(err.message)}</p>`; return; }
    if (bk.step !== 2 || bk.date !== date || !$('[data-slots]')) return;
    const counts = PERIODS.map(([, a, z]) => slots.filter((s) => s.min >= a && s.min < z).length);
    // La hora elegida decide el periodo sólo al abrir el paso; después manda lo que toque el cliente
    const inSlot = bk.slot ? PERIODS.find(([, a, z]) => bk.slot.min >= a && bk.slot.min < z)?.[0] : null;
    if (inSlot && !bk.period) bk.period = inSlot;
    if (!bk.period || !counts[PERIODS.findIndex(([n]) => n === bk.period)]) bk.period = PERIODS[counts.findIndex((c) => c > 0)]?.[0] || 'Mañana';
    $$('[data-period]').forEach((b, i) => {
      b.disabled = !counts[i];
      b.classList.toggle('on', b.dataset.period === bk.period);
      b.innerHTML = `${PERIODS[i][0]}<small>${counts[i] || '—'}</small>`;
    });
    if (!slots.length) { box.innerHTML = '<p class="empty">No quedan horarios este día. Prueba otro día.</p>'; return; }
    const [, a, z] = PERIODS.find(([n]) => n === bk.period);
    const g = slots.filter((s) => s.min >= a && s.min < z);
    box.innerHTML = `<div class="slots">${g.map((s) =>
      `<button class="slot ${bk.slot?.time === s.time && bk.date === date ? 'on' : ''}" type="button" data-time="${s.time}">${esc(s.label.replace(/ (am|pm)$/, ''))}<small>${s.label.slice(-2)}</small></button>`).join('')}</div>`;
  }

  // 4. Tus datos
  function stepData() {
    const d = bk.days[svcKey()]?.find((x) => x.date === bk.date);
    const [hint, cls] = phoneHint(digits(bk.phone).length);
    return `<h2>Tus datos</h2><p class="lead">${bk.replace ? `Tu cita del ${esc(bk.replaceLabel)} se cambiará por esta.` : 'Te escribimos por WhatsApp para confirmar tu cita.'}</p>
      <dl class="sum compact">
        ${oneBarber && bk.barber.any ? '' : `<div><dt>Barbero</dt><dd>${esc(bk.barber.any ? 'El primero libre' : bk.barber.name)}</dd>${oneBarber ? '' : '<button class="mini-link" type="button" data-edit="0">Cambiar</button>'}</div>`}
        <div><dt>Servicio</dt><dd>${esc(svcLabel(bk.svc))}</dd><button class="mini-link" type="button" data-edit="1">Cambiar</button></div>
        <div><dt>Fecha</dt><dd class="nowrap">${esc(d ? dayWord(d) : bk.date)} · ${esc(label12(bk.slot.min))}</dd><button class="mini-link" type="button" data-edit="2">Cambiar</button></div>
      </dl>
      <form class="form" id="bookForm" novalidate>
        <label class="field"><span>Teléfono (WhatsApp)</span><input name="phone" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="tel-national" maxlength="15" value="${esc(digits(bk.phone))}" placeholder="Mínimo 10 dígitos">
          <small class="hint ${cls}" data-ph>${hint}</small></label>
        <label class="field"><span>Nombre</span><input name="name" autocomplete="name" maxlength="80" value="${esc(bk.name)}" placeholder="Escribe tu nombre">
          <small class="hint ok" data-known hidden>Te reconocimos por tu número</small></label>
        <label class="field"><span>Notas para el barbero <small>(opcional)</small></span><textarea name="notes" maxlength="200" rows="2" placeholder="Ej. degradado bajo, dejar largo arriba">${esc(bk.notes)}</textarea></label>
        <div class="hp" aria-hidden="true"><label>Empresa <input name="empresa" tabindex="-1" autocomplete="off"></label></div>
      </form>`;
  }
  const phoneHint = (p) => (p === 0 ? ['Mínimo 10 dígitos. Si no es de México, agrega la lada de tu país.', '']
    : p < 10 ? [`Faltan ${10 - p} ${10 - p === 1 ? 'dígito' : 'dígitos'}`, '']
      : p <= 15 ? ['Listo', 'ok'] : ['Máximo 15 dígitos', 'err']);
  function bindData() {
    const f = $('#bookForm');
    // Si el teléfono ya tiene citas, el nombre se escribe solo
    let lastLook = '', autoName = '';
    const lookName = async (p) => {
      if (p.length < 10 || p === lastLook) return;
      lastLook = p;
      try {
        const r = await api('/api/cliente?phone=' + p);
        if (r.name && digits(f.phone.value) === p && (!f.name.value.trim() || f.name.value === autoName)) {
          f.name.value = autoName = r.name;
          bk.name = r.name;
          $('[data-known]').hidden = false;
          syncBar();
        }
      } catch { /* sin conexión: lo escribe el cliente */ }
    };
    f.phone.addEventListener('input', () => { f.phone.value = digits(f.phone.value).slice(0, 15); });
    f.name.addEventListener('input', () => { $('[data-known]').hidden = true; });
    f.addEventListener('input', () => {
      bk.name = f.name.value;
      bk.phone = f.phone.value;
      lookName(digits(bk.phone));
      bk.notes = f.notes.value;
      const [hint, cls] = phoneHint(digits(bk.phone).length);
      const h = $('[data-ph]');
      h.textContent = hint;
      h.className = 'hint ' + cls;
      syncBar();
    });
    f.addEventListener('submit', (e) => { e.preventDefault(); if (okStep()) submit(); });
    // El teclado nunca se abre solo: el cliente toca el campo cuando quiere escribir
    if (digits(bk.phone) && !bk.name) lookName(digits(bk.phone));
  }

  async function submit() {
    const btn = $('[data-next]');
    btn.disabled = true;
    btn.textContent = 'Agendando…';
    const f = $('#bookForm');
    try {
      const r = await api('/api/book', { body: { barber_id: bk.barber.id, service: bk.svc, date: bk.date, time: bk.slot.time, name: bk.name.trim(), phone: digits(bk.phone), notes: bk.notes.trim(), empresa: f?.empresa.value || '', replace: bk.replace || '' } });
      safe(() => localStorage.setItem(STORE_ME, JSON.stringify({ name: bk.name.trim(), phone: digits(bk.phone) })));
      me.name = bk.name.trim(); me.phone = digits(bk.phone);
      const citas = myCitas().filter((c) => c.code !== bk.replace).slice(-4);
      citas.push({ code: r.code, end: r.end, start: r.start, date: r.start.slice(0, 10), start_min: isoMin(r.start), end_min: isoMin(r.end), barber_id: r.barber?.id || 0, label: `${cap(r.date_label)} · ${r.time_label.split(' – ')[0]}`, barber: r.barber?.name || 'Por asignar' });
      safe(() => localStorage.setItem(STORE_CITAS, JSON.stringify(citas)));
      if (bk.resched) {
        // Regresa a "Mi cita" (ya con el nuevo horario) y avisa que se actualizó
        renamed[bk.replace] = r.code;
        notice = `Tu cita ahora es el ${r.date_label} a las ${label12(isoMin(r.start))}.`;
        bk = null;
        if (history.state?.s === 'book') history.back(); else go('cita', { replace: true, p: { code: r.code } });
        return;
      }
      result = r;
      bk = null;
      go('done', { push: false });
      safe(() => history.replaceState({ s: 'done' }, '', '#listo'));
    } catch (err) {
      toast(err.message, 'error', 5500);
      syncBar();
      if (/ocup/i.test(err.message)) {
        bk.days = {}; bk.slots = {}; bk.slot = null;
        goStep(2);
      }
    }
  }

  // ---------- Cita agendada: centrada, sólo WhatsApp y Volver al inicio ----------
  function renderDone(el) {
    const r = result;
    const num = r.barber?.whatsapp || B.whatsapp;
    const start = r.time_label.split(' – ')[0];
    const text = `Hola, soy ${me.name || ''}. Agendé ${r.service_label.toLowerCase()}${r.barber ? ' con ' + r.barber.name : ''} el ${r.date_label} a las ${start}.`;
    el.innerHTML = `<div class="cfin">
      <svg class="check-anim" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="42"/><path d="M27 43l10 10 20-21"/></svg>
      <h2>Cita Agendada</h2>
      <p class="cfin-p">Tu cita se ha registrado${r.pending ? ' y te asignaremos barbero' : ''}. Te escribiremos para confirmar tu asistencia al <span class="nowrap">${esc(phoneFmt(r.phone))}</span>.</p>
      <dl class="sum">
        <div><dt>Barbero</dt><dd>${esc(r.barber?.name || 'Por asignar')}</dd></div>
        <div><dt>Servicio</dt><dd>${esc(r.service_label)}</dd></div>
        <div><dt>Fecha</dt><dd>${esc(cap(r.date_label))}</dd></div>
        <div><dt>Hora</dt><dd class="tnum">${esc(start)}</dd></div>
      </dl>
      <div class="cfin-btns">
        ${num ? `<a class="btn btn-wa btn-xl btn-block" href="${esc(waHref(num, text))}" target="_blank" rel="noopener">${WA} Avisar por WhatsApp</a>` : ''}
        <button class="btn btn-primary btn-xl btn-block" type="button" data-go="home">Volver al inicio</button>
      </div></div>`;
  }
  // ---------- Consultar cita: escribe su celular y va directo a su cita ----------
  let lookupPhone = '';
  function renderLookup(el) {
    el.innerHTML = `${topbar('Consultar cita', '', 'chevron-left')}
      <form class="lk-center" data-lookup novalidate>
        <span class="lk-ic">${icon('calendar', 26)}</span>
        <h2>Ingresa tu número celular</h2>
        <input class="lk-input" name="phone" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="tel-national" maxlength="15" value="${esc(lookupPhone || digits(me.phone))}" placeholder="Número" aria-label="Número celular">
        <button class="btn btn-primary btn-xl btn-block" type="submit">${icon('search')} Buscar cita</button>
        <div data-lkres></div>
      </form>`;
    const f = $('[data-lookup]', el);
    f.phone.addEventListener('input', () => { f.phone.value = digits(f.phone.value).slice(0, 15); $('[data-lkres]').innerHTML = ''; });
    f.addEventListener('submit', (e) => { e.preventDefault(); lookup(f.phone.value); });
  }
  async function lookup(phone) {
    const box = $('[data-lkres]');
    const btn = $('[data-lookup] [type=submit]');
    phone = digits(phone);
    if (phone.length < 10) { box.innerHTML = '<p class="lk-msg">Escribe tu número completo (mínimo 10 dígitos).</p>'; return; }
    btn.disabled = true;
    try {
      const r = await api('/api/citas?phone=' + phone);
      lookupPhone = phone;
      if (!r.citas.length) {
        box.innerHTML = `<p class="lk-msg">No encontramos citas próximas con el ${esc(phoneFmt(phone))}.</p>
          <button class="clink center" type="button" data-go="book" data-new>Agendar una cita</button>`;
        return;
      }
      // Las que encuentre también aparecen como "Tu próxima cita" en el inicio
      const mine = myCitas();
      r.citas.forEach((x) => {
        if (mine.some((c) => c.code === x.code)) return;
        mine.push({ code: x.code, start: x.start, end: x.end, date: x.start.slice(0, 10), start_min: isoMin(x.start), end_min: isoMin(x.end), barber_id: 0, label: `${cap(x.date_label)} · ${x.time_label.split(' – ')[0]}`, barber: x.barber || 'Por asignar' });
      });
      safe(() => localStorage.setItem(STORE_CITAS, JSON.stringify(mine.slice(-6))));
      if (!me.phone) { me.phone = phone; safe(() => localStorage.setItem(STORE_ME, JSON.stringify(me))); }
      $('[data-lookup] [name=phone]').blur();
      go('cita', { p: { code: r.citas[0].code } }); // directo a su próxima cita
    } catch (err) { box.innerHTML = `<p class="lk-msg">${esc(err.message)}</p>`; }
    finally { if (btn.isConnected) btn.disabled = false; }
  }
  // ---------- Mi cita: pantalla completa y centrada, como "Cita Agendada" ----------
  async function renderCita(el) {
    const code = citaCode;
    const back = `<button class="icon-btn cfin-back" type="button" data-back aria-label="Regresar">${icon('arrow-left', 20)}</button>`;
    el.innerHTML = `${back}<div class="cfin has-back" data-cbody><div class="skel" style="height:64px;width:64px;border-radius:50%"></div><div class="skel" style="height:180px;width:100%"></div></div>`;
    let r;
    try { r = await api('/api/cita-info?c=' + encodeURIComponent(code)); } catch (err) {
      if (cur !== 'cita') return;
      safe(() => localStorage.setItem(STORE_CITAS, JSON.stringify(myCitas().filter((c) => c.code !== code))));
      $('[data-cbody]').innerHTML = `<span class="cfin-ic">${icon('calendar', 28)}</span><h2>No encontramos esa cita</h2><p class="cfin-p">${esc(err.message)}</p>
        <div class="cfin-btns"><button class="btn btn-primary btn-xl btn-block" type="button" data-go="book" data-new>Agendar una cita</button></div>`;
      return;
    }
    if (cur !== 'cita' || citaCode !== code) return;
    const a = r.appt, b = r.barber;
    const num = b?.whatsapp || B.whatsapp;
    $('[data-cbody]').innerHTML = `
      <span class="cfin-ic">${icon('scissors', 28)}</span>
      <h2>Tu cita</h2>
      <dl class="sum">
        <div><dt>Barbero</dt><dd>${esc(b?.name || 'Por asignar')}</dd></div>
        <div><dt>Servicio</dt><dd>${esc(a.service_label)}</dd></div>
        <div><dt>Fecha</dt><dd>${esc(cap(r.date_label))}</dd></div>
        <div><dt>Hora</dt><dd class="tnum">${esc(label12(a.start_min))}</dd></div>
        <div><dt>A nombre</dt><dd>${esc(a.name)}</dd></div>
      </dl>
      <div class="cfin-btns">
        ${num ? `<a class="btn btn-wa btn-xl btn-block" href="${esc(waHref(num, `Hola, tengo una cita el ${r.date_label} a las ${label12(a.start_min)}.`))}" target="_blank" rel="noopener">${WA} Enviar WhatsApp</a>` : ''}
        ${r.canCancel ? `<button class="btn btn-xl btn-block" type="button" data-resched>${icon('calendar')} Cambiar fecha u hora</button>` : ''}
        ${r.canCancel ? `<button class="btn btn-danger btn-xl btn-block" type="button" data-cancel>${icon('ban')} Cancelar mi cita</button>` : ''}
      </div>`;
    el._cita = r;
    if (notice) {
      const text = notice;
      notice = null;
      UI.overlay({ title: 'Horario actualizado', body: `<p class="muted" style="margin:0;line-height:1.6">${esc(text)}</p>`, footer: '<span class="spacer"></span><button class="btn btn-primary" type="button" data-close>Entendido</button>' });
    }
  }
  // ---------- Agenda del día (como la ve el barbero, sin nombres de clientes) ----------
  const PPM = 3; // px por minuto: un bloque de 30 min mide 90 px
  const legend = (mine, preview) => `<div class="dv-legend"><span><i class="lg-busy"></i>Ocupado</span>${mine ? `<span><i class="lg-mine"></i>${preview ? 'Tu horario' : 'Tu cita'}</span>` : ''}<span><i class="lg-off"></i>Descanso</span><span><i class="lg-free"></i>Libre</span></div>`;
  const noteText = (c) => (c.preview ? 'Estos son los horarios de tus barberos y sus descansos, el horario que elegiste está marcado de color verde.'
    : c.mine ? 'Estos son los horarios de tus barberos y sus descansos, tu cita está marcada de color verde.'
      : 'Estos son los horarios de tus barberos y sus descansos.');
  function renderDay(el) {
    const c = dayCtx;
    el.innerHTML = `${topbar('Agenda del día', cap(longDate(c.date)), 'chevron-left')}
      <div class="cpad dayv">
        ${legend(!!(c.mine || c.preview), !!c.preview)}
        <div class="card ctl"><div class="ag-scroll" data-tlsc></div></div>
        <p class="field-note">${noteText(c)}</p>
      </div>`;
    drawTimeline($('[data-tlsc]', el), c);
  }
  /** Línea de tiempo del día: la misma del panel, sólo para ver. */
  async function drawTimeline(sc, c) {
    sc.dataset.date = c.date;
    sc.innerHTML = '<div class="skel" style="height:240px;margin:12px"></div>';
    let o;
    try { o = await api('/api/day?date=' + c.date); } catch (err) {
      if (sc.isConnected && sc.dataset.date === c.date) sc.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
      return;
    }
    if (!sc.isConnected || sc.dataset.date !== c.date) return;
    const [rs, re] = o.range;
    const x = (m) => (Math.min(Math.max(m, rs), re) - rs) * PPM;
    const mine = c.mine, mark = mine || c.preview; // la cita del cliente: marca de hora arriba y guía
    const mx = mark ? x(mark.start) : null;
    let head = '';
    for (let m = rs + 60; m < re; m += 60) {
      if (mark && x(m) + 22 > mx - 4 && x(m) - 22 < mx + 72) continue; // no encimar con la marca
      head += `<span class="tl-hour" style="left:${x(m)}px">${hourLabel(m / 60)}</span>`;
    }
    if (mark) head += `<span class="tl-mark" style="left:${mx}px">${label12(mark.start)}</span>`;
    const off = (s, e, label) => {
      s = Math.max(s, rs); e = Math.min(e, re);
      if (e <= s) return '';
      return `<div class="tl-off" style="--x:${x(s)}px;--w:${(e - s) * PPM}px">${(e - s) * PPM > 64 ? label : ''}</div>`;
    };
    const block = (s, e, cls, title) => `<div class="appt ${cls}" style="--x:${x(s) + 2}px;--w:${Math.max((e - s) * PPM - 4, 34)}px"><span class="tx"><b>${title}</b><small>${s12(s)}</small></span></div>`;
    const isMine = (id, s, e) => mine && !mine.pending && mine.barber_id === id && mine.start === s && mine.end === e;
    let rows = '';
    const lane = (id, inner) => `<div class="tl-lane ${c.barberId === id ? 'is-sel' : ''}">${inner}</div>`;
    for (const r of o.rows) {
      let t = '';
      if (!r.window) t += off(rs, re, 'No trabaja este día');
      else {
        t += off(rs, r.window[0], 'Cerrado') + off(r.window[1], re, 'Cerrado');
        if (r.break) t += off(r.break[0], r.break[1], 'Descanso');
      }
      r.busy.forEach(([s, e]) => { t += isMine(r.id, s, e) ? block(s, e, 'mine', 'Tu cita') : block(s, e, 'busy', 'Ocupado'); });
      if (c.preview && c.preview.barber_id === r.id) t += block(c.preview.start, c.preview.end, 'mine preview', 'Tu horario');
      rows += `<div class="tl-who ${c.barberId === r.id ? 'is-sel' : ''}">${avatar(r)}<div class="who-txt"><div class="who-name">${esc(r.name.split(' ')[0])}</div></div></div>${lane(r.id, t)}`;
    }
    if (mine?.pending) {
      rows += `<div class="tl-who is-pending"><span class="avatar pending nodot"><span class="ph">${icon('shuffle', 15)}</span></span><div class="who-txt"><div class="who-name">Por asignar</div></div></div>${lane(-1, block(mine.start, mine.end, 'mine', 'Tu cita'))}`;
    }
    const now = o.now !== null && o.now >= rs && o.now <= re ? x(o.now) : null;
    sc.innerHTML = `<div class="tl" style="--ppm:${PPM};--lane-w:${(re - rs) * PPM}px">
      <div class="tl-corner">Barbero</div><div class="tl-head">${head}${now !== null && !mark ? `<span class="tl-now-pill" style="transform:translateX(calc(${now}px - 50%))">${label12(Math.floor(o.now))}</span>` : ''}</div>
      ${rows}${now !== null ? `<div class="tl-now" style="transform:translateX(${now}px)"></div>` : ''}${mark ? `<div class="tl-guide" style="transform:translateX(${mx}px)"></div>` : ''}</div>`;
    const target = mark?.start ?? (o.now ?? rs);
    const visible = sc.clientWidth - ($('.tl-corner', sc)?.offsetWidth || 0);
    sc.scrollLeft = Math.max(0, x(target) - visible * 0.25);
  }
  // ---------- Clics ----------
  root.addEventListener('click', async (e) => {
    const t = e.target;
    const g = t.closest('[data-go]');
    if (g) { if (g.dataset.go === 'book' && (g.hasAttribute('data-new') || !bk || bk.replace)) newBooking(); return go(g.dataset.go, { replace: cur === 'done' }); }
    const st = t.closest('[data-start]');
    if (st) { newBooking(+st.dataset.start); return go('book'); }
    if (t.closest('[data-back]')) return goBack();
    if (t.closest('[data-resched]')) {
      const r = root.querySelector('.cs')._cita;
      if (!r) return;
      const a = r.appt;
      // Mismo barbero y servicio: se elige otra fecha u hora y la cita anterior se cancela al agendar
      const b = a.barber_id ? B.barbers.find((x) => x.id === a.barber_id) : B.barbers.find((x) => x.any);
      newBooking();
      Object.assign(bk, { barber: b || null, svc: svcArr(a.service).join(',') || 'corte', step: b ? 2 : 0, resched: !!b, name: a.name || '', phone: a.phone || '', notes: a.notes || '', replace: a.code, replaceLabel: `${r.date_label} a las ${label12(a.start_min)}` });
      return go('book');
    }
    const hd = t.closest('[data-hday]');
    if (hd && !hd.disabled) return showHoursDay(hd.dataset.hday);
    if (t.closest('[data-install]')) return UI.app.install();
    if (t.closest('[data-tipx]')) { safe(() => localStorage.setItem(STORE_TIP, 'true')); t.closest('.itip').remove(); return; }
    const ci = t.closest('[data-cita]');
    if (ci) return go('cita', { p: { code: ci.dataset.cita } });
    if (t.closest('[data-dayr]')) {
      const r = result;
      return go('day', { p: { date: r.start.slice(0, 10), barberId: r.barber?.id ?? null, mine: { barber_id: r.barber?.id ?? 0, pending: !r.barber, start: isoMin(r.start), end: isoMin(r.end) } } });
    }
    if (t.closest('[data-dayc]')) {
      const a = root.querySelector('.cs')._cita?.appt;
      if (!a) return;
      const active = a.status === 'confirmada';
      return go('day', { p: { date: a.date, barberId: a.barber_id || null, mine: active ? { barber_id: a.barber_id, pending: !a.barber_id, start: a.start_min, end: a.end_min } : null } });
    }
    if (t.closest('[data-cancel]')) {
      const a = root.querySelector('.cs')._cita?.appt;
      if (!a || !(await UI.confirmDialog('Tu horario quedará libre para otra persona.', { title: '¿Cancelar tu cita?', ok: 'Sí, cancelar', danger: true }))) return;
      try {
        await api('/api/cita/' + a.code + '/cancelar', { body: {} });
        safe(() => localStorage.setItem(STORE_CITAS, JSON.stringify(myCitas().filter((c) => c.code !== a.code))));
        toast('Tu cita fue cancelada');
        go('home', { back: true, replace: true }); // la cita ya no aparece en el inicio
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (cur !== 'book') return;

    if (t.closest('[data-prev]')) { if (bk.resched) goBack(); else if (bk.step === (oneBarber ? 1 : 0)) go('home', { back: true }); else goStep(bk.step - 1); return; }
    if (t.closest('[data-next]')) { if (!okStep()) return; if (bk.step === 3 || bk.resched) submit(); else goStep(bk.step + 1); return; }
    const ed = t.closest('[data-edit]');
    if (ed) return goStep(+ed.dataset.edit);

    const ob = t.closest('[data-barber]');
    if (ob) {
      const b = B.barbers.find((x) => x.id === +ob.dataset.barber);
      if (bk.barber?.id !== b.id) { bk.slot = null; bk.date = null; }
      bk.barber = b;
      $$('[data-barber]').forEach((x) => x.setAttribute('aria-pressed', x === ob));
      syncBar();
      return;
    }
    const os = t.closest('[data-svc]');
    if (os) {
      // Varios a la vez: cada toque marca o desmarca
      const set = new Set(svcArr(bk.svc));
      if (set.has(os.dataset.svc)) set.delete(os.dataset.svc); else set.add(os.dataset.svc);
      const next = Object.keys(SVC).filter((k) => set.has(k)).join(',') || null;
      if (next !== bk.svc) bk.slot = null;
      bk.svc = next;
      os.setAttribute('aria-pressed', String(set.has(os.dataset.svc)));
      $('[data-svctotal]').textContent = svcTotal();
      syncBar();
      return;
    }
    const fb = t.closest('[data-first]');
    if (fb && bk.first) {
      bk.date = bk.first.date; bk.slot = bk.first.slot; bk.period = null; bk.viaFirst = true;
      fb.classList.add('on');
      $$('[data-date]').forEach((x) => x.classList.toggle('on', x.dataset.date === bk.date));
      syncBar();
      return loadSlots(); // queda elegido; avanza al tocar Siguiente
    }
    const od = t.closest('[data-date]');
    if (od && !od.disabled) {
      if (bk.date !== od.dataset.date) { bk.slot = null; bk.period = null; bk.viaFirst = false; $('[data-first]')?.classList.remove('on'); }
      bk.date = od.dataset.date;
      $$('[data-date]').forEach((x) => x.classList.toggle('on', x === od));
      syncBar();
      return loadSlots();
    }
    const pb = t.closest('[data-period]');
    if (pb && !pb.disabled) {
      bk.period = pb.dataset.period;
      $$('[data-period]').forEach((x) => x.classList.toggle('on', x === pb));
      return loadSlots();
    }
    const ot = t.closest('[data-time]');
    if (ot) {
      bk.slot = bk.slots[`${svcKey()}|${bk.date}`].find((s) => s.time === ot.dataset.time);
      $$('[data-time]').forEach((x) => x.classList.toggle('on', x === ot));
      // Elegida a mano: "Primer horario disponible" no se marca aunque sea la misma hora
      bk.viaFirst = false;
      $('[data-first]')?.classList.remove('on');
      syncBar();
      return;
    }
    if (t.closest('[data-dayview]') && bk.date) {
      const dur = bk.barber.any ? null : minsOf(bk.barber, bk.svc);
      return go('day', { p: { date: bk.date, barberId: bk.barber.any ? null : bk.barber.id, preview: bk.slot && dur ? { barber_id: bk.barber.id, start: bk.slot.min, end: bk.slot.min + dur } : null } });
    }
  });

  // ---------- Teclado del celular ----------
  // La pantalla se ajusta al espacio que deja el teclado y el campo queda a la vista
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => {
      document.documentElement.style.setProperty('--vvh', vv.height + 'px');
      document.documentElement.style.setProperty('--vvt', vv.offsetTop + 'px');
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    fit();
  }
  root.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el.matches('input, textarea')) return;
    setTimeout(() => { if (document.activeElement === el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 320);
  });

  // ---------- Arranque ----------
  const h = location.hash;
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(STORE_NAV)); } catch { saved = null; }
  safe(() => history.replaceState({ s: 'home' }, '', location.href.split('#')[0]));
  go('home', { push: false, instant: true });
  const at = { instant: true };
  if (h === '#agendar') {
    // Mismo paso y mismas elecciones que antes de recargar
    if (saved?.s === 'book' && saved.bk) {
      const sb = saved.bk;
      const b = sb.barber ? B.barbers.find((x) => x.id === sb.barber.id) : null;
      bk = { ...sb, barber: b, days: {}, slots: {}, first: null };
      if (!b && !oneBarber) bk.step = 0;
      if (bk.step === 3 && !bk.slot) bk.step = 2;
    }
    go('book', at);
  } else if (h === '#horarios') go('hours', at);
  else if (h === '#consultar') go('lookup', at);
  else if (h === '#agenda' && saved?.day) go('day', { ...at, p: saved.day });
  else if (h === '#listo' && saved?.result) {
    result = saved.result;
    go('done', { ...at, push: false });
    safe(() => history.pushState({ s: 'done' }, '', '#listo'));
  } else if (h.startsWith('#cita=') && h.length > 6) go('cita', { ...at, p: { code: decodeURIComponent(h.slice(6)) } });

  // Datos nuevos del servidor (la página abrió con los guardados): se actualiza sin recargar
  window.addEventListener('sb:boot', (e) => {
    Object.keys(B).forEach((k) => delete B[k]);
    Object.assign(B, e.detail);
    team = B.barbers.filter((x) => !x.any);
    oneBarber = B.barbers.length === 1;
    loadSvc();
    if (bk?.barber) bk.barber = B.barbers.find((x) => x.id === bk.barber.id) || bk.barber;
    if (cur === 'home' || cur === 'hours') go(cur, { push: false, instant: true });
    syncFab();
  });
})();
