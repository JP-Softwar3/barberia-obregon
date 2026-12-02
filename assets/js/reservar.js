/* Página del cliente: inicio → horarios → agendar en 4 pasos → cita solicitada.
   Pasos: 1 barbero · 2 servicio · 3 día y hora · 4 tus datos (con resumen). */
(() => {
  'use strict';
  const { icon, api, esc, toast, cap, label12, toMin, BASE, CSRF } = UI;
  const B = window.BOOK_BOOT;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = $('#capp');
  if (!root || !B.barbers.length) return;

  const STORE_ME = 'barberia.cliente';
  const STORE_CITAS = 'barberia.citas';
  const safe = (fn) => { try { fn(); } catch { /* navegador sin historial o sin almacenamiento */ } };
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const team = B.barbers.filter((b) => !b.any);
  const SVC = { corte: 'Corte', barba: 'Barba', ambos: 'Corte + barba' };
  const SVC_SUB = { corte: 'Tijera o máquina', barba: 'Perfilado con navaja', ambos: 'Corte y barba en una sola cita' };
  const STEPS = ['Barbero', 'Servicio', 'Día y hora', 'Tus datos'];
  const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const digits = (s) => String(s || '').replace(/\D/g, '');
  const phoneFmt = (p) => { p = digits(p); return p.length === 10 ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p; };
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const POLE = `<svg class="pole" viewBox="0 0 20 60" aria-hidden="true"><clipPath id="poleClip"><rect x="5" y="8" width="10" height="44"/></clipPath><rect x="5" y="8" width="10" height="44" fill="none" stroke="currentColor" stroke-width="1.6"/><g clip-path="url(#poleClip)" stroke="currentColor" stroke-width="2.4"><path d="M5 14l10-8M5 22l10-8M5 30l10-8M5 38l10-8M5 46l10-8M5 54l10-8M5 62l10-8"/></g><rect x="3" y="3" width="14" height="5" rx="1" fill="currentColor"/><rect x="3" y="52" width="14" height="5" rx="1" fill="currentColor"/><circle cx="10" cy="2" r="2" fill="currentColor"/></svg>`;
  const WA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.08-.13-.28-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88a9.82 9.82 0 0 1 6.99 2.9 9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89a11.82 11.82 0 0 0-3.48-8.41z"/></svg>';
  const CHK = `<span class="chk">${icon('check', 14)}</span>`;
  const ph = (b, cls = '') => `<span class="ph ${cls}">${b.any ? icon('shuffle', 22) : b.photo ? `<img src="${esc(b.photo)}" alt="">` : esc(b.initials)}</span>`;
  const waHref = (num, text) => `https://wa.me/${num}${text ? '?text=' + encodeURIComponent(text) : ''}`;

  const me = readJSON(STORE_ME, {});
  let bk = null; // reserva en curso
  let result = null;

  // ---------- Navegación entre pantallas ----------
  const ORDER = { home: 0, hours: 1, book: 1, done: 2 };
  let cur = null;
  function go(name, { push = true, back = false } = {}) {
    if (name === 'done' && !result) name = 'home';
    if (name === 'book' && !bk) newBooking();
    const dir = back || (cur && ORDER[name] < ORDER[cur]) ? -1 : 1;
    cur = name;
    document.body.dataset.s = name;
    root.innerHTML = '';
    const el = document.createElement('section');
    el.className = 'cs';
    el.style.setProperty('--dx', dir < 0 ? '-16px' : '16px');
    root.appendChild(el);
    ({ home: renderHome, hours: renderHours, book: renderBook, done: renderDone })[name](el);
    window.scrollTo(0, 0);
    syncFab();
    if (push) safe(() => history.pushState({ s: name }, '', name === 'home' ? location.pathname + location.search : '#' + { hours: 'horarios', book: 'agendar', done: 'listo' }[name]));
  }
  addEventListener('popstate', (e) => go(e.state?.s || 'home', { push: false, back: true }));

  function syncFab() {
    const fab = $('#waFab');
    if (!fab) return;
    fab.hidden = !B.whatsapp || !['home', 'hours'].includes(cur);
    if (B.whatsapp) { fab.href = waHref(B.whatsapp, `Hola, quiero información de ${B.shop}.`); fab.innerHTML = WA; }
  }

  // ---------- Horario de la barbería ----------
  const dayHours = (dow) => { const d = B.hours?.[dow] ?? B.hours?.[String(dow)]; return d && d.on ? d : null; };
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

  // ---------- Inicio ----------
  function renderHome(el) {
    const st = shopState();
    const tag = esc(B.tagline || 'Agenda tu cita en línea.').replace(/,\s*/, ',<br>');
    el.innerHTML = `
      <header class="ctop"><div class="brand"><span class="brand-pole">${POLE}</span><span>${esc(B.shop)}</span></div></header>
      <div class="hero">
        <div class="hero-t"><h1>${tag}</h1>${B.address ? `<p>${esc(B.address)}</p>` : ''}
          <span class="state ${st.open ? '' : 'off'}"><i></i>${esc(st.text)}</span></div>
        ${POLE}
      </div>
      <div id="upcoming"></div>
      <div class="cpad stack">
        <button class="btn btn-primary btn-xl btn-block" type="button" data-go="book">${icon('calendar-plus')} Agendar cita</button>
        <button class="btn btn-xl btn-block" type="button" data-go="hours">${icon('clock')} Ver horarios</button>
      </div>
      <section class="csec">
        <div class="csec-h"><h3>Nuestros barberos</h3><small>Toca uno para agendar con él</small></div>
        <div class="bwrap">${team.map((b) => `
          <button class="bcard" type="button" data-start="${b.id}">${ph(b)}
            <b>${esc(b.name)}</b><small>${esc(b.specialty || 'Barbero')}</small></button>`).join('')}</div>
      </section>
      <section class="csec foot">
        ${B.phone ? `<a class="clink" href="tel:${esc(digits(B.phone))}">${icon('phone', 15)} ${esc(phoneFmt(B.phone))}</a>` : ''}
        <button class="clink" type="button" data-admin>${icon('scissors', 15)} Soy barbero · Entrar al panel</button>
      </section>`;
    renderUpcoming(el);
  }

  function renderUpcoming(el) {
    const box = $('#upcoming', el);
    const c = readJSON(STORE_CITAS, []).filter((x) => new Date(x.end) > new Date()).sort((a, b) => a.start.localeCompare(b.start))[0];
    box.innerHTML = c ? `<a class="upcoming" href="${esc(c.url || BASE + '/cita/' + c.code)}">${icon('calendar', 18)}
      <span class="t"><b>Tu próxima cita</b><span>${esc(c.label)} · ${esc(c.barber)}</span></span>${icon('chevron-right', 16)}</a>` : '';
  }

  // ---------- Horarios ----------
  function renderHours(el) {
    const td = new Date().getDay();
    el.innerHTML = `
      ${topbar('Horarios', 'Días y horas de servicio', 'chevron-left')}
      <div class="cpad"><div class="hours">${[1, 2, 3, 4, 5, 6, 0].map((d) => {
        const h = dayHours(d);
        return `<div class="${d === td ? 'today' : ''}"><span>${DIAS[d]}${d === td ? ' · hoy' : ''}</span><span>${h ? `${label12(toMin(h.start))} – ${label12(toMin(h.end))}` : 'Cerrado'}</span></div>`;
      }).join('')}</div></div>
      <section class="csec">
        <div class="csec-h"><h3>Próximo horario libre</h3><small>Para un corte</small></div>
        ${team.map((b) => `<button class="brow" type="button" data-start="${b.id}">${ph(b, 'sm')}
          <span class="t"><b>${esc(b.name)}</b><small>${b.next ? esc(b.next.label) : 'Sin horarios por ahora'}</small></span>${icon('chevron-right', 16)}</button>`).join('')}
      </section>
      <div class="cbar"><button class="btn btn-primary btn-xl btn-block" type="button" data-go="book">Agendar cita</button></div>`;
  }

  const topbar = (title, sub, ic) => `<header class="ctop has-back">
    <button class="icon-btn" type="button" data-back aria-label="${ic === 'x' ? 'Salir' : 'Regresar'}">${icon(ic, 20)}</button>
    <div class="tt"><b>${esc(title)}</b><small data-sub>${esc(sub)}</small></div></header>`;

  // ---------- Agendar ----------
  function newBooking(barberId) {
    const b = barberId ? B.barbers.find((x) => x.id === barberId) : null;
    bk = { step: b ? 1 : 0, barber: b, svc: null, date: null, slot: null, days: {}, slots: {}, overview: {}, showDay: false, name: me.name || '', phone: me.phone || '', notes: '' };
  }
  const durOf = (svc) => {
    if (bk.barber && !bk.barber.any) return `${bk.barber.durations[svc]} min`;
    const v = team.map((b) => b.durations[svc]);
    const lo = Math.min(...v), hi = Math.max(...v);
    return lo === hi ? `${lo} min` : `${lo}–${hi} min`;
  };
  const okStep = (s = bk.step) => (s === 0 ? !!bk.barber : s === 1 ? !!bk.svc : s === 2 ? !!bk.slot : bk.name.trim().length >= 2 && digits(bk.phone).length === 10);

  function renderBook(el) {
    el.innerHTML = `${topbar('Agendar cita', '', 'x')}
      <div class="cpad" id="stepBody"></div>
      <div class="cbar stepbar">
        <button class="btn btn-xl" type="button" data-prev>Regresar</button>
        <div class="dots" aria-hidden="true"></div>
        <button class="btn btn-primary btn-xl" type="button" data-next>Siguiente</button>
      </div>`;
    renderStep(0);
  }

  function renderStep(dir) {
    const body = $('#stepBody');
    if (!body) return;
    body.innerHTML = [stepBarber, stepSvc, stepTime, stepData][bk.step]();
    if (dir) {
      body.style.setProperty('--dx', dir < 0 ? '-16px' : '16px');
      body.classList.remove('step-in');
      void body.offsetWidth;
      body.classList.add('step-in');
    }
    if (bk.step === 2) loadDays();
    if (bk.step === 3) bindData();
    syncBar();
  }
  function syncBar() {
    $('[data-sub]').textContent = `Paso ${bk.step + 1} de 4 · ${STEPS[bk.step]}`;
    $('.dots').innerHTML = STEPS.map((_, i) => `<i class="${i === bk.step ? 'on' : i < bk.step ? 'dn' : ''}"></i>`).join('');
    const next = $('[data-next]');
    next.disabled = !okStep();
    next.textContent = bk.step === 3 ? 'Agendar cita' : 'Siguiente';
  }
  function goStep(n) {
    const dir = n > bk.step ? 1 : -1;
    bk.step = n;
    renderStep(dir);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  const later = (fn) => setTimeout(fn, 220); // deja ver la selección antes de avanzar

  // 1. Barbero
  function stepBarber() {
    return `<h2>¿Con quién te quieres cortar?</h2><p class="lead">Elige a tu barbero o deja que te atienda el primero libre.</p>
      <div class="opts">${B.barbers.map((b) => `
        <button class="opt ${b.any ? 'any' : ''}" type="button" data-barber="${b.id}" aria-pressed="${bk.barber?.id === b.id}">${ph(b)}
          <span class="t"><b>${esc(b.name)}</b><small>${esc(b.specialty || 'Barbero')}</small>
            <small class="nx">${b.next ? `${icon('clock', 12)} ${esc(b.next.label)}` : 'Sin horarios por ahora'}</small></span>${CHK}</button>`).join('')}</div>`;
  }
  // 2. Servicio
  function stepSvc() {
    return `<h2>¿Qué te vas a hacer?</h2><p class="lead">Cada servicio aparta el tiempo exacto en la agenda${bk.barber?.any ? '' : ' de ' + esc(bk.barber.name.split(' ')[0])}.</p>
      <div class="opts">${Object.keys(SVC).map((s) => `
        <button class="opt svc" type="button" data-svc="${s}" aria-pressed="${bk.svc === s}">
          <span class="ph">${icon(s === 'barba' ? 'user' : 'scissors', 20)}</span>
          <span class="t"><b>${SVC[s]}</b><small>${SVC_SUB[s]}</small></span>
          <span class="mins">${durOf(s)}</span>${CHK}</button>`).join('')}</div>`;
  }
  // 3. Día y hora
  function stepTime() {
    return `<h2>Elige día y hora</h2><p class="lead">Reserva con al menos ${B.lead || 30} min de anticipación.</p>
      <button class="first" type="button" data-first>${icon('clock', 18)}<span class="t"><b>Primer horario disponible</b><small data-first-l>Buscando…</small></span>${icon('chevron-right', 16)}</button>
      <div class="cdays" data-days>${'<span class="cday skel"></span>'.repeat(7)}</div>
      <div data-slots></div>`;
  }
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
    // Primer horario libre en general
    const fl = $('[data-first-l]');
    if (!firstDay) { fl.textContent = 'No hay horarios en los próximos días'; $('[data-first]').disabled = true; }
    else {
      const s = await slotsFor(firstDay.date);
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
    const date = bk.date;
    box.innerHTML = `<div class="slots" style="margin-top:18px">${'<div class="skel"></div>'.repeat(8)}</div>`;
    let slots;
    try { slots = (await slotsFor(date)).filter((s) => s.free); } catch (err) { box.innerHTML = `<p class="empty">${esc(err.message)}</p>`; return; }
    if (bk.step !== 2 || bk.date !== date) return;
    const groups = [['Mañana', 0, 720], ['Tarde', 720, 1080], ['Noche', 1080, 1440]];
    const d = bk.days[svcKey()].find((x) => x.date === date);
    box.innerHTML = slots.length ? `
      <p class="day-title">${esc(cap(d.long))}</p>
      ${groups.map(([n, a, z]) => {
        const g = slots.filter((s) => s.min >= a && s.min < z);
        return g.length ? `<div class="slot-group"><h3>${n}</h3><div class="slots">${g.map((s) =>
          `<button class="slot ${bk.slot?.time === s.time && bk.date === date ? 'on' : ''}" type="button" data-time="${s.time}">${esc(s.label.replace(/ (am|pm)$/, ''))}<small>${s.label.slice(-2)}</small></button>`).join('')}</div></div>` : '';
      }).join('')}
      <p style="margin:16px 0 0"><button class="mini-link" type="button" data-dayview>${bk.showDay ? 'Ocultar agenda del día' : 'Ver agenda del día'}</button></p>
      <div data-dv ${bk.showDay ? '' : 'hidden'}></div>`
      : `<p class="empty">No quedan horarios este día. Prueba otro día.</p>`;
    if (bk.showDay) renderDayView();
  }

  async function renderDayView() {
    const date = bk.date;
    const box = $('[data-dv]');
    if (!box) return;
    if (!bk.overview[date]) {
      box.innerHTML = '<div class="dayview"><div class="skel" style="height:80px"></div></div>';
      try { bk.overview[date] = await api('/api/day?date=' + date); } catch (err) { box.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
    }
    if (bk.date !== date || !$('[data-dv]')) return;
    const o = bk.overview[date];
    const [rs, re] = o.range;
    const pct = (m) => ((Math.min(Math.max(m, rs), re) - rs) / (re - rs)) * 100;
    let hours = '';
    for (let h = Math.ceil(rs / 60); h * 60 <= re; h += 2) hours += `<span style="left:${pct(h * 60)}%">${h % 12 || 12}${h < 12 ? 'am' : 'pm'}</span>`;
    $('[data-dv]').innerHTML = `<div class="dayview"><div class="dv-hours">${hours}</div>${o.rows.map((r) => {
      let t = '';
      if (!r.window) t += '<i class="off" style="left:0;width:100%"></i>';
      else {
        if (r.window[0] > rs) t += `<i class="off" style="left:0;width:${pct(r.window[0])}%"></i>`;
        if (r.window[1] < re) t += `<i class="off" style="left:${pct(r.window[1])}%;right:0"></i>`;
        if (r.break) t += `<i class="off" style="left:${pct(r.break[0])}%;width:${pct(r.break[1]) - pct(r.break[0])}%"></i>`;
      }
      r.busy.forEach(([s, e]) => { t += `<i class="busy" style="left:${pct(s)}%;width:${Math.max(pct(e) - pct(s), 1)}%"></i>`; });
      if (o.now !== null && o.now >= rs && o.now <= re) t += `<i class="now" style="left:${pct(o.now)}%"></i>`;
      return `<div class="dv-row ${bk.barber.id === r.id ? 'on' : ''}"><span class="nm">${UI.avatar(r, 'xs')}<span>${esc(r.name.split(' ')[0])}</span></span><span class="dv-track">${t}</span></div>`;
    }).join('')}
      <div class="dv-legend"><span><i style="background:var(--text)"></i>Ocupado</span><span><i style="background:var(--bg);border:1px solid var(--border)"></i>Libre</span></div></div>`;
  }

  // 4. Tus datos
  function stepData() {
    const d = bk.days[svcKey()]?.find((x) => x.date === bk.date);
    const dur = bk.barber.any ? null : bk.barber.durations[bk.svc];
    const end = dur ? ' – ' + label12(bk.slot.min + dur) : '';
    const p = digits(bk.phone).length;
    return `<h2>Tus datos</h2><p class="lead">Te escribimos por WhatsApp para confirmar tu cita.</p>
      <dl class="sum">
        <div><dt>Barbero</dt><dd>${esc(bk.barber.any ? 'El primero libre' : bk.barber.name)}</dd><button class="mini-link" type="button" data-edit="0">Cambiar</button></div>
        <div><dt>Servicio</dt><dd>${SVC[bk.svc]} · ${durOf(bk.svc)}</dd><button class="mini-link" type="button" data-edit="1">Cambiar</button></div>
        <div><dt>Cuándo</dt><dd>${esc(d ? dayWord(d) : bk.date)} · ${esc(bk.slot.label)}${esc(end)}</dd><button class="mini-link" type="button" data-edit="2">Cambiar</button></div>
      </dl>
      <form class="form" id="bookForm" novalidate style="margin-top:18px">
        <label class="field"><span>Nombre</span><input name="name" autocomplete="name" maxlength="80" value="${esc(bk.name)}" placeholder="Ej. Juan Pérez"></label>
        <label class="field"><span>Teléfono (WhatsApp)</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="14" value="${esc(bk.phone)}" placeholder="10 dígitos">
          <small class="hint ${p === 10 ? 'ok' : ''}" data-ph>${phoneHint(p)}</small></label>
        <label class="field"><span>Notas para el barbero <small>(opcional)</small></span><textarea name="notes" maxlength="200" rows="3" placeholder="Ej. degradado bajo, dejar largo arriba">${esc(bk.notes)}</textarea>
          <small class="hint" data-nt>${bk.notes.length}/200</small></label>
        <div class="hp" aria-hidden="true"><label>Empresa <input name="empresa" tabindex="-1" autocomplete="off"></label></div>
      </form>`;
  }
  const phoneHint = (p) => (p === 10 ? 'Listo' : p ? `Faltan ${10 - p} dígitos` : '10 dígitos, sin lada internacional');
  function bindData() {
    const f = $('#bookForm');
    f.addEventListener('input', () => {
      bk.name = f.name.value;
      bk.phone = f.phone.value;
      bk.notes = f.notes.value;
      const p = digits(bk.phone).length;
      const h = $('[data-ph]');
      h.textContent = p > 10 ? 'Sobran dígitos: escribe solo 10' : phoneHint(p);
      h.className = 'hint' + (p === 10 ? ' ok' : p > 10 ? ' err' : '');
      $('[data-nt]').textContent = `${bk.notes.length}/200`;
      syncBar();
    });
    f.addEventListener('submit', (e) => { e.preventDefault(); if (okStep()) submit(); });
    if (!bk.name) setTimeout(() => f.name.focus({ preventScroll: true }), 350);
  }

  async function submit() {
    const btn = $('[data-next]');
    btn.disabled = true;
    btn.textContent = 'Agendando…';
    const f = $('#bookForm');
    try {
      const r = await api('/api/book', { body: { barber_id: bk.barber.id, service: bk.svc, date: bk.date, time: bk.slot.time, name: bk.name.trim(), phone: digits(bk.phone), notes: bk.notes.trim(), empresa: f.empresa.value } });
      safe(() => localStorage.setItem(STORE_ME, JSON.stringify({ name: bk.name.trim(), phone: digits(bk.phone) })));
      me.name = bk.name.trim(); me.phone = digits(bk.phone);
      const citas = readJSON(STORE_CITAS, []).filter((c) => new Date(c.end) > new Date()).slice(-4);
      citas.push({ code: r.code, url: r.manage_url, end: r.end, start: r.start, label: `${cap(r.date_label)} · ${r.time_label.split(' – ')[0]}`, barber: r.barber?.name || 'Por asignar' });
      safe(() => localStorage.setItem(STORE_CITAS, JSON.stringify(citas)));
      result = { ...r, notes: bk.notes.trim() };
      bk = null;
      go('done', { push: false });
      safe(() => history.replaceState({ s: 'done' }, '', '#listo'));
    } catch (err) {
      toast(err.message, 'error', 5500);
      syncBar();
      if (/ocup/i.test(err.message)) {
        bk.days = {}; bk.slots = {}; bk.overview = {}; bk.slot = null;
        goStep(2);
      }
    }
  }

  // ---------- Cita solicitada ----------
  function renderDone(el) {
    const r = result;
    const num = r.barber?.whatsapp || B.whatsapp;
    const start = r.time_label.split(' – ')[0];
    const text = `Hola, soy ${me.name || ''}. Agendé ${r.service_label.toLowerCase()}${r.barber ? ' con ' + r.barber.name : ''} el ${r.date_label} a las ${start}. Mi código es ${r.code}.`;
    el.innerHTML = `
      <div class="done">
        <svg class="check-anim" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="42"/><path d="M27 43l10 10 20-21"/></svg>
        <h2>Cita solicitada</h2>
        <p>${r.pending ? 'Tu horario quedó apartado. La barbería te asigna barbero y' : 'Tu cita queda pendiente hasta que la barbería la confirme. Te'} escribiremos al ${esc(phoneFmt(r.phone))}.</p>
      </div>
      <div class="cpad stack" style="padding-top:4px">
        <dl class="sum">
          <div><dt>Barbero</dt><dd>${esc(r.barber?.name || 'Por asignar')}</dd></div>
          <div><dt>Servicio</dt><dd>${esc(r.service_label)} · ${r.duration} min</dd></div>
          <div><dt>Día</dt><dd>${esc(cap(r.date_label))}</dd></div>
          <div><dt>Hora</dt><dd class="tnum">${esc(r.time_label)}</dd></div>
          ${B.address ? `<div><dt>Dónde</dt><dd>${esc(B.address)}</dd></div>` : ''}
          <div><dt>Código</dt><dd class="code">${esc(r.code)}</dd></div>
        </dl>
        ${num ? `<a class="btn btn-wa btn-xl btn-block" href="${esc(waHref(num, text))}" target="_blank" rel="noopener">${WA} Avisar por WhatsApp</a>` : ''}
        <div class="row2">
          <button class="btn btn-xl" type="button" data-ics>${icon('calendar-plus')} Calendario</button>
          <a class="btn btn-xl" href="${esc(r.manage_url)}">Ver mi cita</a>
        </div>
        <button class="btn btn-primary btn-xl btn-block" type="button" data-go="home">Volver al inicio</button>
        <button class="clink center" type="button" data-go="book" data-new>Agendar otra cita</button>
      </div>`;
  }

  function downloadIcs(r) {
    const t = (s) => s.replace(/[-:]/g, '');
    const x = (s) => String(s).replace(/([,;\\])/g, '\\$1');
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Barberia//Agenda//ES', 'BEGIN:VEVENT',
      `UID:${r.code}@barberia`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART:${t(r.start)}`, `DTEND:${t(r.end)}`, `SUMMARY:${x(B.shop + ' · ' + r.service_label + (r.barber ? ' con ' + r.barber.name : ''))}`,
      B.address ? `LOCATION:${x(B.address)}` : '', `DESCRIPTION:${x('Código ' + r.code)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${x('Cita en ' + B.shop)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
    ].filter(Boolean);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'mi-cita.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function enterPanel() {
    if (!B.adminPost) { location.href = B.admin; return; }
    const f = document.createElement('form');
    f.method = 'post';
    f.action = B.admin;
    f.innerHTML = `<input type="hidden" name="_csrf" value="${esc(CSRF)}">`;
    document.body.appendChild(f);
    f.submit();
  }

  // ---------- Clics ----------
  root.addEventListener('click', (e) => {
    const t = e.target;
    const g = t.closest('[data-go]');
    if (g) { if (g.dataset.go === 'book' && (g.hasAttribute('data-new') || !bk)) newBooking(); return go(g.dataset.go); }
    const st = t.closest('[data-start]');
    if (st) { newBooking(+st.dataset.start); return go('book'); }
    if (t.closest('[data-back]')) { if (history.state?.s && history.length > 1 && cur !== 'done') history.back(); else go('home', { back: true }); return; }
    if (t.closest('[data-admin]')) return enterPanel();
    if (t.closest('[data-ics]')) return downloadIcs(result);
    if (cur !== 'book') return;

    if (t.closest('[data-prev]')) { if (bk.step === 0) go('home', { back: true }); else goStep(bk.step - 1); return; }
    if (t.closest('[data-next]')) { if (!okStep()) return; if (bk.step === 3) submit(); else goStep(bk.step + 1); return; }
    const ed = t.closest('[data-edit]');
    if (ed) return goStep(+ed.dataset.edit);

    const ob = t.closest('[data-barber]');
    if (ob) {
      const b = B.barbers.find((x) => x.id === +ob.dataset.barber);
      if (bk.barber?.id !== b.id) { bk.slot = null; bk.date = null; }
      bk.barber = b;
      $$('[data-barber]').forEach((x) => x.setAttribute('aria-pressed', x === ob));
      syncBar();
      return later(() => cur === 'book' && bk?.step === 0 && goStep(1));
    }
    const os = t.closest('[data-svc]');
    if (os) {
      if (bk.svc !== os.dataset.svc) bk.slot = null;
      bk.svc = os.dataset.svc;
      $$('[data-svc]').forEach((x) => x.setAttribute('aria-pressed', x === os));
      syncBar();
      return later(() => cur === 'book' && bk?.step === 1 && goStep(2));
    }
    const fb = t.closest('[data-first]');
    if (fb && bk.first) { bk.date = bk.first.date; bk.slot = bk.first.slot; syncBar(); return later(() => goStep(3)); }
    const od = t.closest('[data-date]');
    if (od && !od.disabled) {
      if (bk.date !== od.dataset.date) bk.slot = null;
      bk.date = od.dataset.date;
      $$('[data-date]').forEach((x) => x.classList.toggle('on', x === od));
      syncBar();
      return loadSlots();
    }
    const ot = t.closest('[data-time]');
    if (ot) {
      bk.slot = bk.slots[`${svcKey()}|${bk.date}`].find((s) => s.time === ot.dataset.time);
      $$('[data-time]').forEach((x) => x.classList.toggle('on', x === ot));
      syncBar();
      return later(() => cur === 'book' && bk?.step === 2 && goStep(3));
    }
    const dv = t.closest('[data-dayview]');
    if (dv) {
      bk.showDay = !bk.showDay;
      dv.textContent = bk.showDay ? 'Ocultar agenda del día' : 'Ver agenda del día';
      $('[data-dv]').hidden = !bk.showDay;
      if (bk.showDay) renderDayView();
    }
  });

  // ---------- Arranque ----------
  const h = location.hash;
  safe(() => history.replaceState({ s: 'home' }, '', location.pathname + location.search));
  go('home', { push: false });
  if (h === '#agendar') go('book');
  else if (h === '#horarios') go('hours');
})();
