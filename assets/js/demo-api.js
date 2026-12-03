/* Versión de demostración para GitHub Pages (sin PHP ni MySQL).
   Responde las mismas rutas /api/... que el servidor real, pero guarda los
   datos en este navegador (localStorage). La lógica es la misma que la de
   app/lib/agenda.php y app/handlers.php. */
(() => {
  'use strict';
  const KEY = 'barberia.demo.v8'; // v8: varios servicios por cita y cejas
  const STEP = 15;
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const today = () => ymd(new Date());
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const DIAS_C = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MESES_C = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fechaLarga = (s) => { const d = parse(s); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };
  const minLabel = (m) => { m = Math.floor(m); const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'am' : 'pm'}`; };
  const minHm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const hmMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const validHm = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const diaRel = (s) => {
    if (s === today()) return 'Hoy';
    if (s === addDays(today(), 1)) return 'Mañana';
    const d = parse(s);
    return `${DIAS_C[d.getDay()]} ${d.getDate()} ${MESES_C[d.getMonth()]}`;
  };
  const initials = (n) => String(n).trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  const digits = (s) => String(s || '').replace(/\D+/g, '').slice(0, 15);
  const fail = (msg, status = 422) => { const e = new Error(msg); e.status = status; throw e; };
  const COLORS = ['#a1a1aa', '#8a9bb0', '#93a898', '#b3a38c', '#a596ad', '#b59292', '#8aa6a6', '#d4d4d8'];
  // El cliente puede elegir varios: se guardan juntos, p. ej. "corte,barba,cejas"
  const SERVICES = { corte: 'Corte', barba: 'Barba', cejas: 'Cejas' };
  const svcList = (s) => {
    if (s === 'ambos') return ['corte', 'barba'];
    const parts = String(s || '').split(',').map((x) => x.trim());
    const out = Object.keys(SERVICES).filter((k) => parts.includes(k));
    return out.length ? out : ['corte'];
  };
  const validSvc = (s) => svcList(s).join(',');
  const svcLabel = (s) => { const n = svcList(s).map((k) => SERVICES[k].toLowerCase()); const last = n.pop(); const t = n.length ? `${n.join(', ')} y ${last}` : last; return t[0].toUpperCase() + t.slice(1); };

  // ---------- Datos ----------
  function schedule(start, end) {
    const s = {};
    for (let k = 0; k < 7; k++) s[k] = { on: k !== 0, start, end };
    return s;
  }
  function seed() {
    const t = today(), t1 = addDays(t, 1), t2 = addDays(t, 2);
    const db = {
      settings: {
        shop_name: 'Barbería Obregón', tagline: 'Tu corte, a tu hora.', phone: '6621234567', address: 'C. González 360, Centro, 84000 Heroica Nogales, Son.', whatsapp: '6621234567', hero_image: '', maps_url: 'https://share.google/2cvv5pG9YvTnHGfno', maps_coords: '31.325671294263078, -110.94613798196413',
        whatsapp_cc: '52', default_duration: '30', barba_duration: '20', cejas_duration: '5', shop_open: '10:00', shop_close: '20:00', shop_days: '1,2,3,4,5,6',
        days_ahead: '14', min_notice: '30', max_per_phone: '2',
        confirm_alert: '30', allow_any: '1', any_mode: 'auto',
      },
      barbers: [
        { id: 1, name: 'Luis Hernández', specialty: 'Fades y diseños', whatsapp: '', photo: 'uploads/luis.webp', color: '#a1a1aa', duration_min: null, dur_corte: 30, dur_barba: 20, dur_cejas: 5, schedule: null, break_start: '14:00', break_end: '15:00', active: true, archived: false, sort: 1 },
        { id: 2, name: 'Carlos Méndez', specialty: 'Barba y toalla caliente', whatsapp: '', photo: 'uploads/carlos.webp', color: '#8a9bb0', duration_min: null, dur_corte: 35, dur_barba: 20, dur_cejas: 5, schedule: null, break_start: '15:00', break_end: '16:00', active: true, archived: false, sort: 2 },
        { id: 3, name: 'Diego Ramírez', specialty: 'Cortes clásicos', whatsapp: '', photo: 'uploads/diego.webp', color: '#a596ad', duration_min: null, dur_corte: 30, dur_barba: 15, dur_cejas: 5, schedule: null, break_start: null, break_end: null, active: true, archived: false, sort: 3 },
      ],
      appts: [],
      nextId: 1,
    };
    const now = nowMin();
    // [día, barbero (0 = por asignar), hora, servicio, cliente, teléfono, nota, origen, tipo]
    const plan = [
      [t, 1, '10:00', 'corte', 'Juan Pérez', '5512345678', 'Degradado bajo', 'admin'],
      [t, 1, '10:30', 'corte', 'Mario López', '5511112222', '', 'cliente'],
      [t, 1, '11:15', 'corte', 'Pedro Gómez', '', '', 'admin'],
      [t, 1, '12:30', 'corte,barba', 'Andrés Ruiz', '5533334444', 'Dejar largo arriba', 'cliente'],
      [t, 1, '16:00', 'corte,barba', 'Roberto Silva', '5555556666', '', 'admin'],
      [t, 1, '17:15', 'corte', 'Óscar Torres', '5544445555', '', 'cliente'],
      [t, 2, '10:30', 'corte', 'Fernando Díaz', '5566667777', '', 'admin'],
      [t, 2, '11:45', 'corte,barba', 'Iván Castro', '5577778888', 'Toalla caliente', 'admin'],
      [t, 2, '13:00', 'corte', 'Emilio Vargas', '5588889999', '', 'cliente'],
      [t, 2, '16:30', 'corte,barba', 'Saúl Reyes', '5501010101', '', 'admin'],
      [t, 2, '18:00', 'barba', 'Pablo Ríos', '5502020202', '', 'cliente'],
      [t, 3, '10:00', 60, '', '', 'Junta con proveedor', 'admin', 'bloqueo'],
      [t, 3, '12:15', 'corte', 'Raúl Ortiz', '5512121212', 'Diseño en la nuca', 'admin'],
      [t, 3, '14:00', 'barba', 'Tomás Lara', '5534343434', '', 'cliente'],
      [t, 3, '18:00', 'corte,barba', 'Hugo Morales', '5599990000', '', 'admin'],
      [t, 0, '17:00', 'corte', 'Kevin Soto', '5511223344', '', 'cliente'],
      [t1, 1, '11:00', 'corte', 'Luis Mora', '5523232323', '', 'cliente'],
      [t1, 2, '12:00', 'corte,barba', 'Carlos Paz', '5545454545', '', 'admin'],
      [t1, 0, '13:00', 'corte', 'Jorge Lima', '5567676767', '', 'cliente'],
      [t1, 3, '16:30', 'corte', 'Abel Núñez', '5578787878', 'Fade alto', 'cliente'],
      [t2, 3, '15:00', 'barba', 'Iker Soto', '5556565656', '', 'admin'],
      [t1, 2, '16:00', 'corte,cejas', 'Cliente de prueba', '6311234567', 'Cita de prueba para Consultar cita', 'cliente'],
    ];
    DB = db; // serviceDur usa los ajustes de esta base nueva
    for (const [date, barber, hm, svc, name, phone, notes, source, kind = 'cita'] of plan) {
      const start = hmMin(hm);
      const b = db.barbers.find((x) => x.id === barber) || {};
      const dur = kind === 'bloqueo' ? svc : serviceDur(b, svc);
      const past = date === t && start + dur <= now;
      const status = past && kind === 'cita' ? (name === 'Pedro Gómez' ? 'no_asistio' : 'completada') : 'confirmada';
      db.appts.push({
        id: db.nextId++, barber_id: barber || null, kind, service: kind === 'cita' ? svc : null, client_name: name, client_phone: phone, notes, date, start, end: start + dur,
        status, source, code: newCode(db), created: Date.now() - 86400000, confirmed: source === 'admin' || past, confirm_sent: false,
      });
    }
    return db;
  }
  function newCode(db) {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c;
    do { c = Array.from({ length: 8 }, () => abc[Math.floor(Math.random() * abc.length)]).join(''); } while (db.appts.some((a) => a.code === c));
    return c;
  }
  let DB;
  const S = () => DB.settings;
  try { DB = JSON.parse(localStorage.getItem(KEY)); } catch { DB = null; }
  if (!DB || !DB.barbers) { DB = seed(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch { /* sin espacio */ } };
  save();

  // ---------- Lógica (igual que el servidor) ----------
  /** Minutos que aparta la cita con ese barbero (la suma de los servicios elegidos). */
  function serviceDur(b, svc) {
    const unit = {
      corte: +b.dur_corte || +b.duration_min || Math.max(5, +S().default_duration || 30),
      barba: +b.dur_barba || Math.max(5, +S().barba_duration || 20),
      cejas: +b.dur_cejas || Math.max(5, +S().cejas_duration || 5),
    };
    return svcList(svc).reduce((t, k) => t + unit[k], 0);
  }
  const durs = (b) => ({ corte: serviceDur(b, 'corte'), barba: serviceDur(b, 'barba'), cejas: serviceDur(b, 'cejas') });
  const duration = (b) => serviceDur(b, 'corte');
  /** Horario de la barbería (Ajustes): lo usan los barberos sin horario propio. */
  function shopSchedule() {
    const days = String(S().shop_days || '').split(',').filter(Boolean).map(Number);
    const s = {};
    for (let k = 0; k < 7; k++) s[k] = { on: days.includes(k), start: S().shop_open || '10:00', end: S().shop_close || '20:00' };
    return s;
  }
  function win(b, date) {
    const d = (b.schedule || shopSchedule())[String(parse(date).getDay())];
    if (!d || !d.on) return null;
    const s = hmMin(d.start), e = hmMin(d.end);
    return e > s ? [s, e] : null;
  }
  const brk = (b) => (validHm(b.break_start) && validHm(b.break_end) && hmMin(b.break_end) > hmMin(b.break_start) ? [hmMin(b.break_start), hmMin(b.break_end)] : null);
  const activeBarbers = () => DB.barbers.filter((b) => b.active && !b.archived).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const dayAppts = (date, barberId, withCancelled = false) => DB.appts
    .filter((a) => a.date === date && (barberId === undefined || (a.barber_id || 0) === barberId) && (withCancelled || a.status !== 'cancelada'))
    .sort((a, b) => a.start - b.start || a.id - b.id);
  function busy(b, date) {
    const out = dayAppts(date, b.id).map((a) => [a.start, a.end]);
    const br = brk(b);
    if (br) out.push(br);
    return out.sort((x, y) => x[0] - y[0]);
  }
  function daySlots(b, date, svc = 'corte') {
    const t0 = today();
    if (date < t0) return [];
    const w = win(b, date);
    if (!w) return [];
    const dur = serviceDur(b, svc), bz = busy(b, date), br = brk(b);
    const cutoff = date === t0 ? nowMin() + (+S().min_notice || 0) : -1;
    const out = [];
    for (let t = Math.ceil(w[0] / STEP) * STEP; t + dur <= w[1]; t += STEP) {
      if (t < cutoff) continue;
      const hit = bz.find((r) => r[0] < t + dur && r[1] > t);
      if (!hit) out.push({ min: t, free: true });
      else if (!(br && hit[0] === br[0] && hit[1] === br[1])) out.push({ min: t, free: false });
    }
    return out;
  }
  const available = (b, date, svc = 'corte') => daySlots(b, date, svc).filter((s) => s.free).map((s) => s.min);
  function freeAt(b, date, t, dur, bz) {
    const w = win(b, date);
    if (!w || t < w[0] || t + dur > w[1]) return false;
    return !(bz || busy(b, date)).some((r) => r[0] < t + dur && r[1] > t);
  }
  const unassignedRanges = (date) => DB.appts.filter((a) => !a.barber_id && a.date === date && a.status !== 'cancelada').map((a) => [a.start, a.end]);
  function anySlots(date, barbers = activeBarbers(), svc = 'corte') {
    if (!barbers.length) return [];
    const dur = Math.max(5, +S().default_duration || 30);
    const bz = {}, cands = new Set();
    for (const b of barbers) { bz[b.id] = busy(b, date); daySlots(b, date, svc).forEach((s) => s.free && cands.add(s.min)); }
    const un = unassignedRanges(date);
    const out = [];
    let last = -1000;
    for (const t of [...cands].sort((a, b) => a - b)) {
      if (t - last < 15) continue;
      let free = barbers.filter((b) => freeAt(b, date, t, serviceDur(b, svc), bz[b.id])).length;
      free -= un.filter((r) => r[0] < t + dur && r[1] > t).length;
      if (free > 0) { out.push({ min: t, free: true }); last = t; }
    }
    return out;
  }
  const citasCount = (barberId, date) => DB.appts.filter((a) => a.barber_id === barberId && a.kind === 'cita' && a.status !== 'cancelada' && a.date === date).length;
  function leastBusy(date, t, barbers, svc = 'corte') {
    let best = null, n = Infinity;
    for (const b of barbers) {
      if (!freeAt(b, date, t, serviceDur(b, svc))) continue;
      const c = citasCount(b.id, date);
      if (c < n) { best = b; n = c; }
    }
    return best;
  }
  const bookingDates = () => Array.from({ length: Math.max(1, Math.min(60, +S().days_ahead || 14)) }, (_, i) => addDays(today(), i));
  function nextAvail(b) {
    for (const d of bookingDates()) {
      const s = b ? available(b, d) : anySlots(d).map((x) => x.min);
      if (s.length) return { date: d, time: minHm(s[0]), label: `${diaRel(d)} · ${minLabel(s[0])}` };
    }
    return null;
  }
  const waNum = (n) => { const d = digits(n); return d ? (d.length === 10 ? (S().whatsapp_cc || '52') + d : d) : null; };
  const barberPublic = (b) => ({ id: b.id, name: b.name, specialty: b.specialty, photo: b.photo || null, color: b.color, initials: initials(b.name), duration: duration(b), durations: durs(b), whatsapp: waNum(b.whatsapp) });
  const barberAdmin = (b) => ({ ...barberPublic(b), duration_min: b.duration_min || null, dur_corte: serviceDur(b, 'corte'), dur_barba: serviceDur(b, 'barba'), dur_cejas: serviceDur(b, 'cejas'), whatsapp_raw: b.whatsapp || '', own_schedule: !!b.schedule, schedule: b.schedule || shopSchedule(), break_start: b.break_start, break_end: b.break_end, active: !!b.active, sort: b.sort });
  const anyBarber = () => ({
    id: 0, any: true, name: 'Cualquier barbero', photo: null, color: '#18181b', initials: '',
    specialty: S().any_mode === 'manual' ? 'El equipo te acomoda en el horario que elijas' : 'Te atiende el primero que esté libre',
    duration: serviceDur({}, 'corte'), durations: durs({}), whatsapp: waNum(S().whatsapp),
  });
  const apptJson = (a) => ({
    id: a.id, barber_id: a.barber_id || 0, kind: a.kind, service: a.service || null, name: a.client_name, phone: a.client_phone, notes: a.notes, status: a.status,
    source: a.source, code: a.code, confirmed: !!a.confirmed, confirm_sent: !!a.confirm_sent, date: a.date, start_min: a.start, end_min: a.end, duration: a.end - a.start,
  });
  const barberName = (id) => DB.barbers.find((b) => b.id === id)?.name ?? null;

  function weekOcc(date) {
    const d = parse(date);
    const mon = addDays(date, -((d.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const ds = addDays(mon, i);
      let avail = 0;
      for (const b of activeBarbers()) {
        const w = win(b, ds);
        if (!w) continue;
        avail += w[1] - w[0];
        const br = brk(b);
        if (br) avail -= Math.max(0, Math.min(br[1], w[1]) - Math.max(br[0], w[0]));
      }
      const booked = DB.appts.filter((a) => a.date === ds && a.kind === 'cita' && a.status !== 'cancelada').reduce((s, a) => s + a.end - a.start, 0);
      return { date: ds, occ: avail ? Math.min(100, Math.round((booked / avail) * 100)) : 0, off: avail === 0 };
    });
  }

  function inbox() {
    const t0 = today(), n = nowMin();
    const minsLeft = (a) => (parse(a.date) - parse(t0)) / 60000 + a.start - n;
    const card = (a) => ({ ...apptJson(a), barber_name: barberName(a.barber_id), day_label: diaRel(a.date), date_long: fechaLarga(a.date), time_label: minLabel(a.start), mins_left: Math.floor(minsLeft(a)) });
    const upcoming = (a) => a.date > t0 || (a.date === t0 && a.end > n);
    const sorted = [...DB.appts].sort((x, y) => (x.date + pad(x.start).padStart(4, '0')).localeCompare(y.date + pad(y.start).padStart(4, '0')));
    const unassigned = sorted.filter((a) => !a.barber_id && a.kind === 'cita' && a.status === 'confirmada' && upcoming(a)).slice(0, 20).map((a) => {
      const c = card(a);
      c.free = activeBarbers().filter((b) => freeAt(b, a.date, a.start, duration(b)))
        .map((b) => ({ ...barberPublic(b), count: citasCount(b.id, a.date) })).sort((x, y) => x.count - y.count);
      return c;
    });
    const unconfirmed = sorted.filter((a) => a.kind === 'cita' && a.status === 'confirmada' && !a.confirmed && minsLeft(a) >= -15).slice(0, 30).map(card);
    const next = sorted.filter((a) => a.date === t0 && a.kind === 'cita' && a.status === 'confirmada' && a.end > n).slice(0, 8).map(card);
    return { unassigned, unconfirmed, next, now_ts: Math.floor(Date.now() / 1000) };
  }

  function adminDay(date) {
    const appts = dayAppts(date);
    const withAppt = new Set(appts.map((a) => a.barber_id || 0));
    const rows = [], starts = [], ends = [];
    for (const b of [...DB.barbers].sort((a, b) => a.sort - b.sort || a.id - b.id)) {
      if (!((b.active && !b.archived) || withAppt.has(b.id))) continue;
      const w = win(b, date);
      if (w) { starts.push(w[0]); ends.push(w[1]); }
      rows.push({ ...barberAdmin(b), window: w, break: brk(b), hidden: !b.active });
    }
    if (appts.some((a) => !a.barber_id)) {
      rows.unshift({ id: 0, unassigned: true, name: 'Por asignar', specialty: '', photo: null, color: '#a1a1aa', initials: '', duration: +S().default_duration, window: null, break: null, hidden: false, active: true });
    }
    const list = appts.map((a) => { starts.push(a.start); ends.push(a.end); return apptJson(a); });
    let rs = starts.length ? Math.floor(Math.min(...starts) / 60) * 60 : 540;
    let re = ends.length ? Math.ceil(Math.max(...ends) / 60) * 60 : 1200;
    if (re - rs < 240) re = Math.min(1440, rs + 240);
    const recent = DB.appts.filter((a) => a.source === 'cliente' && Date.now() - a.created < 15 * 60000).sort((a, b) => b.id - a.id).slice(0, 10)
      .map((a) => ({ id: a.id, name: a.client_name, barber: barberName(a.barber_id) ?? 'cualquier barbero (por asignar)', when: `${diaRel(a.date)} ${minLabel(a.start)}` }));
    return {
      ok: true, date, label: fechaLarga(date), range: [rs, re], rows,
      barbers: DB.barbers.filter((b) => !b.archived).sort((a, b) => a.sort - b.sort || a.id - b.id).map(barberAdmin),
      appointments: list, cancelled: DB.appts.filter((a) => a.date === date && a.status === 'cancelada').length,
      recent, last_id: DB.nextId - 1, now: { date: today(), min: nowMin() }, default_duration: +S().default_duration, week: weekOcc(date), inbox: inbox(),
    };
  }

  const fileToDataUrl = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

  // ---------- Rutas ----------
  async function route(method, path, q, body) {
    const get = (k) => (body instanceof FormData ? body.get(k) : body?.[k]);
    if (method === 'GET' && path === 'days') {
      const id = +q.get('barber') || 0, svc = validSvc(q.get('service'));
      const b = id ? DB.barbers.find((x) => x.id === id && x.active && !x.archived) : null;
      if (id && !b) fail('Ese barbero no está disponible.', 404);
      return {
        ok: true,
        days: bookingDates().map((d, i) => {
          const off = b ? !win(b, d) : !activeBarbers().some((x) => win(x, d));
          const dt = parse(d);
          return { date: d, dow: i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : DIAS_C[dt.getDay()], dshort: DIAS_C[dt.getDay()], day: dt.getDate(), month: MESES_C[dt.getMonth()], long: fechaLarga(d), off, count: off ? 0 : (b ? available(b, d, svc).length : anySlots(d, activeBarbers(), svc).length) };
        }),
      };
    }
    if (method === 'GET' && path === 'slots') {
      const id = +q.get('barber') || 0, d = q.get('date');
      if (!bookingDates().includes(d)) fail('Esa fecha no está disponible para reservar.');
      const b = id ? DB.barbers.find((x) => x.id === id) : null;
      const svc = validSvc(q.get('service'));
      const list = b ? daySlots(b, d, svc) : anySlots(d, activeBarbers(), svc);
      return { ok: true, date: d, slots: list.map((s) => ({ time: minHm(s.min), label: minLabel(s.min), min: s.min, free: s.free })) };
    }
    if (method === 'GET' && path === 'day') {
      const d = q.get('date');
      const rows = activeBarbers().map((b) => ({ ...barberPublic(b), window: win(b, d), break: brk(b), busy: dayAppts(d, b.id).map((a) => [a.start, a.end]) }));
      const ws = rows.filter((r) => r.window);
      return { ok: true, date: d, range: [ws.length ? Math.floor(Math.min(...ws.map((r) => r.window[0])) / 60) * 60 : 540, ws.length ? Math.ceil(Math.max(...ws.map((r) => r.window[1])) / 60) * 60 : 1200], rows, now: d === today() ? nowMin() : null };
    }
    if (method === 'POST' && path === 'book') {
      if (body.empresa) fail('No se pudo completar la reserva.', 400);
      const id = +body.barber_id || 0, date = body.date, time = body.time, svc = validSvc(body.service);
      const name = String(body.name || '').trim().slice(0, 80), phone = digits(body.phone);
      if (!bookingDates().includes(date) || !validHm(time)) fail('Elige un día y una hora válidos.');
      if (name.length < 2) fail('Escribe tu nombre.');
      if (phone.length < 10) fail('Escribe un teléfono válido (mínimo 10 dígitos).');
      // Cambiar una cita: se agenda la nueva y la anterior queda cancelada (mismo teléfono)
      const rep = String(body.replace || '').toUpperCase();
      const old = rep ? DB.appts.find((x) => x.code === rep && x.kind === 'cita') : null;
      if (rep && (!old || old.status !== 'confirmada' || old.date < today() || (old.date === today() && old.start <= nowMin()) || old.client_phone.slice(-10) !== phone.slice(-10))) fail('Esa cita ya no se puede cambiar. Agenda una nueva, por favor.');
      if (old) old.status = 'cancelada'; // se libera su horario; si algo falla se regresa
      try {
      const active = DB.appts.filter((a) => a.client_phone === phone && a.kind === 'cita' && a.status === 'confirmada' && (a.date > today() || (a.date === today() && a.start > nowMin()))).length;
      if (active >= (+S().max_per_phone || 2)) fail(`Ya tienes ${active} citas próximas con este teléfono. Si necesitas otra, llámanos.`);
      const min = hmMin(time);
      let b = null, dur;
      if (id === 0) {
        if (!anySlots(date, activeBarbers(), svc).some((s) => s.min === min)) fail('Ese horario se acaba de ocupar. Elige otro, por favor.');
        if (S().any_mode === 'manual') dur = serviceDur({}, svc);
        else { b = leastBusy(date, min, activeBarbers(), svc); if (!b) fail('Ese horario se acaba de ocupar. Elige otro, por favor.'); dur = serviceDur(b, svc); }
      } else {
        b = DB.barbers.find((x) => x.id === id && x.active && !x.archived);
        if (!b) fail('Ese barbero ya no está disponible.');
        if (!available(b, date, svc).includes(min)) fail('Ese horario se acaba de ocupar. Elige otro, por favor.');
        dur = serviceDur(b, svc);
      }
      const a = { id: DB.nextId++, barber_id: b ? b.id : null, kind: 'cita', service: svc, client_name: name, client_phone: phone, notes: String(body.notes || '').slice(0, 300), date, start: min, end: min + dur, status: 'confirmada', source: 'cliente', code: newCode(DB), created: Date.now(), confirmed: false, confirm_sent: false };
      DB.appts.push(a);
      save();
      const startIso = `${date}T${minHm(min)}:00`, endIso = `${date}T${minHm(min + dur)}:00`;
      return { ok: true, code: a.code, barber: b ? barberPublic(b) : null, pending: !b, service: svc, service_label: svcLabel(svc), duration: dur, phone, date_label: fechaLarga(date), time_label: `${minLabel(min)} – ${minLabel(min + dur)}`, start: startIso, end: endIso, manage_url: 'cita.html?c=' + a.code };
      } catch (e) { if (old) old.status = 'confirmada'; throw e; }
    }
    if (method === 'GET' && path === 'cliente') {
      const phone = digits(q.get('phone'));
      if (phone.length < 10) return { ok: true, name: null };
      const a = [...DB.appts].reverse().find((x) => x.kind === 'cita' && x.client_name && (x.client_phone || '').slice(-10) === phone.slice(-10));
      return { ok: true, name: a ? a.client_name : null };
    }
    if (method === 'GET' && path === 'citas') {
      const phone = digits(q.get('phone'));
      if (phone.length < 10) fail('Escribe tu número de celular (mínimo 10 dígitos).');
      const t0 = today(), n = nowMin();
      const list = DB.appts.filter((a) => a.kind === 'cita' && a.status === 'confirmada' && (a.client_phone || '').slice(-10) === phone.slice(-10) && (a.date > t0 || (a.date === t0 && a.end > n)))
        .sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start).slice(0, 10);
      return { ok: true, citas: list.map((a) => ({ code: a.code, name: a.client_name, barber: barberName(a.barber_id), service_label: svcLabel(a.service), date_label: fechaLarga(a.date), time_label: `${minLabel(a.start)} – ${minLabel(a.end)}`, confirmed: !!a.confirmed, start: `${a.date}T${minHm(a.start)}:00`, end: `${a.date}T${minHm(a.end)}:00` })) };
    }
    if (method === 'GET' && path === 'cita-info') {
      const a = DB.appts.find((x) => x.code === String(q.get('c') || '').toUpperCase() && x.kind === 'cita');
      if (!a) fail('No encontramos esa cita.', 404);
      const b = DB.barbers.find((x) => x.id === a.barber_id);
      return { ok: true, appt: { ...apptJson(a), service_label: svcLabel(a.service) }, barber: b ? barberPublic(b) : null, date_label: fechaLarga(a.date), time_label: `${minLabel(a.start)} – ${minLabel(a.end)}`, shop: S().shop_name, address: S().address, phone: S().phone, canCancel: a.status === 'confirmada' && (a.date > today() || (a.date === today() && a.start > nowMin())) };
    }
    let m = path.match(/^cita\/([A-Z0-9]+)\/cancelar$/i);
    if (method === 'POST' && m) {
      const a = DB.appts.find((x) => x.code === m[1].toUpperCase());
      if (!a) fail('No encontramos esa cita.', 404);
      if (a.status !== 'confirmada' || a.date < today() || (a.date === today() && a.start <= nowMin())) fail('Esta cita ya no se puede cancelar en línea. Llámanos, por favor.');
      a.status = 'cancelada';
      save();
      return { ok: true };
    }

    // ----- Panel -----
    if (method === 'GET' && path === 'admin/day') return adminDay(q.get('date') && /^\d{4}-\d{2}-\d{2}$/.test(q.get('date')) ? q.get('date') : today());
    if (method === 'POST' && path === 'admin/appointments') {
      const id = +body.id || 0, barberId = +body.barber_id || 0, kind = body.kind === 'bloqueo' ? 'bloqueo' : 'cita';
      const dur = +body.duration || 0, name = String(body.name || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) || !validHm(body.start)) fail('Revisa la fecha y la hora.');
      if (dur < 5 || dur > 720) fail('La duración debe estar entre 5 y 720 minutos.');
      if (kind === 'cita' && !name) fail('Escribe el nombre del cliente.');
      const s = hmMin(body.start), e = s + dur;
      if (e > 1440) fail('La cita debe terminar el mismo día.');
      const b = barberId ? DB.barbers.find((x) => x.id === barberId && !x.archived) : null;
      if (!b && (barberId || kind === 'bloqueo')) fail('Elige un barbero.');
      const cur = id ? DB.appts.find((x) => x.id === id) : null;
      if (id && !cur) fail('Esa cita ya no existe.');
      const status = ['confirmada', 'completada', 'no_asistio', 'cancelada'].includes(body.status) ? body.status : 'confirmada';
      if (b && status !== 'cancelada') {
        const o = DB.appts.find((x) => x.id !== id && x.barber_id === b.id && x.date === body.date && x.status !== 'cancelada' && x.start < e && x.end > s);
        if (o) fail(`Se empalma con ${o.kind === 'bloqueo' ? 'un horario bloqueado' : 'la cita de ' + o.client_name} (${minLabel(o.start)} – ${minLabel(o.end)}).`);
      }
      const data = { barber_id: b ? b.id : null, kind, service: kind === 'cita' && body.service ? validSvc(body.service) : null, client_name: name, client_phone: digits(body.phone), notes: String(body.notes || ''), date: body.date, start: s, end: e, status };
      if (cur) Object.assign(cur, data);
      else DB.appts.push({ id: DB.nextId++, ...data, source: 'admin', code: newCode(DB), created: Date.now(), confirmed: true, confirm_sent: false });
      save();
      return { ok: true };
    }
    m = path.match(/^admin\/appointments\/(\d+)\/(status|delete|confirm)$/);
    if (method === 'POST' && m) {
      const a = DB.appts.find((x) => x.id === +m[1]);
      if (!a) fail('Esa cita ya no existe.', 404);
      if (m[2] === 'delete') DB.appts = DB.appts.filter((x) => x !== a);
      else if (m[2] === 'confirm') { if (body.what === 'sent') a.confirm_sent = true; else if (body.what === 'unconfirm') a.confirmed = false; else a.confirmed = true; }
      else {
        if (a.status === 'cancelada' && body.status !== 'cancelada' && a.barber_id) {
          const o = DB.appts.find((x) => x.id !== a.id && x.barber_id === a.barber_id && x.date === a.date && x.status !== 'cancelada' && x.start < a.end && x.end > a.start);
          if (o) fail('No se puede reactivar: se empalma con otra cita.');
        }
        a.status = body.status;
      }
      save();
      return { ok: true };
    }
    if (method === 'POST' && path === 'admin/barbers') {
      const id = +get('id') || 0;
      const name = String(get('name') || '').trim();
      if (!name) fail('Escribe el nombre del barbero.');
      let b = id ? DB.barbers.find((x) => x.id === id) : null;
      if (!b) { b = { id: Math.max(0, ...DB.barbers.map((x) => x.id)) + 1, archived: false, sort: Math.max(0, ...DB.barbers.map((x) => x.sort)) + 1, photo: null }; DB.barbers.push(b); }
      const dc = +get('dur_corte') || 0, db = +get('dur_barba') || 0, dj = +get('dur_cejas') || 0;
      // Sin horario propio usa el de la barbería
      let sched = null;
      if (get('own_schedule')) { try { sched = JSON.parse(get('schedule')); } catch { sched = shopSchedule(); } }
      const bs = get('break_start'), be = get('break_end');
      Object.assign(b, {
        name, specialty: String(get('specialty') || ''), whatsapp: digits(get('whatsapp')), color: /^#[0-9a-f]{6}$/i.test(get('color')) ? get('color') : COLORS[0],
        dur_corte: dc > 0 ? Math.max(5, Math.min(240, dc)) : null, dur_barba: db > 0 ? Math.max(5, Math.min(240, db)) : null, dur_cejas: dj > 0 ? Math.max(5, Math.min(240, dj)) : null, schedule: sched, active: !!get('active'),
        break_start: validHm(bs) && validHm(be) && be > bs ? bs : null, break_end: validHm(bs) && validHm(be) && be > bs ? be : null,
      });
      if (get('remove_photo')) b.photo = null;
      const photo = get('photo');
      if (photo && photo.size) b.photo = await fileToDataUrl(photo);
      save();
      return { ok: true, barber: barberAdmin(b) };
    }
    if (method === 'POST' && path === 'admin/barbers/order') {
      (body.ids || []).forEach((id, i) => { const b = DB.barbers.find((x) => x.id === +id); if (b) b.sort = i + 1; });
      save();
      return { ok: true };
    }
    m = path.match(/^admin\/barbers\/(\d+)\/delete$/);
    if (method === 'POST' && m) {
      const b = DB.barbers.find((x) => x.id === +m[1]);
      if (!b) fail('Ese barbero ya no existe.', 404);
      const future = DB.appts.filter((a) => a.barber_id === b.id && a.status === 'confirmada' && a.kind === 'cita' && a.date >= today()).length;
      if (future) fail(`Tiene ${future} ${future === 1 ? 'cita próxima' : 'citas próximas'}. Muévelas o cancélalas antes, o desactívalo para ocultarlo a los clientes.`);
      if (DB.appts.some((a) => a.barber_id === b.id)) Object.assign(b, { archived: true, active: false });
      else DB.barbers = DB.barbers.filter((x) => x !== b);
      save();
      return { ok: true };
    }
    if (method === 'POST' && path === 'admin/settings') {
      if (!String(body.shop_name || '').trim()) fail('Escribe el nombre de la barbería.');
      if (!(+body.default_duration >= 5)) fail('Escribe el tiempo de un corte.');
      if (body.shop_close && body.shop_open && body.shop_close <= body.shop_open) fail('La hora de cierre debe ser después de la apertura.');
      if (Array.isArray(body.shop_days) && !body.shop_days.length) fail('Elige al menos un día que abra la barbería.');
      Object.assign(S(), {
        shop_name: String(body.shop_name).trim(), tagline: String(body.tagline || ''), phone: String(body.phone || ''), address: String(body.address || ''),
        whatsapp: digits(body.whatsapp), default_duration: String(+body.default_duration), days_ahead: String(+body.days_ahead || 14),
        min_notice: String(+body.min_notice || 30), max_per_phone: String(+body.max_per_phone || 2), confirm_alert: String(+body.confirm_alert || 0),
        allow_any: body.allow_any ? '1' : '0', any_mode: body.any_mode === 'manual' ? 'manual' : 'auto',
        maps_url: /^https?:\/\//i.test(String(body.maps_url || '')) ? String(body.maps_url).slice(0, 300) : '',
        maps_coords: /^-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$/.test(String(body.maps_coords || '').trim()) ? String(body.maps_coords).trim() : '',
      });
      if (validHm(body.shop_open)) S().shop_open = body.shop_open;
      if (validHm(body.shop_close)) S().shop_close = body.shop_close;
      if (Array.isArray(body.shop_days)) S().shop_days = body.shop_days.map(Number).join(',');
      if (+body.barba_duration >= 5) S().barba_duration = String(+body.barba_duration);
      if (+body.cejas_duration >= 5) S().cejas_duration = String(+body.cejas_duration);
      save();
      return { ok: true, settings: { ...S() } };
    }
    if (method === 'POST' && path === 'admin/hero') {
      if (get('remove')) S().hero_image = '';
      else if (get('photo')?.size) S().hero_image = await fileToDataUrl(get('photo'));
      else fail('No se recibió ninguna imagen.');
      save();
      return { ok: true, settings: { ...S() } };
    }
    if (method === 'POST' && path === 'admin/password') fail('En la demostración no hay contraseña.');
    if (method === 'POST' && path === 'admin/reset') { DB = seed(); save(); return { ok: true }; }
    fail('No encontrado', 404);
  }

  // Intercepta las llamadas a /api/ y las responde aquí mismo
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, opts = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    const m = url.match(/\/api\/([^?]+)(?:\?(.*))?$/);
    if (!m) return realFetch(input, opts);
    let body = null;
    if (opts.body instanceof FormData) body = opts.body;
    else if (opts.body) { try { body = JSON.parse(opts.body); } catch { body = {}; } }
    const res = (data, status) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
    try {
      return res(await route((opts.method || 'GET').toUpperCase(), m[1], new URLSearchParams(m[2] || ''), body || {}), 200);
    } catch (e) {
      return res({ ok: false, error: e.message || 'Ocurrió un error.' }, e.status || 422);
    }
  };

  // "Salir" del panel regresa al inicio de la demostración
  const realSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () {
    if (/admin\/logout/.test(this.getAttribute('action') || '')) { location.href = 'index.html'; return; }
    return realSubmit.call(this);
  };

  window.DEMO = {
    agendaBoot: () => ({
      today: today(), user: 'Demo', bookingUrl: (() => { try { return new URL('index.html', location.href).href; } catch { return 'index.html'; } })(), colors: COLORS, settings: { ...S() }, openAccess: true,
    }),
    bookBoot: () => {
      const list = activeBarbers().map((b) => ({ ...barberPublic(b), next: nextAvail(b) }));
      if (list.length > 1 && S().allow_any === '1') list.unshift({ ...anyBarber(), next: nextAvail(null) });
      return {
        barbers: list, shop: S().shop_name, tagline: S().tagline, address: S().address, phone: S().phone, whatsapp: waNum(S().whatsapp),
        hours: shopSchedule(), lead: +S().min_notice || 30, heroImage: S().hero_image || null, maps: S().maps_url || '', coords: S().maps_coords || '', home: 'index.html', admin: 'admin.html',
      };
    },
    reset: () => { localStorage.removeItem(KEY); location.reload(); },
  };
})();
