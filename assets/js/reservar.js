/* Reserva del cliente en pasos que se abren y se cierran:
   1 barbero → 2 fecha → 3 hora (o "cualquier hora") → 4 datos → Agendar → resumen. */
(() => {
  'use strict';
  const { icon, api, esc, toast, cap, BASE } = UI;
  const B = window.BOOK_BOOT;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const stage = $('#stage');
  const back = $('#backBtn');
  const STORE_ME = 'barberia.cliente';
  const STORE_CITAS = 'barberia.citas';
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const ph = (b) => (b.any ? icon('shuffle', 22) : b.photo ? `<img src="${esc(b.photo)}" alt="">` : esc(b.initials));

  let state = null;
  addEventListener('scroll', () => $('#appbar').classList.toggle('scrolled', scrollY > 4), { passive: true });
  renderUpcoming();
  back.addEventListener('click', () => {
    if (state?.step === 'done') { reset(); return; }
    if (B.home) location.href = B.home; else history.back();
  });
  if (!stage) return;

  const me = readJSON(STORE_ME, {});
  state = { step: 'book', open: 1, barber: null, date: null, slot: null, anyTime: false, days: {}, slots: {}, overview: {}, showDay: false, result: null };

  // ---------- Pasos ----------
  function renderBook() {
    stage.innerHTML = `<div class="steps-acc">
      ${stepHtml(1, 'Barbero')}${stepHtml(2, 'Fecha')}${stepHtml(3, 'Hora')}${stepHtml(4, 'Tus datos')}
    </div>`;
    fillBarbers();
    syncSteps();
  }
  const stepHtml = (n, label) => `<section class="stp" data-step="${n}">
      <button class="stp-head" type="button" data-head="${n}"><span class="stp-n">${n}</span>
        <span class="t"><small>${label}</small><b data-sum="${n}"></b></span>${icon('chevron-down', 18)}</button>
      <div class="stp-body"><div class="in"><div class="pad" data-body="${n}"></div></div></div></section>`;

  /** Abre un paso y cierra los demás (como un desplegable). */
  function syncSteps() {
    const done = { 1: !!state.barber, 2: !!state.date, 3: !!state.slot, 4: false };
    const reach = { 1: true, 2: done[1], 3: done[1] && done[2], 4: done[1] && done[2] && done[3] };
    for (const el of $$('.stp', stage)) {
      const n = +el.dataset.step;
      el.classList.toggle('open', state.open === n);
      el.classList.toggle('done', done[n] && state.open !== n);
      el.classList.toggle('locked', !reach[n]);
      const sum = $(`[data-sum="${n}"]`, el);
      sum.textContent = n === 1 ? (state.barber ? state.barber.name : 'Elige a tu barbero')
        : n === 2 ? (state.date ? dayLabel(state.date) : 'Elige el día')
        : n === 3 ? (state.slot ? (state.anyTime ? `Lo antes posible · ${state.slot.label}` : state.slot.label) : 'Elige la hora')
        : 'Nombre y teléfono';
    }
  }
  function openStep(n) {
    state.open = n;
    syncSteps();
    const el = $(`.stp[data-step="${n}"]`, stage);
    setTimeout(() => {
      const top = el.getBoundingClientRect().top + scrollY - 64;
      if (Math.abs(top - scrollY) > 40) window.scrollTo({ top, behavior: 'smooth' });
    }, 180);
  }
  stage.addEventListener('click', (e) => {
    const h = e.target.closest('[data-head]');
    if (h) {
      const n = +h.dataset.head;
      if (h.closest('.stp').classList.contains('locked')) return;
      openStep(state.open === n ? 0 : n);
    }
  });
  const dayLabel = (date) => {
    const d = state.days[state.barber?.id]?.find((x) => x.date === date);
    return d ? `${d.dow === 'Hoy' || d.dow === 'Mañana' ? d.dow + ' · ' : ''}${cap(d.long)}` : date;
  };

  // ---------- 1. Barbero ----------
  function fillBarbers() {
    $('[data-body="1"]').innerHTML = `<div class="opts">${B.barbers.map((b) => `
      <button class="opt ${b.any ? 'any' : ''} ${state.barber?.id === b.id ? 'on' : ''}" type="button" data-barber="${b.id}">
        <span class="ph">${ph(b)}</span>
        <span class="t"><b>${esc(b.name)}</b><small>${esc(b.specialty || 'Barbero')} · ${b.duration} min</small></span>
        <span class="r">${b.next ? `<small>Próximo</small><b>${esc(b.next.label.replace(' · ', ' '))}</b>` : 'Sin horarios'}</span>
      </button>`).join('')}</div>`;
  }
  stage.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-barber]');
    if (!o) return;
    const b = B.barbers.find((x) => x.id === +o.dataset.barber);
    if (state.barber?.id !== b.id) { state.slot = null; state.anyTime = false; }
    state.barber = b;
    $$('[data-barber]', stage).forEach((x) => x.classList.toggle('on', x === o));
    await loadDays();
    openStep(2);
  });

  // ---------- 2. Fecha ----------
  async function loadDays() {
    const b = state.barber;
    const box = $('[data-body="2"]');
    if (!state.days[b.id]) {
      box.innerHTML = `<div class="opts">${'<div class="skel" style="height:66px"></div>'.repeat(4)}</div>`;
      try { state.days[b.id] = (await api('/api/days?barber=' + b.id)).days; } catch (err) { box.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
    }
    const days = state.days[b.id];
    if (state.date && !days.some((d) => d.date === state.date && d.count > 0)) { state.date = null; state.slot = null; }
    box.innerHTML = `<div class="opts">${days.map((d) => {
      const sub = d.off ? 'Cerrado' : d.count === 0 ? 'Lleno' : `${d.count} ${d.count === 1 ? 'libre' : 'libres'}`;
      return `<button class="opt day ${state.date === d.date ? 'on' : ''}" type="button" data-date="${d.date}" ${d.count ? '' : 'disabled'}>
        <span class="ph"><small>${esc(d.dshort)}</small><b>${d.day}</b></span>
        <span class="t"><b>${d.dow === 'Hoy' || d.dow === 'Mañana' ? esc(d.dow) : esc(cap(d.long.split(' ')[0]))}</b><small>${esc(cap(d.long))}</small></span>
        <span class="r">${sub}</span></button>`;
    }).join('')}</div>`;
    syncSteps();
  }
  stage.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-date]');
    if (!o || o.disabled) return;
    if (state.date !== o.dataset.date) { state.slot = null; state.anyTime = false; }
    state.date = o.dataset.date;
    $$('[data-date]', stage).forEach((x) => x.classList.toggle('on', x === o));
    loadSlots();
    openStep(3);
  });

  // ---------- 3. Hora ----------
  async function loadSlots() {
    const b = state.barber, date = state.date;
    const box = $('[data-body="3"]');
    const key = b.id + '|' + date;
    if (!state.slots[key]) {
      box.innerHTML = `<div class="slots">${'<div class="skel"></div>'.repeat(8)}</div>`;
      try { state.slots[key] = (await api(`/api/slots?barber=${b.id}&date=${date}`)).slots; } catch (err) { box.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
    }
    if (state.barber !== b || state.date !== date) return;
    const slots = state.slots[key];
    const firstFree = slots.find((s) => s.free);
    const short = (s) => s.label.replace(/ (am|pm)$/, '');
    const groups = [['Mañana', (m) => m < 720], ['Tarde', (m) => m >= 720 && m < 1080], ['Noche', (m) => m >= 1080]];
    box.innerHTML = firstFree ? `
      <button class="opt any ${state.anyTime ? 'on' : ''}" type="button" data-anytime>
        <span class="ph">${icon('clock', 22)}</span>
        <span class="t"><b>Cualquier hora</b><small>Lo antes posible${b.any ? ' con quien esté libre' : ''}</small></span>
        <span class="r"><small>Desde</small><b>${esc(firstFree.label)}</b></span></button>
      ${groups.map(([name, fn]) => {
        const list = slots.filter((s) => fn(s.min));
        return list.length ? `<div class="slot-group"><h3>${name}</h3><div class="slots">${list.map((s) =>
          `<button class="slot ${!state.anyTime && state.slot?.time === s.time ? 'on' : ''}" type="button" data-time="${s.time}" ${s.free ? '' : 'disabled aria-label="' + s.label + ' ocupado"'}>${short(s)}</button>`).join('')}</div></div>` : '';
      }).join('')}
      <p style="margin:14px 0 0"><button class="mini-link" type="button" data-dayview>${state.showDay ? 'Ocultar agenda del día' : 'Ver agenda del día'}</button></p>
      <div data-dv ${state.showDay ? '' : 'hidden'}></div>`
      : `<div class="slot-empty">${icon('calendar', 22)}<span>Ya no quedan horarios este día.</span></div>`;
    if (state.showDay) renderDayView();
    syncSteps();
  }
  const pickSlot = (slot, anyTime) => {
    state.slot = slot;
    state.anyTime = anyTime;
    $$('.slot', stage).forEach((x) => x.classList.toggle('on', !anyTime && x.dataset.time === slot.time));
    $('[data-anytime]', stage)?.classList.toggle('on', anyTime);
    fillData();
    openStep(4);
  };
  stage.addEventListener('click', (e) => {
    const key = state.barber && state.barber.id + '|' + state.date;
    if (e.target.closest('[data-anytime]')) return pickSlot(state.slots[key].find((s) => s.free), true);
    const t = e.target.closest('[data-time]');
    if (t && !t.disabled) return pickSlot(state.slots[key].find((s) => s.time === t.dataset.time), false);
    if (e.target.closest('[data-dayview]')) {
      state.showDay = !state.showDay;
      e.target.closest('[data-dayview]').textContent = state.showDay ? 'Ocultar agenda del día' : 'Ver agenda del día';
      $('[data-dv]', stage).hidden = !state.showDay;
      if (state.showDay) renderDayView();
    }
  });

  async function renderDayView() {
    const date = state.date;
    const box = $('[data-dv]', stage);
    if (!box) return;
    if (!state.overview[date]) {
      box.innerHTML = '<div class="dayview"><div class="skel" style="height:80px"></div></div>';
      try { state.overview[date] = await api('/api/day?date=' + date); } catch (err) { box.innerHTML = `<p class="muted">${esc(err.message)}</p>`; return; }
    }
    if (state.date !== date) return;
    const o = state.overview[date];
    const [rs, re] = o.range;
    const pct = (m) => ((Math.min(Math.max(m, rs), re) - rs) / (re - rs)) * 100;
    let hours = '';
    for (let h = Math.ceil(rs / 60); h * 60 <= re; h += 2) hours += `<span style="left:${pct(h * 60)}%">${h % 12 || 12}${h < 12 ? 'am' : 'pm'}</span>`;
    box.innerHTML = `<div class="dayview"><div class="dv-hours">${hours}</div>${o.rows.map((r) => {
      let t = '';
      if (!r.window) t += '<i class="off" style="left:0;width:100%"></i>';
      else {
        if (r.window[0] > rs) t += `<i class="off" style="left:0;width:${pct(r.window[0])}%"></i>`;
        if (r.window[1] < re) t += `<i class="off" style="left:${pct(r.window[1])}%;right:0"></i>`;
        if (r.break) t += `<i class="off" style="left:${pct(r.break[0])}%;width:${pct(r.break[1]) - pct(r.break[0])}%"></i>`;
      }
      r.busy.forEach(([s, e]) => { t += `<i class="busy" style="left:${pct(s)}%;width:${Math.max(pct(e) - pct(s), 1)}%"></i>`; });
      if (o.now !== null && o.now >= rs && o.now <= re) t += `<i class="now" style="left:${pct(o.now)}%"></i>`;
      return `<div class="dv-row ${state.barber.id === r.id ? 'on' : ''}"><span class="nm">${UI.avatar(r, 'xs')}<span>${esc(r.name.split(' ')[0])}</span></span><span class="dv-track">${t}</span></div>`;
    }).join('')}
      <div class="dv-legend"><span><i style="background:var(--text)"></i>Ocupado</span><span><i style="background:var(--bg);border:1px solid var(--border)"></i>Libre</span></div></div>`;
  }

  // ---------- 4. Datos y Agendar ----------
  function fillData() {
    const box = $('[data-body="4"]');
    const keep = box.querySelector('form');
    const vals = keep ? { name: keep.name.value, phone: keep.phone.value, notes: keep.notes.value } : { name: me.name || '', phone: me.phone || '', notes: '' };
    const d = state.days[state.barber.id]?.find((x) => x.date === state.date);
    const when = `${d ? (d.dow === 'Hoy' || d.dow === 'Mañana' ? d.dow : `${d.dshort} ${d.day} ${d.month}`) : ''} · ${state.slot.label}`;
    box.innerHTML = `<form class="form" id="bookForm" novalidate>
      <label class="field"><span>Nombre</span><input name="name" autocomplete="name" maxlength="80" value="${esc(vals.name)}" placeholder="Nombre y apellido"></label>
      <label class="field"><span>Teléfono (WhatsApp)</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${esc(vals.phone)}" placeholder="10 dígitos"></label>
      <label class="field"><span>Nota <small>(opcional)</small></span><input name="notes" maxlength="300" value="${esc(vals.notes)}" placeholder="Ej. corte y barba"></label>
      <div class="hp" aria-hidden="true"><label>Empresa <input name="empresa" tabindex="-1" autocomplete="off"></label></div>
      <button class="btn btn-primary btn-lg btn-block book-cta" type="submit">Agendar · ${esc(when)}</button>
    </form>`;
    const f = $('#bookForm');
    f.addEventListener('submit', submit);
    if (!vals.name) setTimeout(() => f.name.focus({ preventScroll: true }), 400);
  }

  async function submit(e) {
    e.preventDefault();
    const f = e.target;
    const b = state.barber;
    const name = f.name.value.trim();
    const phone = f.phone.value.replace(/\D/g, '');
    if (name.length < 2) { f.name.focus(); return toast('Escribe tu nombre.', 'error'); }
    if (phone.length < 8) { f.phone.focus(); return toast('Escribe tu teléfono a 10 dígitos.', 'error'); }
    const btn = $('button[type=submit]', f);
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Agendando…';
    try {
      const r = await api('/api/book', { body: { barber_id: b.id, date: state.date, time: state.slot.time, name, phone, notes: f.notes.value.trim(), empresa: f.empresa.value } });
      localStorage.setItem(STORE_ME, JSON.stringify({ name, phone: f.phone.value.trim() }));
      const citas = readJSON(STORE_CITAS, []).filter((c) => new Date(c.end) > new Date()).slice(-4);
      citas.push({ code: r.code, url: r.manage_url, end: r.end, start: r.start, label: `${cap(r.date_label)} · ${r.time_label.split(' – ')[0]}`, barber: r.barber?.name || 'Por asignar' });
      localStorage.setItem(STORE_CITAS, JSON.stringify(citas));
      state.result = r;
      state.step = 'done';
      renderDone();
      window.scrollTo({ top: 0 });
    } catch (err) {
      toast(err.message, 'error', 5500);
      btn.disabled = false;
      btn.textContent = label;
      if (/ocup/i.test(err.message)) {
        delete state.slots[b.id + '|' + state.date];
        delete state.days[b.id];
        state.slot = null;
        await loadDays();
        loadSlots();
        openStep(3);
      }
    }
  }

  // ---------- Resumen de la cita ----------
  function renderDone() {
    const r = state.result;
    $('#barTitle').textContent = 'Cita agendada';
    renderUpcoming(true);
    const firstName = (readJSON(STORE_ME, {}).name || '').split(' ')[0];
    const num = (r.barber?.whatsapp) || B.whatsapp;
    const text = `Hola, agendé una cita${r.barber ? ' con ' + r.barber.name : ''} el ${r.date_label} a las ${r.time_label.split(' – ')[0]}. Mi código es ${r.code}.`;
    stage.innerHTML = `<section class="done">
      <svg class="check-anim" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="42"/><path d="M27 43l10 10 20-21"/></svg>
      <h2>¡Listo${firstName ? ', ' + esc(firstName) : ''}!</h2>
      <p>${r.pending ? 'Tu horario quedó apartado; el equipo te asigna barbero.' : 'Tu cita quedó agendada. Te escribiremos para confirmarla.'}</p>
      <div class="ticket">
        <div class="row"><span>Barbero</span><b>${esc(r.barber?.name || 'Por asignar')}</b></div>
        <div class="row"><span>Día</span><b>${esc(cap(r.date_label))}</b></div>
        <div class="row"><span>Hora</span><b class="tnum">${esc(r.time_label)}</b></div>
        ${B.address ? `<div class="row"><span>Dónde</span><b>${esc(B.address)}</b></div>` : ''}
        <div class="row"><span>Código</span><b class="code">${esc(r.code)}</b></div>
      </div>
      <div class="done-actions">
        ${num ? `<a class="btn btn-primary" href="https://wa.me/${esc(num)}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${icon('message')} Escribir por WhatsApp</a>` : ''}
        <button class="btn" type="button" data-ics>${icon('calendar-plus')} Calendario</button>
        <a class="btn" href="${esc(r.manage_url)}">Ver mi cita</a>
      </div>
      <button class="mini-link" type="button" data-again style="margin-top:12px">Agendar otra cita</button>
    </section>`;
    $('[data-ics]', stage).addEventListener('click', () => downloadIcs(r));
    $('[data-again]', stage).addEventListener('click', reset);
  }

  function reset() {
    state = { ...state, step: 'book', open: 1, barber: null, date: null, slot: null, anyTime: false, days: {}, slots: {}, overview: {}, result: null };
    $('#barTitle').textContent = 'Reservar cita';
    renderUpcoming();
    renderBook();
  }

  function downloadIcs(r) {
    const t = (s) => s.replace(/[-:]/g, '');
    const x = (s) => String(s).replace(/([,;\\])/g, '\\$1');
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Barberia//Agenda//ES', 'BEGIN:VEVENT',
      `UID:${r.code}@barberia`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART:${t(r.start)}`, `DTEND:${t(r.end)}`, `SUMMARY:${x(B.shop + (r.barber ? ' · ' + r.barber.name : ''))}`,
      B.address ? `LOCATION:${x(B.address)}` : '', `DESCRIPTION:${x('Código ' + r.code + ' · ' + r.manage_url)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${x('Cita en ' + B.shop)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
    ].filter(Boolean);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'mi-cita.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function renderUpcoming(hide = false) {
    const box = $('#upcoming');
    if (!box) return;
    const c = readJSON(STORE_CITAS, []).filter((x) => new Date(x.end) > new Date()).sort((a, b) => a.start.localeCompare(b.start))[0];
    box.innerHTML = c && !hide ? `<div class="upcoming"><div class="t"><b>Tu próxima cita</b><span>${esc(c.label)} · ${esc(c.barber)}</span></div>
      <a class="btn btn-sm" href="${esc(c.url || BASE + '/cita/' + c.code)}">Ver</a></div>` : '';
  }

  renderBook();
})();
