/* Panel de la barbería por apartados: Inicio (por asignar, por confirmar,
   quién sigue), Agenda (lista o línea de tiempo), Ajustes, Barberos y el
   apartado de cada cita. Navegación inferior fija con animaciones. */
(() => {
  'use strict';
  const { icon, api, esc, hm, label12, hourLabel, addDays, longDate, toast, confirmDialog, avatar, waLink, slidePill, enhanceSelects, enhanceCombo } = UI;
  const BOOT = window.AGENDA_BOOT;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const STEP = 15;
  const ZOOM = [1.6, 2.2, 3, 4, 5.5];
  const DURS = [15, 20, 25, 30, 35, 40];
  const DAY_ORDER = ['1', '2', '3', '4', '5', '6', '0'];
  const DAY_NAMES = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
  const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const SECTIONS = ['home', 'barbers', 'agenda', 'share', 'settings', 'appt'];
  const SVC = { corte: 'Corte', barba: 'Barba', ambos: 'Corte + barba' };
  const EASE = 'cubic-bezier(.4, 0, .2, 1)';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hrs = (m) => { const h = Math.round((m / 60) * 10) / 10; return (Number.isInteger(h) ? h : h.toFixed(1)) + 'h'; };
  const s12 = (m) => `${Math.floor(m / 60) % 12 || 12}:${UI.pad(m % 60)}`;
  const ampm = (m) => (Math.floor(m / 60) % 24 < 12 ? 'am' : 'pm');
  const snap = (m) => Math.floor(m / STEP) * STEP;
  const isPhone = () => matchMedia('(max-width: 899px)').matches;
  const first = (n) => String(n || '').split(' ')[0];

  const savedZoom = parseInt(localStorage.getItem('agenda.zoom') ?? '', 10);
  const savedWho = localStorage.getItem('agenda.filter');
  const state = {
    section: 'home',
    apptBack: 'home',
    date: BOOT.today,
    data: null,
    fetchedAt: 0,
    zoom: Number.isFinite(savedZoom) ? Math.min(Math.max(savedZoom, 0), ZOOM.length - 1) : 3,
    view: localStorage.getItem('agenda.view') === 'line' ? 'line' : 'list',
    filter: savedWho && savedWho !== 'all' ? +savedWho : 'all',
    settings: BOOT.settings,
    lastId: null,
    drag: null,
    dragEndAt: 0,
    scrolledFor: null,
    renderIds: null,
    renderDate: null,
    prevIds: null,
    lastTickMin: -1,
    alerted: new Set(JSON.parse(sessionStorage.getItem('agenda.alerted') || '[]')),
  };
  const ppm = () => ZOOM[state.zoom];
  const barberById = (id) => state.data?.barbers.find((b) => b.id === id) || state.data?.rows.find((b) => b.id === id);
  const rowById = (id) => state.data?.rows.find((r) => r.id === id);
  const findAppt = (id) => state.data?.appointments.find((a) => a.id === id) || inboxAppt(id);
  const inboxAppt = (id) => { const ib = state.data?.inbox; return ib && [...ib.unassigned, ...ib.unconfirmed, ...ib.next].find((a) => a.id === id); };
  const PENDING = { id: 0, name: 'Por asignar', initials: '', photo: null, color: '#a1a1aa' };

  $('#prevWeek').innerHTML = icon('chevron-left');
  $('#nextWeek').innerHTML = icon('chevron-right');
  $('#pickIcon').innerHTML = icon('calendar', 16);

  // ---------- Datos ----------
  let loadSeq = 0;
  async function load({ silent = false } = {}) {
    const seq = ++loadSeq;
    try {
      const d = await api('/api/admin/day?date=' + state.date);
      if (seq !== loadSeq || state.drag) return;
      apply(d);
    } catch (e) {
      if (!silent) toast(e.message, 'error', 5000);
    }
  }
  function apply(d) {
    notifyNew(d);
    state.data = d;
    state.fetchedAt = performance.now();
    render();
    if (state.scrolledFor !== d.date && state.section === 'agenda') {
      state.scrolledFor = d.date;
      requestAnimationFrame(() => scrollToNow(false));
    }
  }
  function notifyNew(d) {
    if (state.lastId !== null) {
      d.recent.filter((r) => r.id > state.lastId).reverse()
        .forEach((r) => toast(`Nueva reserva: ${r.name} con ${r.barber} · ${r.when}`, 'accent', 8000));
    }
    state.lastId = Math.max(state.lastId ?? 0, d.last_id);
  }
  function nowInfo() {
    const d = state.data;
    if (!d) return null;
    let min = d.now.min + (performance.now() - state.fetchedAt) / 60000;
    let date = d.now.date;
    if (min >= 1440) { min -= 1440; date = addDays(date, 1); }
    return { date, min };
  }
  const elapsedMin = () => (performance.now() - state.fetchedAt) / 60000;
  const minsLeft = (a) => Math.floor(a.mins_left - elapsedMin());
  const todayStr = () => state.data?.now.date || BOOT.today;
  function mondayOf(s) { const d = UI.parseDate(s); return addDays(s, -((d.getDay() + 6) % 7)); }

  function render() {
    if (!state.data) return;
    state.prevIds = state.renderDate === state.data.date ? state.renderIds : null;
    state.renderIds = new Set(state.data.appointments.map((a) => a.id));
    state.renderDate = state.data.date;
    renderHome();
    renderAgendaHead();
    renderWho();
    renderViews();
    renderBoard();
    tick(true);
  }

  // ---------- WhatsApp para confirmar ----------
  function confirmText(a) {
    const shop = state.settings.shop_name;
    const who = a.barber_id && (a.barber_name || barberById(a.barber_id)?.name);
    const when = a.date_long ? `el ${a.date_long} a las ${a.time_label}` : `a las ${label12(a.start_min)}`;
    return `Hola ${first(a.name)}, te escribimos de ${shop}. Tu cita${who ? ' con ' + who : ''} es ${when}. ¿Nos confirmas tu asistencia? Responde SÍ para confirmar. ¡Gracias!`;
  }
  const confirmLink = (a) => (a.phone ? `${waLink(a.phone, state.settings.whatsapp_cc)}?text=${encodeURIComponent(confirmText(a))}` : '');

  async function markSent(a) {
    a.confirm_sent = true;
    try { await api(`/api/admin/appointments/${a.id}/confirm`, { body: { what: 'sent' } }); } catch { /* se reintenta al confirmar */ }
    load({ silent: true });
  }
  async function confirmAppt(a) {
    try {
      await api(`/api/admin/appointments/${a.id}/confirm`, { body: { what: 'confirm' } });
      toast(`Cita de ${first(a.name)} confirmada`);
      load({ silent: true });
      return true;
    } catch (err) { toast(err.message, 'error'); return false; }
  }

  // =====================================================================
  //  Inicio
  // =====================================================================
  function renderHome() {
    const d = state.data;
    const ib = d.inbox;
    const n = nowInfo();
    $('#homeDate').textContent = UI.cap(longDate(n.date));
    const alertMin = +state.settings.confirm_alert || 0;

    // 1. Por asignar: con atajos a los barberos libres a esa hora
    const ua = $('#boxUnassigned');
    ua.hidden = !ib.unassigned.length;
    ua.innerHTML = `<h3>Por asignar <span class="count">${ib.unassigned.length}</span></h3>
      <div class="sub">Eligieron "cualquier barbero". Toca quién lo atiende.</div>
      <ul class="ibx">${ib.unassigned.map((a) => `<li class="ibx-item">
        <div class="ibx-top" data-open="${a.id}">
          <span class="tm"><b>${s12(a.start_min)}</b><small>${esc(a.day_label)}</small></span>
          <span class="t"><b>${esc(a.name)}</b><small>${icon('clock', 13)}${a.duration} min · ${ampm(a.start_min)}</small></span>${icon('chevron-right', 16)}
        </div>
        ${a.free.length ? `<div class="ibx-label">Libres a esa hora</div><div class="pick-row">${a.free.map((b, i) => `
          <button class="pick-barber ${i === 0 ? 'best' : ''}" type="button" data-assign="${a.id}" data-barber="${b.id}">${avatar(b, 'xs')}${esc(first(b.name))}<small>${b.count} ${b.count === 1 ? 'cliente' : 'clientes'}</small></button>`).join('')}</div>`
          : '<div class="ibx-label">Nadie está libre a esa hora · tócala para cambiar la hora</div>'}
      </li>`).join('')}</ul>`;

    // 2. Por confirmar: WhatsApp con el mensaje y luego "Confirmar"
    const uc = $('#boxUnconfirmed');
    uc.hidden = !ib.unconfirmed.length;
    const canNotify = 'Notification' in window && Notification.permission === 'default';
    uc.innerHTML = `<h3>Por confirmar <span class="count">${ib.unconfirmed.length}</span></h3>
      <div class="sub">Reservas en línea. ${alertMin ? `Te aviso ${alertMin} min antes.` : 'Avisos desactivados en Ajustes.'}
        ${canNotify && alertMin ? '<button class="mini-link" type="button" data-notify>Activar avisos</button>' : ''}</div>
      <ul class="ibx">${ib.unconfirmed.map((a) => {
        const left = minsLeft(a);
        const urgent = alertMin && left <= alertMin && left > -15;
        const leftTxt = left < 60 ? `Faltan ${Math.max(left, 0)} min` : left < 1440 ? `En ${Math.floor(left / 60)} h` : a.day_label;
        return `<li class="ibx-item ${urgent ? 'urgent' : ''}">
          <div class="ibx-top" data-open="${a.id}">
            <span class="tm"><b>${s12(a.start_min)}</b><small>${esc(a.day_label)}</small></span>
            <span class="t"><b>${esc(a.name)}</b><small>${a.service ? SVC[a.service] + ' · ' : ''}${a.barber_id ? esc(a.barber_name || '') : 'Por asignar'}
              <span class="tag ${urgent ? 'warn' : ''}">${leftTxt}</span>${a.confirm_sent ? '<span class="tag ok">Mensaje enviado</span>' : ''}</small></span>
          </div>
          <div class="ibx-actions">
            ${a.phone ? `<a class="btn ${a.confirm_sent ? '' : 'btn-primary'}" href="${esc(confirmLink(a))}" target="_blank" rel="noopener" data-sent="${a.id}">${icon('message')} ${a.confirm_sent ? 'Reenviar' : 'Enviar WhatsApp'}</a>` : ''}
            <button class="btn ${a.confirm_sent || !a.phone ? 'btn-primary' : ''}" type="button" data-confirm="${a.id}">${icon('check')} Confirmar</button>
          </div></li>`;
      }).join('')}</ul>`;

    // 3. Quién sigue (hoy, después de la próxima)
    const after = ib.next.slice(1);
    $('#boxNext').hidden = !after.length;
    $('#boxNext').innerHTML = `<h3>Quién sigue<span class="grow"></span></h3><div class="sub">Hoy, después de la próxima</div>
      ${after.length ? `<ul class="nextlist">${after.map((a) => {
        const b = a.barber_id ? barberById(a.barber_id) || { name: a.barber_name, initials: '', color: '#a1a1aa' } : PENDING;
        const live = minsLeft(a) <= 0;
        return `<li><button class="nx-row ${live ? 'live' : ''}" type="button" data-open="${a.id}">
          <span class="tm"><b>${s12(a.start_min)}</b><span>${ampm(a.start_min)}</span></span>
          <span class="t"><b>${esc(a.name)}</b><small>${a.barber_id ? avatar(b, 'xs') : icon('shuffle', 13)}${esc(b.name)}${a.service ? ' · ' + SVC[a.service] : ''}</small></span>
          ${icon('chevron-right', 16)}</button></li>`;
      }).join('')}</ul>` : ''}`;

    // Próxima cita (grande) y números del día
    const nx = ib.next[0];
    const inTxt = (m) => (m <= 0 ? 'en curso' : m >= 60 ? `en ${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `en ${m} min`);
    $('#nextCard').innerHTML = nx
      ? `<button class="next-card" type="button" data-open="${nx.id}"><small>Próxima cita · ${inTxt(minsLeft(nx))}</small>
          <span class="big-t">${label12(nx.start_min)}</span><b>${esc(nx.name)}${nx.service ? ' · ' + SVC[nx.service] : ''}</b>
          <small>${nx.barber_id ? 'con ' + esc(nx.barber_name || '') : 'Por asignar'}</small></button>`
      : `<div class="next-card"><small>Próxima cita</small><span class="big-t sm">Sin más citas hoy</span>
          <button class="mini-link light" type="button" data-goshare>Comparte tu enlace para recibir reservas</button></div>`;

    const isToday = d.date === n.date;
    const citas = d.appointments.filter((a) => a.kind === 'cita');
    const booked = citas.reduce((s, a) => s + a.duration, 0);
    const dayWord = isToday ? 'hoy' : 'ese día';
    $('#stats').innerHTML = `
      <div class="stat"><b>${citas.length}</b><small>Citas ${dayWord}</small></div>
      <div class="stat"><b>${ib.unconfirmed.length}</b><small>Por confirmar</small></div>
      <div class="stat"><b>${citas.filter((a) => a.confirmed || a.status === 'completada').length}</b><small>Confirmadas ${dayWord}</small></div>
      <div class="stat"><b>${hrs(booked)}</b><small>Ocupadas ${dayWord}</small></div>`;

    const rows = d.rows.filter((r) => r.window && !r.hidden && r.id !== 0).map((r) => {
      let a = r.window[1] - r.window[0];
      if (r.break) a -= Math.max(0, Math.min(r.break[1], r.window[1]) - Math.max(r.break[0], r.window[0]));
      const mine = citas.filter((x) => x.barber_id === r.id);
      const used = mine.reduce((s, x) => s + x.duration, 0);
      return { r, count: mine.length, pct: a ? Math.min(100, Math.round((used / a) * 100)) : 0 };
    });
    $('#perBarber').innerHTML = `<h3>${isToday ? 'Hoy' : UI.cap(longDate(d.date))} por barbero</h3><div class="sub">Qué tan lleno va cada uno</div>
      ${rows.length ? `<ul class="room">${rows.map(({ r, count, pct }) => `<li data-who="${r.id}">${avatar(r)}<div class="t">
        <div class="tr"><b>${esc(r.name)}</b><small>${count} ${count === 1 ? 'cita' : 'citas'} · ${pct}%</small></div>
        <span class="bar"><b style="width:${pct}%"></b></span></div></li>`).join('')}</ul>` : '<p class="nx-empty">Nadie trabaja este día.</p>'}`;

    const badge = $('#navBadge');
    const pend = ib.unconfirmed.length + ib.unassigned.length;
    badge.hidden = !pend;
    badge.textContent = pend > 99 ? '99+' : pend;
  }

  $('[data-section="home"]').addEventListener('click', async (e) => {
    const asg = e.target.closest('[data-assign]');
    if (asg) {
      asg.disabled = true;
      const a = inboxAppt(+asg.dataset.assign);
      const b = barberById(+asg.dataset.barber);
      try {
        await api('/api/admin/appointments', { body: { ...payloadOf(a, a.date), barber_id: b.id, duration: durFor(b.id, a.service || 'corte') || a.duration } });
        toast(`${first(a.name)} → ${b.name}`, 'ok', 6000, {
          label: 'Deshacer',
          run: async () => { await api('/api/admin/appointments', { body: payloadOf(a, a.date) }).catch((err) => toast(err.message, 'error')); load({ silent: true }); },
        });
      } catch (err) { toast(err.message, 'error', 5000); }
      load({ silent: true });
      return;
    }
    const sent = e.target.closest('[data-sent]');
    if (sent) { markSent(inboxAppt(+sent.dataset.sent)); return; }
    const conf = e.target.closest('[data-confirm]');
    if (conf) { conf.disabled = true; confirmAppt(inboxAppt(+conf.dataset.confirm)); return; }
    if (e.target.closest('[data-notify]')) { await Notification.requestPermission(); renderHome(); return; }
    if (e.target.closest('[data-goshare]')) return showSection('share');
    const who = e.target.closest('[data-who]');
    if (who) {
      state.filter = +who.dataset.who;
      localStorage.setItem('agenda.filter', String(state.filter));
      renderWho();
      return showSection('agenda');
    }
    const op = e.target.closest('[data-open]');
    if (op) openAppt(inboxAppt(+op.dataset.open));
  });

  /** Aviso cuando falta poco para una cita sin confirmar (lo eliges en Ajustes). */
  function checkAlerts() {
    const alertMin = +state.settings.confirm_alert || 0;
    if (!alertMin || !state.data) return;
    for (const a of state.data.inbox.unconfirmed) {
      const left = minsLeft(a);
      if (left > alertMin || left < -5 || state.alerted.has(a.id)) continue;
      state.alerted.add(a.id);
      sessionStorage.setItem('agenda.alerted', JSON.stringify([...state.alerted]));
      const msg = `${first(a.name)} no ha confirmado · ${label12(a.start_min)} (faltan ${Math.max(left, 0)} min)`;
      toast(msg, 'accent', 12000, a.phone ? { label: 'WhatsApp', run: () => { window.open(confirmLink(a), '_blank'); markSent(a); } } : null);
      navigator.vibrate?.([120, 80, 120]);
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
        try { new Notification('Cita por confirmar', { body: msg, icon: UI.BASE + '/assets/img/logo.svg' }); } catch { /* algunos navegadores no lo permiten */ }
      }
    }
  }

  // =====================================================================
  //  Agenda
  // =====================================================================
  function renderAgendaHead() {
    const today = todayStr();
    const rel = state.date === today ? 'Hoy' : state.date === addDays(today, 1) ? 'Mañana' : state.date === addDays(today, -1) ? 'Ayer' : '';
    const cd = UI.parseDate(state.date);
    $('#dayTitle').innerHTML = `${rel || DOW[cd.getDay()]}<small>${cd.getDate()} ${MES[cd.getMonth()]}</small>`;
    $('#datePicker').value = state.date;
    const mon = mondayOf(state.date);
    const occ = {};
    (state.data?.week || []).forEach((w) => { occ[w.date] = w; });
    let html = '';
    for (let i = 0; i < 7; i++) {
      const ds = addDays(mon, i);
      const d = UI.parseDate(ds);
      const w = occ[ds];
      html += `<button class="pb-item dpill ${ds === state.date ? 'on' : ''} ${w?.off ? 'off' : ''} ${ds === today ? 'today' : ''}" type="button" data-date="${ds}" aria-label="${esc(longDate(ds))}">
        <span class="dw">${DOW[d.getDay()]}</span><span class="dn">${d.getDate()}</span><i class="occ"><b style="width:${w ? w.occ : 0}%"></b></i></button>`;
    }
    $('#days').innerHTML = html;
  }

  function renderWho() {
    const bs = (state.data?.barbers || []).filter((b) => b.active);
    if (state.filter !== 'all' && !bs.some((b) => b.id === state.filter)) state.filter = 'all';
    const sel = $('#whoSel');
    sel.innerHTML = `<option value="all">Todos</option>` + bs.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
    sel.value = String(state.filter);
    UI.enhanceSelect(sel);
    sel.closest('.dd').classList.add('light');
  }
  $('#whoSel').addEventListener('change', (e) => {
    state.filter = e.target.value === 'all' ? 'all' : +e.target.value;
    localStorage.setItem('agenda.filter', String(state.filter));
    renderBoard();
    tick(true);
    requestAnimationFrame(() => scrollToNow(true));
  });

  function renderViews() {
    $$('#views [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
    $('#listScroll').hidden = state.view !== 'list';
    $('#tlScroll').hidden = state.view !== 'line';
  }
  function renderBoard() { if (state.view === 'line') renderTimeline(); else renderList(); }
  function visibleRows() {
    const rows = state.data.rows;
    return state.filter === 'all' ? rows : rows.filter((r) => r.id === state.filter || r.id === 0);
  }
  const visibleAppts = () => state.data.appointments.filter((a) => state.filter === 'all' || a.barber_id === state.filter || a.barber_id === 0);
  function emptyBarbers() {
    return `<div class="empty">${icon('users', 30)}<h3>Agrega a tus barberos</h3>
      <p>Cada barbero tiene su propio espacio en la agenda, con su foto y su horario.</p>
      <button class="btn btn-primary" data-act="add-barber">${icon('plus')} Agregar barbero</button></div>`;
  }
  function apptIcon(a) {
    return a.kind === 'bloqueo' ? 'lock'
      : a.status === 'completada' ? 'check'
      : a.status === 'no_asistio' ? 'x'
      : a.barber_id === 0 ? 'shuffle'
      : a.source === 'cliente' ? 'globe' : 'scissors';
  }

  // ---------- Lista del día ----------
  function freeGaps(b) {
    const d = state.data;
    const n = nowInfo();
    if (!b.window || d.date < n.date) return [];
    const busy = d.appointments.filter((a) => a.barber_id === b.id).map((a) => [a.start_min, a.end_min]);
    if (b.break) busy.push(b.break);
    busy.sort((x, y) => x[0] - y[0]);
    let t = b.window[0];
    if (d.date === n.date) t = Math.max(t, Math.ceil(n.min / STEP) * STEP);
    const out = [];
    for (const [s, e] of busy) {
      const st = Math.ceil(t / STEP) * STEP;
      if (s - st >= b.duration) out.push([st, s]);
      t = Math.max(t, e);
    }
    const st = Math.ceil(t / STEP) * STEP;
    if (b.window[1] - st >= b.duration) out.push([st, b.window[1]]);
    return out;
  }

  function renderList() {
    const d = state.data;
    const box = $('#alist');
    if (!d.rows.length) { box.innerHTML = emptyBarbers(); return; }
    const n = nowInfo();
    const single = state.filter !== 'all' ? rowById(state.filter) || barberById(state.filter) : null;
    const items = visibleAppts().map((a) => ({ t: a.start_min, a }));
    if (single) freeGaps(single).forEach(([s, e]) => items.push({ t: s, gap: [s, e], b: single }));
    items.sort((x, y) => x.t - y.t || (x.gap ? 1 : -1));
    if (!items.length) {
      box.innerHTML = `<div class="empty enter">${icon('calendar', 30)}<h3>Sin citas este día</h3>
        <p>${single ? `${esc(single.name)} ${single.window ? 'no tiene citas todavía' : 'descansa este día'}.` : 'Toca + para agendar.'}</p></div>`;
      return;
    }
    const isToday = d.date === n.date;
    let nowPlaced = !isToday;
    let html = '';
    const nowRow = () => `<div class="al-now" id="alNow"><span>${s12(Math.floor(n.min))}</span><i></i></div>`;
    for (const it of items) {
      if (!nowPlaced && it.t > n.min) { html += nowRow(); nowPlaced = true; }
      if (it.gap) {
        const [s, e] = it.gap;
        html += `<div class="al-row"><div class="al-time"><b>${s12(s)}</b><span>${ampm(s)}</span></div>
          <button class="al-card free" type="button" data-gap="${s}" data-barber="${it.b.id}">
            <span class="ic">${icon('plus', 14)}</span><span>Libre hasta ${label12(e)}</span><span class="go">Agendar</span></button></div>`;
        continue;
      }
      const a = it.a;
      const b = a.barber_id === 0 ? PENDING : barberById(a.barber_id) || PENDING;
      const live = isToday && a.status === 'confirmada' && a.kind === 'cita' && a.barber_id !== 0 && n.min >= a.start_min && n.min < a.end_min;
      const cls = ['al-card', 'k-' + a.kind, 's-' + a.status, a.barber_id === 0 ? 'is-pending' : '', live ? 'is-live' : ''].join(' ');
      const title = a.kind === 'bloqueo' ? a.notes || 'Horario bloqueado' : a.name;
      const sub = `${a.kind === 'cita' && a.service ? SVC[a.service] + ' · ' : ''}${s12(a.start_min)}–${s12(a.end_min)} · ${a.duration} min${a.kind === 'cita' && a.notes ? ' · ' + a.notes : ''}`;
      const badge = a.barber_id === 0 ? '<span class="badge line">Por asignar</span>'
        : a.status === 'no_asistio' ? '<span class="badge danger">No vino</span>'
        : live ? '<span class="badge" style="background:rgba(255,255,255,.14);color:#fff">En curso</span>'
        : a.kind === 'cita' && a.status === 'confirmada' && !a.confirmed ? '<span class="tag warn">Sin confirmar</span>' : '';
      html += `<div class="al-row"><div class="al-time"><b>${s12(a.start_min)}</b><span>${ampm(a.start_min)}</span></div>
        <button class="${cls}" type="button" data-id="${a.id}">
          <span class="ic">${icon(apptIcon(a), 15)}</span>
          <span class="t"><b>${esc(title)}</b><small>${esc(sub)}</small>
            ${state.filter === 'all' || a.barber_id === 0 ? `<span class="who">${a.barber_id === 0 ? icon('shuffle', 13) : avatar(b, 'xs')}${esc(b.name)}</span>` : ''}</span>
          <span class="end">${badge}</span></button></div>`;
    }
    if (!nowPlaced) html += nowRow();
    box.innerHTML = `<div class="enter">${html}</div>`;
  }
  $('#alist').addEventListener('click', (e) => {
    if (e.target.closest('[data-act="add-barber"]')) return openBarbers({ create: true });
    const gap = e.target.closest('[data-gap]');
    if (gap) return openAppt(null, { barber_id: +gap.dataset.barber, start_min: +gap.dataset.gap });
    const card = e.target.closest('[data-id]');
    if (card) openAppt(findAppt(+card.dataset.id));
  });

  // ---------- Línea de tiempo ----------
  function renderTimeline() {
    const d = state.data;
    const el = $('#timeline');
    if (!d.rows.length) { el.innerHTML = emptyBarbers(); return; }
    const p = ppm();
    const [rs, re] = d.range;
    let head = '';
    for (let m = rs + 60; m < re; m += 60) head += `<span class="tl-hour" style="left:${(m - rs) * p}px">${hourLabel(m / 60)}</span>`;
    const off = (s, e, label) => {
      s = Math.max(s, rs); e = Math.min(e, re);
      if (e <= s) return '';
      return `<div class="tl-off" style="--x:${(s - rs) * p}px;--w:${(e - s) * p}px">${(e - s) * p > 70 ? label : ''}</div>`;
    };
    let rows = '';
    for (const b of visibleRows()) {
      const list = d.appointments.filter((a) => a.barber_id === b.id);
      const pending = b.id === 0;
      const mins = list.filter((a) => a.kind === 'cita').reduce((s, a) => s + a.duration, 0);
      const meta = pending ? `${list.length} sin barbero` : (b.window ? `${hrs(mins)} agendadas` : 'Descansa hoy');
      const av = pending ? `<span class="avatar pending nodot"><span class="ph">${icon('shuffle', 15)}</span></span>` : avatar(b);
      rows += `<div class="tl-who ${pending ? 'is-pending' : ''}" data-barber="${b.id}">${av}<div class="who-txt"><div class="who-name">${esc(b.name)}</div><div class="who-meta">${meta}</div></div></div>`;
      let lane = '';
      if (!pending) {
        if (!b.window) lane += off(rs, re, 'Descansa');
        else {
          lane += off(rs, b.window[0], '') + off(b.window[1], re, '');
          if (b.break) lane += off(b.break[0], b.break[1], 'Comida');
        }
      }
      lane += list.map(apptHtml).join('');
      rows += `<div class="tl-lane ${pending ? 'is-pending' : ''}" data-barber="${b.id}">${lane}</div>`;
    }
    el.innerHTML = `<div class="tl enter" style="--ppm:${p};--lane-w:${(re - rs) * p}px">
      <div class="tl-corner">Quién</div><div class="tl-head">${head}<span class="tl-now-pill" hidden></span></div>
      ${rows}<div class="tl-now" hidden></div></div>`;
  }
  function apptHtml(a) {
    const p = ppm();
    const [rs] = state.data.range;
    const x = (a.start_min - rs) * p + 2;
    const w = Math.max(a.duration * p - 4, 38);
    const cls = ['appt', 'k-' + a.kind, 's-' + a.status];
    if (a.barber_id === 0) cls.push('is-pending');
    if (state.prevIds && !state.prevIds.has(a.id)) cls.push('is-new');
    const title = a.kind === 'bloqueo' ? a.notes || 'Bloqueado' : a.name;
    return `<div class="${cls.join(' ')}" data-id="${a.id}" tabindex="0" role="button" aria-label="${esc(title)}, ${label12(a.start_min)}" style="--x:${x}px;--w:${w}px">
      <span class="ic">${icon(apptIcon(a), 13)}</span><span class="tx"><b>${esc(title)}</b><small>${s12(a.start_min)}–${s12(a.end_min)}</small></span></div>`;
  }

  // ---------- Hora actual ----------
  function tick(force = false) {
    const n = nowInfo();
    if (!n || !state.data) return;
    const d = state.data;
    const minute = Math.floor(n.min);
    const newMinute = minute !== state.lastTickMin;
    if (newMinute) state.lastTickMin = minute;
    const [rs, re] = d.range;
    const inDay = d.date === n.date && n.min >= rs && n.min <= re;
    const tl = $('.tl');
    if (tl && state.view === 'line') {
      const p = ppm();
      const line = $('.tl-now', tl), pill = $('.tl-now-pill', tl);
      line.hidden = pill.hidden = !inDay;
      if (inDay) {
        const x = (n.min - rs) * p;
        line.style.transform = `translateX(${x}px)`;
        pill.style.transform = `translateX(calc(${x}px - 50%))`;
        pill.textContent = label12(n.min);
      }
      if (force || newMinute) $$('.appt', tl).forEach((el) => {
        const a = findAppt(+el.dataset.id);
        el.classList.toggle('is-live', !!a && a.status === 'confirmada' && a.kind === 'cita' && a.barber_id !== 0 && d.date === n.date && n.min >= a.start_min && n.min < a.end_min);
      });
    }
    if (newMinute && !force) {
      renderHome();
      if (state.view === 'list' && state.section === 'agenda') renderList();
      checkAlerts();
    }
    if (force) checkAlerts();
  }

  function scrollToNow(smooth = true) {
    const d = state.data;
    if (!d) return;
    const behavior = smooth && !reduceMotion ? 'smooth' : 'auto';
    if (state.view === 'list') {
      const sc = $('#listScroll');
      const el = $('#alNow');
      if (el) sc.scrollTo({ top: Math.max(0, el.offsetTop - sc.clientHeight * 0.3), behavior });
      return;
    }
    const n = nowInfo();
    const [rs] = d.range;
    const sc = $('#tlScroll');
    if (!$('.tl')) return;
    const first = Math.min(...d.appointments.map((a) => a.start_min), ...d.rows.filter((r) => r.window).map((r) => r.window[0]), 600);
    const target = d.date === n.date ? n.min : first;
    const visible = sc.clientWidth - ($('.tl-corner')?.offsetWidth || 0);
    sc.scrollTo({ left: Math.max(0, (target - rs) * ppm() - visible * 0.3), behavior });
  }

  // ---------- Línea: clic, vista previa y arrastrar ----------
  const tlEl = $('#timeline');
  const minuteAt = (lane, clientX) => {
    const [rs, re] = state.data.range;
    return Math.min(Math.max(snap(rs + (clientX - lane.getBoundingClientRect().left) / ppm()), rs), re - STEP);
  };
  tlEl.addEventListener('click', (e) => {
    if (performance.now() - state.dragEndAt < 350) return;
    if (e.target.closest('[data-act="add-barber"]')) return openBarbers({ create: true });
    const ap = e.target.closest('.appt');
    if (ap) return openAppt(findAppt(+ap.dataset.id));
    const who = e.target.closest('.tl-who');
    if (who) { if (+who.dataset.barber) openBarbers({ edit: +who.dataset.barber }); return; }
    const lane = e.target.closest('.tl-lane');
    if (lane) openAppt(null, { barber_id: +lane.dataset.barber, start_min: minuteAt(lane, e.clientX) });
  });
  let ghost = null;
  const hideGhost = () => ghost?.remove();
  tlEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || state.drag || !state.data) return;
    const lane = e.target.closest('.tl-lane');
    if (!lane || e.target.closest('.appt')) return hideGhost();
    const b = rowById(+lane.dataset.barber) || { id: 0 };
    const m = minuteAt(lane, e.clientX);
    const dur = b.duration || state.data.default_duration;
    const p = ppm();
    if (!ghost) { ghost = document.createElement('div'); ghost.className = 'tl-ghost'; }
    if (ghost.parentNode !== lane) lane.appendChild(ghost);
    ghost.style.left = (m - state.data.range[0]) * p + 2 + 'px';
    ghost.style.width = Math.max(dur * p - 4, 38) + 'px';
    const bad = b.id !== 0 && state.data.appointments.some((a) => a.barber_id === b.id && a.start_min < m + dur && a.end_min > m);
    ghost.classList.toggle('bad', bad);
    ghost.innerHTML = (bad ? icon('ban', 13) : icon('plus', 13)) + label12(m);
  });
  tlEl.addEventListener('pointerleave', hideGhost);
  tlEl.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.appt');
    if (!el || e.button !== 0 || e.pointerType !== 'mouse') return;
    const a = findAppt(+el.dataset.id);
    if (!a) return;
    state.drag = { el, a, x0: e.clientX, y0: e.clientY, sl0: $('#tlScroll').scrollLeft, moved: false, min: a.start_min, barber: a.barber_id, ty: 0, tip: null };
  });
  window.addEventListener('pointermove', (e) => {
    const g = state.drag;
    if (!g) return;
    const sc = $('#tlScroll');
    const dx = e.clientX - g.x0 + (sc.scrollLeft - g.sl0);
    if (!g.moved) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 6) return;
      g.moved = true;
      g.el.classList.add('dragging');
      hideGhost();
      g.tip = document.createElement('div');
      g.tip.className = 'drag-tip';
      document.body.appendChild(g.tip);
      document.body.style.cursor = 'grabbing';
    }
    const [rs, re] = state.data.range;
    const p = ppm();
    g.min = Math.min(Math.max(Math.round((g.a.start_min + dx / p) / STEP) * STEP, rs), re - g.a.duration);
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tl-lane');
    if (under && !(+under.dataset.barber === 0 && g.a.kind === 'bloqueo')) {
      g.barber = +under.dataset.barber;
      g.ty = under.getBoundingClientRect().top - g.el.parentNode.getBoundingClientRect().top;
    }
    g.el.style.transform = `translate(${(g.min - g.a.start_min) * p}px, ${g.ty}px)`;
    g.tip.textContent = `${label12(g.min)}${g.barber !== g.a.barber_id ? ' · ' + (g.barber === 0 ? 'Por asignar' : barberById(g.barber)?.name) : ''}`;
    g.tip.style.left = e.clientX + 'px';
    g.tip.style.top = e.clientY + 'px';
    const r = sc.getBoundingClientRect();
    if (e.clientX > r.right - 50) sc.scrollLeft += 14;
    else if (e.clientX < r.left + ($('.tl-corner')?.offsetWidth || 0) + 50) sc.scrollLeft -= 14;
  });
  const endDrag = async (cancelled) => {
    const g = state.drag;
    if (!g) return;
    state.drag = null;
    if (!g.moved) return;
    state.dragEndAt = performance.now();
    g.tip?.remove();
    document.body.style.cursor = '';
    const a = g.a;
    if (cancelled || (g.min === a.start_min && g.barber === a.barber_id)) { g.el.classList.remove('dragging'); g.el.style.transform = ''; return; }
    const old = { start_min: a.start_min, end_min: a.end_min, barber_id: a.barber_id };
    Object.assign(a, { start_min: g.min, end_min: g.min + a.duration, barber_id: g.barber });
    renderTimeline();
    tick(true);
    try {
      await api('/api/admin/appointments', { body: payloadOf(a) });
      toast(`${a.kind === 'bloqueo' ? 'Bloqueo' : first(a.name)} → ${label12(a.start_min)}`, 'ok', 6000, {
        label: 'Deshacer',
        run: async () => {
          try { await api('/api/admin/appointments', { body: payloadOf({ ...a, ...old }) }); } catch (err) { toast(err.message, 'error', 5000); }
          load({ silent: true });
        },
      });
    } catch (err) {
      Object.assign(a, old);
      renderTimeline();
      tick(true);
      toast(err.message, 'error', 5000);
    }
    load({ silent: true });
  };
  window.addEventListener('pointerup', () => endDrag(false));
  window.addEventListener('pointercancel', () => endDrag(true));

  const payloadOf = (a, date = state.data.date) => ({
    id: a.id, barber_id: a.barber_id, date: a.date || date, start: hm(a.start_min), duration: a.duration,
    kind: a.kind, service: a.service, name: a.name, phone: a.phone, notes: a.notes, status: a.status,
  });
  /** Minutos del servicio con ese barbero (0 = por asignar: tiempos generales). */
  function durFor(barberId, svc = 'corte') {
    const b = barberId ? barberById(barberId) : null;
    if (b?.durations) return b.durations[svc];
    const corte = +state.settings.default_duration || 30, barba = +state.settings.barba_duration || 20;
    return svc === 'barba' ? barba : svc === 'ambos' ? corte + barba : corte;
  }
  const phoneFmt = (p) => { p = String(p || '').replace(/\D/g, ''); return p.length === 10 ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p; };

  // =====================================================================
  //  Apartado de la cita (detalle o nueva)
  // =====================================================================
  function defaultStart() {
    const d = state.data;
    const n = nowInfo();
    if (d.date === n.date) return Math.ceil((n.min + 1) / STEP) * STEP;
    const w = d.rows.find((r) => r.window);
    return w ? w.window[0] : 600;
  }
  function freeAt(b, start, dur, excludeId = 0) {
    const r = rowById(b.id);
    if (!r?.window || start < r.window[0] || start + dur > r.window[1]) return false;
    if (r.break && r.break[0] < start + dur && r.break[1] > start) return false;
    return !state.data.appointments.some((a) => a.id !== excludeId && a.barber_id === b.id && a.start_min < start + dur && a.end_min > start);
  }
  function timeOptions(sel) {
    let out = '';
    for (let m = 6 * 60; m <= 22 * 60; m += STEP) out += `<option value="${hm(m)}" ${m === sel ? 'selected' : ''}>${label12(m)}</option>`;
    if (sel % STEP) out = `<option value="${hm(sel)}" selected>${label12(sel)}</option>` + out;
    return out;
  }

  function openAppt(a, preset = {}) {
    const d = state.data;
    if (!d) return;
    const barbers = d.barbers.filter((b) => b.active || (a && b.id === a.barber_id));
    if (!barbers.length) { toast('Primero agrega a un barbero.', 'info'); return openBarbers({ create: true }); }
    if (state.section !== 'appt') state.apptBack = state.section;
    showSection('appt', () => renderApptPage(a, preset, barbers));
  }

  function renderApptPage(a, preset, barbers) {
    const d = state.data;
    const isNew = !a;
    const presetBarber = preset.barber_id ?? (state.filter !== 'all' ? state.filter : null);
    const v = a ? { ...a } : {
      kind: 'cita', barber_id: presetBarber === 0 || barbers.some((b) => b.id === presetBarber) ? presetBarber : barbers[0].id,
      start_min: preset.start_min ?? defaultStart(), name: '', phone: '', notes: '', status: 'confirmada', date: d.date,
    };
    let svc = v.service || 'corte';
    if (v.duration == null) v.duration = durFor(v.barber_id, svc) || d.default_duration;
    const date = v.date || d.date;
    const b = v.barber_id === 0 ? PENDING : barberById(v.barber_id) || barbers[0];
    // Cita existente con barbero: primero se ve el resumen; "Editar" abre el formulario
    const readMode = !!a && a.kind === 'cita' && a.barber_id !== 0;

    $('#apptHead').innerHTML = `<button class="icon-btn line" type="button" data-back aria-label="Volver">${icon('arrow-left')}</button>
      <h1>${isNew ? 'Nueva cita' : v.kind === 'bloqueo' ? 'Horario bloqueado' : esc(v.name)}</h1>`;

    let top = '';
    if (a) {
      const badge = a.barber_id === 0 ? '<span class="badge line">Por asignar</span>' : {
        confirmada: a.confirmed ? '<span class="badge accent">Confirmada</span>' : '<span class="tag warn">Sin confirmar</span>',
        completada: '<span class="badge ok">Completada</span>',
        no_asistio: '<span class="badge danger">No asistió</span>',
        cancelada: '<span class="badge">Cancelada</span>',
      }[a.status];
      const av = a.barber_id === 0 ? `<span class="avatar pending nodot"><span class="ph">${icon('shuffle', 15)}</span></span>` : avatar(b);
      top += `<div class="appt-head">${av}<div class="t"><b>${label12(a.start_min)} – ${label12(a.end_min)}</b>
        <span>${esc(UI.cap(longDate(date)))} · ${esc(b.name)}</span></div>${a.kind === 'cita' ? badge : ''}</div>`;
      if (a.kind === 'cita') {
        top += `<dl class="sum appt-sum">
          <div><dt>Servicio</dt><dd>${a.service ? SVC[a.service] : 'Cita'} · ${a.duration} min</dd></div>
          ${a.phone ? `<div><dt>Teléfono</dt><dd class="tnum">${esc(phoneFmt(a.phone))}</dd></div>` : ''}
          ${a.notes ? `<div><dt>Notas</dt><dd>${esc(a.notes)}</dd></div>` : ''}
          <div><dt>Origen</dt><dd>${a.source === 'cliente' ? 'Reservó en línea' : 'Agendada en el panel'}</dd></div>
        </dl>`;
      }
      if (a.kind === 'cita' && a.status === 'confirmada' && !a.confirmed) {
        top += `<div class="confirm-box"><b>Esta cita aún no está confirmada</b>
          <p>${a.phone ? 'Mándale el mensaje y cuando te responda toca "Confirmar".' : 'No dejó teléfono. Confírmala cuando llegue.'}</p>
          <div class="row">${a.phone ? `<a class="btn ${a.confirm_sent ? '' : 'btn-primary'}" href="${esc(confirmLink({ ...a, date_long: longDate(date), time_label: label12(a.start_min), barber_name: b.id ? b.name : '' }))}" target="_blank" rel="noopener" data-sent>${icon('message')} ${a.confirm_sent ? 'Reenviar WhatsApp' : 'Enviar WhatsApp'}</a>` : ''}
            <button class="btn ${a.confirm_sent || !a.phone ? 'btn-primary' : ''}" type="button" data-confirm>${icon('check')} Confirmar</button></div></div>`;
      }
      if (a.barber_id === 0) {
        const counts = {};
        d.appointments.forEach((x) => { if (x.kind === 'cita') counts[x.barber_id] = (counts[x.barber_id] || 0) + 1; });
        const free = date === d.date ? barbers.filter((x) => freeAt(x, a.start_min, x.duration, a.id)).sort((x, y) => (counts[x.id] || 0) - (counts[y.id] || 0)) : (a.free || []);
        top += `<div class="assign-box"><span class="label">Asignar a (libres a esa hora)</span>
          ${free.length ? `<div class="pick-row">${free.map((x, i) => `<button type="button" class="pick-barber ${i === 0 ? 'best' : ''}" data-pick="${x.id}">${avatar(x, 'xs')}${esc(first(x.name))}<small>${counts[x.id] ?? x.count ?? 0}</small></button>`).join('')}</div>`
            : '<p class="muted" style="margin:0;font-size:13px">Nadie está libre a esa hora. Cambia la hora abajo.</p>'}</div>`;
      }
      if (a.kind === 'cita') {
        const btn = (st, cls, ic, txt) => `<button type="button" class="btn ${cls}" data-status="${st}">${icon(ic, 15)} ${txt}</button>`;
        top += `<div class="quick">
          ${a.status === 'completada' ? btn('confirmada', '', 'undo', 'Deshacer') : btn('completada', 'btn-ok', 'check', 'Completada')}
          ${a.status === 'no_asistio' ? btn('confirmada', '', 'undo', 'Sí asistió') : btn('no_asistio', '', 'circle-x', 'No asistió')}
          ${a.status === 'cancelada' ? btn('confirmada', 'btn-primary', 'undo', 'Reactivar') : btn('cancelada', 'btn-danger', 'ban', 'Cancelar')}
        </div>`;
        if (a.phone) {
          top += `<div class="contact"><a class="btn" href="${esc(waLink(a.phone, state.settings.whatsapp_cc))}" target="_blank" rel="noopener">${icon('message')} WhatsApp</a>
            <a class="btn" href="tel:${esc(a.phone)}">${icon('phone')} Llamar</a></div>`;
        }
      }
    }
    const opts = (v.kind === 'cita' ? `<option value="0" ${v.barber_id === 0 ? 'selected' : ''}>Por asignar</option>` : '') +
      barbers.map((x) => `<option value="${x.id}" ${x.id === v.barber_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    $('#apptBody').innerHTML = `<div class="enter">
      ${top ? `<div class="card">${top}</div>` : ''}
      <form class="card form" id="apptForm" autocomplete="off" novalidate ${readMode ? 'hidden' : ''}>
        ${readMode ? '<div class="section-t">Editar cita</div>' : ''}
        ${isNew ? `<div class="seg kind-seg" role="radiogroup" aria-label="Tipo">
          <button type="button" class="on" data-kind="cita" role="radio" aria-checked="true">Cita</button>
          <button type="button" data-kind="bloqueo" role="radio" aria-checked="false">Bloquear horario</button></div>` : ''}
        <label class="field only-cita" ${v.kind === 'bloqueo' ? 'hidden' : ''}><span>Cliente</span><input name="name" value="${esc(v.name)}" placeholder="Nombre del cliente" maxlength="120"></label>
        <label class="field only-cita" ${v.kind === 'bloqueo' ? 'hidden' : ''}><span>Teléfono</span><input name="phone" type="tel" inputmode="tel" value="${esc(v.phone)}" placeholder="10 dígitos" maxlength="20"></label>
        <div class="field only-cita" ${v.kind === 'bloqueo' ? 'hidden' : ''}><span>Servicio</span>
          <div class="seg svc-seg">${Object.keys(SVC).map((k) => `<button type="button" data-svc="${k}" class="${svc === k ? 'on' : ''}">${SVC[k]}</button>`).join('')}</div></div>
        <label class="field"><span>Barbero</span><select name="barber_id">${opts}</select></label>
        <div class="grid-2">
          <label class="field"><span>Fecha</span><input type="date" name="date" value="${date}" required></label>
          <label class="field"><span>Hora</span><select name="start">${timeOptions(v.start_min)}</select></label>
        </div>
        <label class="field"><span>Duración</span><input name="duration" inputmode="numeric" value="${v.duration}" maxlength="3" autocomplete="off"></label>
        <label class="field"><span id="notesLabel">${v.kind === 'bloqueo' ? 'Motivo' : 'Notas'}</span>
          <textarea name="notes" rows="2" maxlength="500" placeholder="${v.kind === 'bloqueo' ? 'Ej. Comida, junta, día personal…' : 'Ej. Corte y barba, degradado bajo…'}">${esc(v.notes)}</textarea></label>
      </form>
      <div class="panel-foot">
        ${isNew ? '' : `<button class="btn btn-ghost" type="button" data-del style="color:var(--red-text)">${icon('trash', 15)} Eliminar</button>`}
        <span class="spacer"></span><button class="btn" type="button" data-back>${isNew ? 'Cancelar' : 'Volver'}</button>
        ${readMode ? `<button class="btn btn-primary" type="button" data-edit>${icon('pencil', 15)} Editar</button>` : ''}
        <button class="btn btn-primary" type="button" data-save ${readMode ? 'hidden' : ''}>${isNew ? 'Agendar' : a?.barber_id === 0 ? 'Asignar' : 'Guardar'}</button>
      </div></div>`;

    const root = $('#apptBody');
    const f = $('#apptForm');
    const saveBtn = $('[data-save]', root);
    enhanceSelects(f);
    enhanceCombo(f.duration, DURS, 'min');
    let kind = v.kind;
    let durTouched = !isNew;
    f.duration.addEventListener('input', () => { durTouched = true; f.duration.value = f.duration.value.replace(/\D/g, ''); });
    const setDur = (m) => { f.duration.value = m; };

    $$('.svc-seg button', f).forEach((btn) => btn.addEventListener('click', () => {
      svc = btn.dataset.svc;
      $$('.svc-seg button', f).forEach((x) => x.classList.toggle('on', x === btn));
      setDur(durFor(+f.barber_id.value, svc));
    }));
    $('[data-edit]', root)?.addEventListener('click', (e) => {
      f.hidden = false;
      e.currentTarget.hidden = true;
      saveBtn.hidden = false;
      f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $$('.kind-seg button', f).forEach((btn) => btn.addEventListener('click', () => {
      kind = btn.dataset.kind;
      $$('.kind-seg button', f).forEach((x) => { x.classList.toggle('on', x === btn); x.setAttribute('aria-checked', String(x === btn)); });
      $$('.only-cita', f).forEach((x) => { x.hidden = kind === 'bloqueo'; });
      $('#notesLabel', f).textContent = kind === 'bloqueo' ? 'Motivo' : 'Notas';
      saveBtn.textContent = kind === 'bloqueo' ? 'Bloquear' : 'Agendar';
      const pendingOpt = f.barber_id.querySelector('option[value="0"]');
      if (pendingOpt) {
        pendingOpt.disabled = kind === 'bloqueo';
        if (kind === 'bloqueo' && f.barber_id.value === '0') f.barber_id.value = String(barbers[0].id);
        f.barber_id._dd?.sync();
      }
      if (kind === 'bloqueo' && !durTouched) setDur(60);
    }));
    f.barber_id.addEventListener('change', () => { if (!durTouched && kind === 'cita') setDur(durFor(+f.barber_id.value, svc)); });
    $$('[data-pick]', root).forEach((c) => c.addEventListener('click', () => {
      f.barber_id.value = c.dataset.pick;
      f.barber_id._dd?.sync();
      $$('[data-pick]', root).forEach((x) => x.classList.toggle('best', x === c));
      setDur(durFor(+c.dataset.pick, svc));
    }));
    const firstPick = $('[data-pick]', root);
    if (firstPick) { f.barber_id.value = firstPick.dataset.pick; f.barber_id._dd?.sync(); setDur(durFor(+firstPick.dataset.pick, svc)); }

    $('[data-sent]', root)?.addEventListener('click', () => markSent(a));
    $('[data-confirm]', root)?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      if (await confirmAppt(a)) { a.confirmed = true; renderApptPage(a, preset, barbers); }
    });

    saveBtn.addEventListener('click', async () => {
      const body = {
        id: a?.id || 0, kind, service: kind === 'cita' ? svc : null, barber_id: +f.barber_id.value, date: f.date.value, start: f.start.value,
        duration: +f.duration.value || 0, name: f.name.value.trim(), phone: f.phone.value.trim(), notes: f.notes.value.trim(),
        status: a?.status || 'confirmada',
      };
      if (!body.date || !body.start) return toast('Elige la fecha y la hora.', 'error');
      if (body.duration < 5) { f.duration.focus(); return toast('Escribe la duración en minutos.', 'error'); }
      if (kind === 'cita' && !body.name) { f.name.focus(); return toast('Escribe el nombre del cliente.', 'error'); }
      saveBtn.disabled = true;
      try {
        await api('/api/admin/appointments', { body });
        const assigned = a && a.barber_id === 0 && body.barber_id;
        toast(assigned ? `Asignada a ${barberById(body.barber_id).name}` : isNew ? (kind === 'bloqueo' ? 'Horario bloqueado' : `Cita agendada · ${label12(UI.toMin(body.start))}`) : 'Cambios guardados');
        if (body.date !== state.date && state.apptBack === 'agenda') { state.date = body.date; renderAgendaHead(); }
        closeAppt();
        load();
      } catch (err) {
        toast(err.message, 'error', 5000);
        saveBtn.disabled = false;
      }
    });
    $$('[data-status]', root).forEach((btn) => btn.addEventListener('click', async () => {
      const st = btn.dataset.status;
      if (st === 'cancelada' && !(await confirmDialog(`Se cancelará la cita de ${a.name} y el horario quedará libre.`, { title: '¿Cancelar la cita?', ok: 'Sí, cancelar', danger: true }))) return;
      btn.disabled = true;
      try {
        await api(`/api/admin/appointments/${a.id}/status`, { body: { status: st } });
        toast({ completada: 'Marcada como completada', no_asistio: 'Marcada como no asistió', cancelada: 'Cita cancelada', confirmada: 'Cita activa de nuevo' }[st]);
        closeAppt();
        load();
      } catch (err) { toast(err.message, 'error', 5000); btn.disabled = false; }
    }));
    $('[data-del]', root)?.addEventListener('click', async () => {
      const what = a.kind === 'bloqueo' ? 'este bloqueo' : `la cita de ${a.name}`;
      if (!(await confirmDialog(`Se borrará ${what} definitivamente. Si sólo no vendrá, mejor usa "Cancelar" para conservar el historial.`, { title: '¿Eliminar?', ok: 'Eliminar', danger: true }))) return;
      try {
        await api(`/api/admin/appointments/${a.id}/delete`, { body: {} });
        toast('Eliminada');
        closeAppt();
        load();
      } catch (err) { toast(err.message, 'error'); }
    });
  }
  const closeAppt = () => showSection(state.apptBack || 'home');
  $('[data-section="appt"]').addEventListener('click', (e) => { if (e.target.closest('[data-back]')) closeAppt(); });

  // =====================================================================
  //  Barberos
  // =====================================================================
  /** Horario de la barbería (Ajustes): lo usan los barberos sin horario propio. */
  function defaultSchedule() {
    const st = state.settings;
    const days = String(st.shop_days ?? '1,2,3,4,5,6').split(',').filter(Boolean).map(Number);
    const s = {};
    for (let k = 0; k < 7; k++) s[k] = { on: days.includes(k), start: st.shop_open || '10:00', end: st.shop_close || '20:00' };
    return s;
  }
  async function downscale(file, max = 1600) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size < 2.5e6) return file;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      return blob ? new File([blob], 'foto.jpg', { type: 'image/jpeg' }) : file;
    } catch { return file; }
  }
  const bHead = $('#barbersHead'), bBody = $('#barbersBody');
  const barberList = () => state.data?.barbers || [];
  const general = () => +state.settings.default_duration || 25;

  function openBarbers({ create = false, edit = null } = {}) {
    showSection('barbers', () => {
      if (edit) showBarberForm(barberList().find((x) => x.id === edit) || null);
      else if (create) showBarberForm(null);
    });
  }
  function showBarberList() {
    const bs = barberList();
    bHead.innerHTML = `<div style="flex:1;min-width:0"><h1>Barberos</h1><p>Fotos, descripción y tiempos</p></div>
      <button class="btn btn-primary" type="button" data-new>${icon('plus', 15)} Agregar</button>`;
    bBody.innerHTML = `<div class="enter">${bs.length
      ? `<ul class="blist">${bs.map((b, i) => `
          <li class="bitem ${b.active ? '' : 'is-off'}" data-id="${b.id}">
            ${avatar(b, 'lg')}
            <div class="t"><b>${esc(b.name)}${b.active ? '' : ' <span class="tag">Oculto</span>'}</b><span>${esc(b.specialty || 'Barbero')}</span>
              <small>Corte ${b.durations?.corte ?? b.duration} min · Barba ${b.durations?.barba ?? '—'} min</small></div>
            <div class="ord">
              <button class="icon-btn" data-up ${i === 0 ? 'disabled' : ''} aria-label="Subir">${icon('chevron-up', 14)}</button>
              <button class="icon-btn" data-down ${i === bs.length - 1 ? 'disabled' : ''} aria-label="Bajar">${icon('chevron-down', 14)}</button>
            </div>
          </li>`).join('')}</ul>`
      : `<div class="card empty">${icon('users', 30)}<h3>Sin barberos todavía</h3><p>Agrega a tu equipo con su foto para que tus clientes elijan con quién atenderse.</p></div>`}</div>`;
  }
  async function moveBarber(id, dir) {
    const bs = [...barberList()];
    const i = bs.findIndex((b) => b.id === id);
    const j = i + dir;
    if (j < 0 || j >= bs.length) return;
    [bs[i], bs[j]] = [bs[j], bs[i]];
    state.data.barbers = bs;
    showBarberList();
    try { await api('/api/admin/barbers/order', { body: { ids: bs.map((b) => b.id) } }); load({ silent: true }); } catch (err) { toast(err.message, 'error'); }
  }
  function showBarberForm(b) {
    const isNew = !b;
    const used = new Set(barberList().map((x) => x.color));
    const v = b ? JSON.parse(JSON.stringify(b)) : {
      name: '', specialty: '', whatsapp_raw: '', color: BOOT.colors.find((c) => !used.has(c)) || BOOT.colors[0], duration_min: null,
      dur_corte: general(), dur_barba: +state.settings.barba_duration || 20, own_schedule: false,
      schedule: defaultSchedule(), break_start: '', break_end: '', active: true, photo: null, initials: '',
    };
    if (!v.own_schedule) v.schedule = defaultSchedule();
    let photoFile = null;
    let removePhoto = false;
    let color = v.color;
    bHead.innerHTML = `<button class="icon-btn line" type="button" data-back aria-label="Volver">${icon('arrow-left')}</button><h1>${isNew ? 'Nuevo barbero' : esc(v.name)}</h1>`;
    const sched = DAY_ORDER.map((k) => {
      const s = v.schedule[k];
      return `<div class="sched-row ${s.on ? '' : 'is-off'}" data-day="${k}">
        <label class="switch"><input type="checkbox" data-on ${s.on ? 'checked' : ''}><i></i>${DAY_NAMES[k]}</label>
        <input class="input" type="time" step="900" value="${s.start}" data-start aria-label="${DAY_NAMES[k]} entrada">
        <input class="input" type="time" step="900" value="${s.end}" data-end aria-label="${DAY_NAMES[k]} salida"></div>`;
    }).join('');
    bBody.innerHTML = `<form class="enter" id="bForm" autocomplete="off">
      <div class="card panel form">
        <div class="photo-pick">
          <label class="photo-frame" id="pf">
            ${v.photo ? `<img src="${esc(v.photo)}" alt="">` : ''}<span id="pfIni">${v.photo ? '' : esc(v.initials || '')}</span>
            <span class="cam">${icon('camera', 15)}</span>
            <input type="file" accept="image/*" id="photoInput" aria-label="Subir foto">
          </label>
          <div>
            <b>Foto del barbero</b>
            <p class="muted" style="margin:4px 0 10px;font-size:13px">Tus clientes la verán al elegir.</p>
            <div class="chips">
              <label class="btn btn-sm" for="photoInput">${icon('camera', 14)} ${v.photo ? 'Cambiar' : 'Subir foto'}</label>
              <button type="button" class="btn btn-sm btn-ghost" data-rmphoto ${v.photo ? '' : 'hidden'}>Quitar</button>
            </div>
          </div>
        </div>
        <label class="field"><span>Nombre</span><input name="name" value="${esc(v.name)}" maxlength="80" placeholder="Ej. Luis Hernández" required></label>
        <label class="field"><span>Descripción <small>(la ven tus clientes)</small></span><input name="specialty" value="${esc(v.specialty)}" maxlength="140" placeholder="Ej. Fades, diseños y cortes modernos"></label>
        <label class="field"><span>WhatsApp <small>(opcional)</small></span><input name="whatsapp" type="tel" inputmode="tel" value="${esc(v.whatsapp_raw || '')}" maxlength="20" placeholder="10 dígitos"></label>
        <div class="grid-2">
          <label class="field"><span>Corte</span><input name="dur_corte" inputmode="numeric" maxlength="3" value="${v.dur_corte ?? ''}" autocomplete="off"></label>
          <label class="field"><span>Barba</span><input name="dur_barba" inputmode="numeric" maxlength="3" value="${v.dur_barba ?? ''}" autocomplete="off"></label>
        </div>
        <p class="field-note" data-ambos></p>
        <label class="switch"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}><i></i>Visible para clientes</label>
        <div class="field"><span>Color</span>
          <div class="swatches">${BOOT.colors.map((c) => `<button type="button" class="swatch ${c === color ? 'on' : ''}" style="--c:${c}" data-color="${c}" aria-label="Color ${c}"></button>`).join('')}
            <input type="color" class="swatch-custom" value="${esc(color)}" title="Otro color" aria-label="Otro color"></div></div>
      </div>
      <div class="card panel">
        <div class="section-t">Horario</div>
        <label class="switch"><input type="checkbox" name="own_schedule" ${v.own_schedule ? 'checked' : ''}><i></i>Tiene horario propio</label>
        <p class="field-note" data-shopnote ${v.own_schedule ? 'hidden' : ''}>Usa el horario de la barbería (Ajustes).</p>
        <div data-own ${v.own_schedule ? '' : 'hidden'}>
          <div class="section-t" style="margin-top:14px">Días y horas <button type="button" class="btn btn-sm btn-ghost" data-copy>Copiar lunes a todos</button></div>
          <div class="sched">${sched}</div>
        </div>
        <div class="section-t" style="margin-top:20px">Hora de comida <span style="text-transform:none;letter-spacing:0;font-weight:400">opcional</span></div>
        <div class="grid-2">
          <label class="field"><span>Desde</span><input type="time" step="900" name="break_start" value="${esc(v.break_start || '')}"></label>
          <label class="field"><span>Hasta</span><input type="time" step="900" name="break_end" value="${esc(v.break_end || '')}"></label>
        </div>
      </div>
      <div class="panel-foot">
        ${isNew ? '' : `<button class="btn btn-ghost" type="button" data-del style="color:var(--red-text)">${icon('trash', 15)} Eliminar</button>`}
        <span class="spacer"></span><button class="btn" type="button" data-back>Cancelar</button>
        <button class="btn btn-primary" type="submit" data-save>${isNew ? 'Agregar barbero' : 'Guardar'}</button>
      </div>
    </form>`;
    window.scrollTo({ top: 0 });
    const f = $('#bForm');
    const pf = $('#pf');
    enhanceCombo(f.dur_corte, DURS, 'min');
    enhanceCombo(f.dur_barba, [10, 15, 20, 25, 30], 'min');
    const syncAmbos = () => {
      const c = +f.dur_corte.value || general(), bb = +f.dur_barba.value || +state.settings.barba_duration || 20;
      $('[data-ambos]', f).textContent = `Corte + barba aparta ${c + bb} min en la agenda.`;
    };
    [f.dur_corte, f.dur_barba].forEach((x) => x.addEventListener('input', () => { x.value = x.value.replace(/\D/g, ''); syncAmbos(); }));
    f.dur_corte.addEventListener('change', syncAmbos);
    f.dur_barba.addEventListener('change', syncAmbos);
    syncAmbos();
    f.own_schedule.addEventListener('change', () => {
      $('[data-own]', f).hidden = !f.own_schedule.checked;
      $('[data-shopnote]', f).hidden = f.own_schedule.checked;
    });
    const initials = (n) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');
    const setPreview = (src) => {
      pf.querySelector('img')?.remove();
      if (src) { const img = document.createElement('img'); img.src = src; img.alt = ''; pf.prepend(img); }
      $('#pfIni', pf).textContent = src ? '' : initials(f.name.value);
      $('[data-rmphoto]', f).hidden = !src;
    };
    f.name.addEventListener('input', () => { if (!pf.querySelector('img')) $('#pfIni', pf).textContent = initials(f.name.value); });
    $('#photoInput', f).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) return toast('Elige una imagen (JPG, PNG o WebP).', 'error');
      photoFile = await downscale(file);
      removePhoto = false;
      setPreview(URL.createObjectURL(photoFile));
    });
    $('[data-rmphoto]', f).addEventListener('click', () => { photoFile = null; removePhoto = true; setPreview(null); });
    const setColor = (c) => {
      color = c;
      $$('.swatch', f).forEach((s) => s.classList.toggle('on', s.dataset.color === c));
      $('.swatch-custom', f).value = c;
    };
    $$('.swatch', f).forEach((s) => s.addEventListener('click', () => setColor(s.dataset.color)));
    $('.swatch-custom', f).addEventListener('input', (e) => setColor(e.target.value));
    $$('.sched-row [data-on]', f).forEach((cb) => cb.addEventListener('change', () => cb.closest('.sched-row').classList.toggle('is-off', !cb.checked)));
    $('[data-copy]', f).addEventListener('click', () => {
      const mon = $('.sched-row[data-day="1"]', f);
      $$('.sched-row', f).forEach((r) => {
        if (r === mon || r.dataset.day === '0') return;
        $('[data-on]', r).checked = $('[data-on]', mon).checked;
        $('[data-start]', r).value = $('[data-start]', mon).value;
        $('[data-end]', r).value = $('[data-end]', mon).value;
        r.classList.toggle('is-off', !$('[data-on]', r).checked);
      });
      toast('Horario del lunes copiado de martes a sábado');
    });
    const saveBtn = $('[data-save]', f);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!f.name.value.trim()) { f.name.focus(); return toast('Escribe el nombre del barbero.', 'error'); }
      const own = f.own_schedule.checked;
      const schedule = {};
      for (const r of own ? $$('.sched-row', f) : []) {
        const s = { on: $('[data-on]', r).checked, start: $('[data-start]', r).value, end: $('[data-end]', r).value };
        if (s.on && (!s.start || !s.end || s.end <= s.start)) return toast(`Revisa el horario del ${DAY_NAMES[r.dataset.day].toLowerCase()}.`, 'error', 5000);
        schedule[r.dataset.day] = s;
      }
      if (!(+f.dur_corte.value >= 5)) { f.dur_corte.focus(); return toast('Escribe los minutos de un corte.', 'error'); }
      if (!(+f.dur_barba.value >= 5)) { f.dur_barba.focus(); return toast('Escribe los minutos de una barba.', 'error'); }
      const bs = f.break_start.value, be = f.break_end.value;
      if ((bs || be) && (!bs || !be || be <= bs)) return toast('Revisa la hora de comida.', 'error', 5000);
      const fd = new FormData();
      if (b) fd.append('id', b.id);
      fd.append('name', f.name.value.trim());
      fd.append('specialty', f.specialty.value.trim());
      fd.append('whatsapp', f.whatsapp.value.trim());
      fd.append('color', color);
      fd.append('duration_min', '0');
      fd.append('dur_corte', f.dur_corte.value);
      fd.append('dur_barba', f.dur_barba.value);
      if (f.active.checked) fd.append('active', '1');
      if (own) { fd.append('own_schedule', '1'); fd.append('schedule', JSON.stringify(schedule)); }
      fd.append('break_start', bs);
      fd.append('break_end', be);
      if (photoFile) fd.append('photo', photoFile, photoFile.name || 'foto.jpg');
      if (removePhoto) fd.append('remove_photo', '1');
      saveBtn.disabled = true;
      try {
        const r = await api('/api/admin/barbers', { body: fd });
        const arr = barberList();
        const i = arr.findIndex((x) => x.id === r.barber.id);
        if (i >= 0) arr[i] = r.barber; else arr.push(r.barber);
        toast(isNew ? `${r.barber.name} agregado` : 'Cambios guardados');
        showBarberList();
        load({ silent: true });
      } catch (err) { toast(err.message, 'error', 5000); saveBtn.disabled = false; }
    });
    $('[data-del]', f)?.addEventListener('click', async () => {
      if (!(await confirmDialog(`${b.name} dejará de aparecer en la agenda y en la página de reservas. Su historial de citas se conserva.`, { title: `¿Eliminar a ${b.name}?`, ok: 'Eliminar', danger: true }))) return;
      try {
        await api(`/api/admin/barbers/${b.id}/delete`, { body: {} });
        state.data.barbers = barberList().filter((x) => x.id !== b.id);
        toast(`${b.name} eliminado`);
        showBarberList();
        load({ silent: true });
      } catch (err) { toast(err.message, 'error', 6000); }
    });
  }
  $('[data-section="barbers"]').addEventListener('click', (e) => {
    if (e.target.closest('[data-back-settings]')) return showSection('settings');
    if (e.target.closest('[data-new]')) return showBarberForm(null);
    if (e.target.closest('[data-back]')) return showBarberList();
    const li = e.target.closest('.bitem');
    if (!li) return;
    const id = +li.dataset.id;
    if (e.target.closest('[data-up]')) return moveBarber(id, -1);
    if (e.target.closest('[data-down]')) return moveBarber(id, 1);
    showBarberForm(barberList().find((x) => x.id === id));
  });

  // =====================================================================
  //  Ajustes: un campo por renglón
  // =====================================================================
  function renderSettings() {
    const s = state.settings;
    const bs = barberList();
    const opt = (v, cur, label) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
    const days = String(s.shop_days ?? '1,2,3,4,5,6').split(',').filter(Boolean).map(Number);
    const hourOpts = (cur) => { let o = ''; for (let m = 6 * 60; m <= 23 * 60; m += 30) o += opt(hm(m), cur, label12(m)); return o; };
    $('#settingsBody').innerHTML = `<form class="enter" id="sForm" autocomplete="off">
      <div class="card panel form">
        <div class="section-t">Horario de la barbería</div>
        <div class="grid-2">
          <label class="field"><span>Abre</span><select name="shop_open">${hourOpts(s.shop_open || '10:00')}</select></label>
          <label class="field"><span>Cierra</span><select name="shop_close">${hourOpts(s.shop_close || '20:00')}</select></label>
        </div>
        <div class="field"><span>Días que abre</span>
          <div class="chips day-chips">${DAY_ORDER.map((k) => `<button type="button" class="chip ${days.includes(+k) ? 'on' : ''}" data-day="${k}" aria-pressed="${days.includes(+k)}">${DOW[k]}</button>`).join('')}</div></div>
        <p class="field-note">Los barberos sin horario propio trabajan en este horario.${bs.length ? ` <button class="mini-link" type="button" data-team>Ver barberos</button>` : ''}</p>
      </div>
      <div class="card panel form">
        <div class="section-t">Barbería</div>
        <label class="field"><span>Nombre</span><input name="shop_name" value="${esc(s.shop_name)}" maxlength="80" required></label>
        <label class="field"><span>Frase de bienvenida</span><input name="tagline" value="${esc(s.tagline)}" maxlength="120"></label>
        <label class="field"><span>Dirección</span><input name="address" value="${esc(s.address)}" maxlength="160"></label>
        <label class="field"><span>Teléfono</span><input name="phone" type="tel" inputmode="tel" value="${esc(s.phone)}" maxlength="30"></label>
        <label class="field"><span>WhatsApp <small>(tus clientes podrán escribirte o pedir que los agendes)</small></span><input name="whatsapp" type="tel" inputmode="tel" value="${esc(s.whatsapp || '')}" maxlength="20" placeholder="10 dígitos"></label>
      </div>
      <div class="card panel form">
        <div class="section-t">Reservas</div>
        <div class="grid-2">
          <label class="field"><span>Corte</span><input name="default_duration" inputmode="numeric" maxlength="3" value="${esc(s.default_duration)}" autocomplete="off"></label>
          <label class="field"><span>Barba</span><input name="barba_duration" inputmode="numeric" maxlength="3" value="${esc(s.barba_duration || 20)}" autocomplete="off"></label>
        </div>
        <p class="field-note" style="margin-top:-6px">Tiempos generales. Cada barbero puede tener los suyos.</p>
        <label class="field"><span>Primer horario en línea</span><select name="min_notice">
          ${[15, 30, 45, 60].map((m) => opt(m, s.min_notice, `${m} min después de la hora actual`)).join('')}</select></label>
        <label class="field"><span>Avisarme de citas sin confirmar</span><select name="confirm_alert">
          ${opt(0, s.confirm_alert, 'No avisar')}${[15, 30, 45, 60].map((m) => opt(m, s.confirm_alert, `${m} min antes`)).join('')}</select></label>
        <label class="field"><span>Se puede reservar con</span><select name="days_ahead">
          ${[7, 14, 21, 30].map((dd) => opt(dd, s.days_ahead, `${dd} días de anticipación`)).join('')}</select></label>
        <label class="field"><span>Citas próximas por teléfono</span><select name="max_per_phone">
          ${[1, 2, 3, 5].map((m) => opt(m, s.max_per_phone, `${m} ${m === 1 ? 'cita' : 'citas'}`)).join('')}</select></label>
      </div>
      <div class="card panel form">
        <div class="section-t">Cualquier barbero</div>
        <label class="switch"><input type="checkbox" name="allow_any" value="1" ${s.allow_any === '1' ? 'checked' : ''}><i></i>El cliente puede elegir "Cualquier barbero"</label>
        <label class="field"><span>Cuando lo elige</span><select name="any_mode">
          ${opt('auto', s.any_mode === 'manual' ? 'manual' : 'auto', 'Asignarla sola (el que esté libre)')}${opt('manual', s.any_mode, 'Dejarla por asignar')}</select></label>
      </div>
      ${window.DEMO ? `<div class="card panel form">
        <div class="section-t">Demostración</div>
        <p class="field-note" style="margin:0">Los datos se guardan solo en este teléfono.</p>
        <button class="btn" type="button" data-reset>${icon('undo', 15)} Reiniciar datos de ejemplo</button>
      </div>` : ''}
      <div class="panel-foot">
        <button class="btn btn-ghost" type="button" data-logout>${icon('logout', 15)} Salir</button>
        <span class="spacer"></span>
        <button class="btn btn-primary" type="submit" data-save>Guardar ajustes</button>
      </div>
    </form>`;
    const f = $('#sForm');
    enhanceSelects(f);
    enhanceCombo(f.default_duration, DURS, 'min');
    enhanceCombo(f.barba_duration, [10, 15, 20, 25, 30], 'min');
    [f.default_duration, f.barba_duration].forEach((x) => x.addEventListener('input', () => { x.value = x.value.replace(/\D/g, ''); }));
    $('[data-team]', f)?.addEventListener('click', () => showSection('barbers'));
    $$('.day-chips .chip', f).forEach((c) => c.addEventListener('click', () => {
      c.classList.toggle('on');
      c.setAttribute('aria-pressed', String(c.classList.contains('on')));
    }));
    $('[data-reset]', f)?.addEventListener('click', async () => {
      if (!(await confirmDialog('Se borran tus cambios y vuelven las citas y barberos de ejemplo.', { title: '¿Reiniciar la demostración?', ok: 'Reiniciar', danger: true }))) return;
      await api('/api/admin/reset', { body: {} });
      location.reload();
    });
    $('[data-logout]', f).addEventListener('click', () => {
      const form = document.createElement('form');
      form.method = 'post';
      form.action = UI.BASE + '/admin/logout';
      form.innerHTML = `<input type="hidden" name="_csrf" value="${esc(UI.CSRF)}">`;
      document.body.appendChild(form);
      form.submit();
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(f));
      data.shop_days = $$('.day-chips .chip.on', f).map((c) => +c.dataset.day);
      if (!(+data.default_duration >= 5)) { f.default_duration.focus(); return toast('Escribe los minutos de un corte.', 'error'); }
      if (!(+data.barba_duration >= 5)) { f.barba_duration.focus(); return toast('Escribe los minutos de una barba.', 'error'); }
      if (!data.shop_days.length) return toast('Elige al menos un día que abra la barbería.', 'error');
      if (data.shop_close <= data.shop_open) return toast('La hora de cierre debe ser después de la apertura.', 'error');
      const btn = $('[data-save]', f);
      btn.disabled = true;
      try {
        const r = await api('/api/admin/settings', { body: data });
        state.settings = r.settings;
        $('#shopName').textContent = r.settings.shop_name;
        document.title = 'Agenda · ' + r.settings.shop_name;
        toast('Ajustes guardados');
        load({ silent: true });
      } catch (err) { toast(err.message, 'error', 5000); }
      btn.disabled = false;
    });
  }

  // =====================================================================
  //  Compartir: enlace y QR para reservar
  // =====================================================================
  function renderShare() {
    const url = BOOT.bookingUrl;
    const msg = `Agenda tu cita en ${state.settings.shop_name}: ${url}`;
    $('#shareBody').innerHTML = `<div class="enter share-grid">
      <div class="card panel form">
        <label class="field"><span>Enlace de reservas</span><input value="${esc(url)}" readonly data-link></label>
        <div class="row2">
          <button class="btn btn-primary" type="button" data-copy>${icon('copy', 15)} Copiar enlace</button>
          <a class="btn" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icon('message', 15)} Enviar por WhatsApp</a>
        </div>
        <a class="mini-link" href="${esc(url)}" target="_blank" rel="noopener">Ver la página como cliente</a>
      </div>
      <div class="card panel qr-card">
        <div class="qr" data-qr></div>
        <p>Imprímelo para el mostrador o el espejo. Al escanearlo se abre la página para agendar.</p>
        <button class="btn" type="button" data-dlqr>${icon('download', 15)} Descargar QR</button>
      </div></div>`;
    const box = $('[data-qr]');
    if (typeof window.qrcode !== 'function') { box.textContent = 'No se pudo crear el código QR.'; return; }
    const q = window.qrcode(0, 'M');
    q.addData(url);
    q.make();
    box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true, alt: 'Código QR para reservar' });
    $('[data-link]').addEventListener('focus', (e) => e.target.select());
    $('[data-copy]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); toast('Enlace copiado'); } catch { $('[data-link]').select(); toast('Selecciona y copia el enlace.', 'info'); }
    });
    $('[data-dlqr]').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = q.createDataURL(12, 4);
      a.download = 'qr-reservas.gif';
      a.click();
    });
  }

  // =====================================================================
  //  Navegación entre apartados
  // =====================================================================
  function showSection(name, after) {
    const cur = state.section;
    UI.closeDD();
    if (name === cur) { after?.(); return; }
    const outEl = $(`[data-section="${cur}"]`);
    const inEl = $(`[data-section="${name}"]`);
    const dir = SECTIONS.indexOf(name) > SECTIONS.indexOf(cur) ? 1 : -1;
    state.section = name;
    syncNav(cur, name);
    document.body.classList.toggle('in-agenda', name === 'agenda');
    $('#fab').classList.toggle('hide', !(name === 'home' || name === 'agenda'));
    const enter = () => {
      outEl.hidden = true;
      inEl.hidden = false;
      window.scrollTo({ top: 0 });
      if (name === 'barbers') showBarberList();
      if (name === 'settings') renderSettings();
      if (name === 'share') renderShare();
      if (name === 'agenda') {
        renderBoard();
        tick(true);
        state.scrolledFor = state.data?.date;
        requestAnimationFrame(() => scrollToNow(false));
      }
      after?.();
      if (!reduceMotion) inEl.animate([{ transform: `translateX(${dir * 28}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: EASE });
    };
    if (reduceMotion) { enter(); return; }
    outEl.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * 28}px)`, opacity: 0 }], { duration: 160, easing: EASE }).onfinish = enter;
  }
  function syncNav(from, to) {
    const group = $('#nav');
    // La cita cuelga del apartado desde donde se abrió
    const navOf = (s) => (s === 'appt' ? state.apptBack : s);
    const f = navOf(from), t = navOf(to);
    const fromEl = $(`[data-nav="${f}"]`, group), toEl = $(`[data-nav="${t}"]`, group);
    const small = (el) => el && el.classList.contains('nav-item');
    $('.nav-center').classList.toggle('on', t === 'agenda');
    if (f === t) return;
    if (small(fromEl) && small(toEl)) slidePill(group, fromEl, toEl);
    else {
      $$('.nav-item', group).forEach((x) => x.classList.remove('on'));
      if (small(toEl)) toEl.classList.add('on');
    }
  }
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nav]');
    if (b) showSection(b.dataset.nav, b.dataset.nav === 'barbers' && state.section === 'barbers' ? showBarberList : undefined);
  });
  $('#fab').addEventListener('click', () => openAppt(null));

  // ---------- Días, vista y fecha ----------
  function go(date) {
    if (!date || date === state.date) return;
    state.date = date;
    renderAgendaHead();
    load();
  }
  $('#prevWeek').addEventListener('click', () => go(addDays(state.date, -7)));
  $('#nextWeek').addEventListener('click', () => go(addDays(state.date, 7)));
  $('#days').addEventListener('click', (e) => {
    const b = e.target.closest('[data-date]');
    if (!b || b.dataset.date === state.date) return;
    const date = b.dataset.date;
    state.date = date;
    loadSeq++;
    const pending = api('/api/admin/day?date=' + date).catch((err) => { toast(err.message, 'error'); return null; });
    slidePill($('#days'), $('#days .pb-item.on'), b, async () => {
      const d = await pending;
      if (d && state.date === date) apply(d);
    });
  });
  $('#pickDate').addEventListener('click', (e) => {
    e.preventDefault();
    const inp = $('#datePicker');
    try { inp.showPicker(); } catch { inp.style.pointerEvents = 'auto'; inp.focus(); }
  });
  $('#datePicker').addEventListener('change', (e) => go(e.target.value));
  $('#views').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b || b.dataset.view === state.view || !state.data) return;
    slidePill($('#views'), $('#views .pb-item.on'), b, () => {
      state.view = b.dataset.view;
      localStorage.setItem('agenda.view', state.view);
      renderViews();
      renderBoard();
      tick(true);
      requestAnimationFrame(() => scrollToNow(false));
    });
  });
  $('#nowBtn').addEventListener('click', () => {
    const today = todayStr();
    if (state.date !== today) { state.scrolledFor = null; go(today); } else scrollToNow();
  });

  document.addEventListener('keydown', (e) => {
    if (UI.openCount > 0 || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key.toLowerCase() === 'n' && state.section !== 'appt') { e.preventDefault(); openAppt(null); }
    if (state.section !== 'agenda') return;
    if (e.key === 'ArrowLeft') go(addDays(state.date, -1));
    else if (e.key === 'ArrowRight') go(addDays(state.date, 1));
  });

  setInterval(() => tick(), 1000);
  setInterval(() => { if (!document.hidden && !state.drag && UI.openCount === 0 && state.section !== 'appt') load({ silent: true }); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state.section !== 'appt') load({ silent: true }); });

  renderAgendaHead();
  renderViews();
  load();
})();
