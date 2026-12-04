// @ts-nocheck
// Agenda de Barbería · Edge Function de Supabase ("api")
// GENERADO por tools/supabase/build-function.php a partir de tools/pages/demo-api.js.
// No lo edites a mano: cambia la lógica en demo-api.js y vuelve a generarlo.
//
// Responde las mismas rutas que la app (/api/days, /api/book, /api/admin/…) y guarda en las
// tablas de Supabase (database/supabase.sql). El panel pide usuario y contraseña (tabla users)
// y cada consulta del panel se verifica aquí, en el servidor.
import postgres from 'npm:postgres@3.4.5';
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import bcrypt from 'npm:bcryptjs@2.4.3';

const TZ = Deno.env.get('SHOP_TZ') || 'America/Hermosillo';
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });

// Hora de la barbería (la función corre en UTC)
function wall() {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())) p[x.type] = x.value;
  return p;
}
const today = () => { const p = wall(); return `${p.year}-${p.month}-${p.day}`; };
const nowMin = () => { const p = wall(); return +p.hour * 60 + +p.minute + +p.second / 60; };
/** "Ahora" como hora local escrita en UTC (igual que se guardan las fechas). */
const nowMs = () => { const p = wall(); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second); };
const nowTs = () => new Date(nowMs()).toISOString().slice(0, 19).replace('T', ' ');

const DEFAULTS: Record<string, string> = {
  shop_name: 'Barbería Obregón', tagline: 'Tu corte, a tu hora.', phone: '', address: 'C. González 360, Centro, 84000 Heroica Nogales, Son.', whatsapp: '',
  hero_image: '', maps_url: 'https://share.google/2cvv5pG9YvTnHGfno', maps_coords: '31.325671294263078, -110.94613798196413',
  whatsapp_cc: '52', default_duration: '30', barba_duration: '20', cejas_duration: '5', shop_open: '10:00', shop_close: '20:00', shop_days: '1,2,3,4,5,6',
  days_ahead: '14', min_notice: '30', max_per_phone: '2', confirm_alert: '30', allow_any: '1', any_mode: 'auto',
};

// deno-lint-ignore no-explicit-any
type Any = any;

/** La lógica de la agenda sobre los datos cargados de una petición (sin estado compartido). */
function makeApi(DB: Any) {
  'use strict';
  const STEP = 15;
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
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
  const COLORS = ['#f9c6c9', '#fcd9b6', '#fdeaa7', '#c9ecc5', '#b9e6e6', '#bfd7f7', '#d4cdf7', '#f3c9e8'];
  // El cliente puede elegir varios: se guardan juntos, p. ej. "corte,barba,cejas".
  // Corte, barba y cejas siempre existen (sus minutos viven en default/barba/cejas_duration);
  // en Ajustes → Servicios se les cambia el nombre o se apagan, y se agregan otros (s1, s2…).
  const BASE_SVC = {
    corte: { name: 'Corte', sub: 'Tijera o máquina', key: 'default_duration', def: 30 },
    barba: { name: 'Barba', sub: 'Perfilado con navaja', key: 'barba_duration', def: 20 },
    cejas: { name: 'Cejas', sub: 'Perfilado de cejas', key: 'cejas_duration', def: 5 },
  };
  const clampDur = (v, def) => Math.max(5, Math.min(480, Math.round(+v) || def));
  /** Todos los servicios (también los apagados y los borrados que aún tienen citas). */
  function services() {
    let saved = [];
    try { saved = JSON.parse(S().services || '[]'); } catch { saved = []; }
    if (!Array.isArray(saved)) saved = [];
    const byId = new Map(saved.filter((x) => x && x.id).map((x) => [String(x.id), x]));
    const list = Object.entries(BASE_SVC).map(([id, d]) => {
      const x = byId.get(id) || {};
      return { id, name: String(x.name || d.name).slice(0, 40), sub: String(x.sub ?? d.sub).slice(0, 60), dur: clampDur(S()[d.key], d.def), on: x.on !== false, base: true };
    });
    for (const x of saved) {
      if (!/^s\d{1,4}$/.test(String(x?.id)) || !String(x.name || '').trim()) continue;
      list.push({ id: x.id, name: String(x.name).trim().slice(0, 40), sub: String(x.sub || '').slice(0, 60), dur: clampDur(x.dur, 30), on: x.on !== false, del: !!x.del, base: false });
    }
    return list;
  }
  /** Los que el cliente puede elegir. */
  const bookable = () => services().filter((x) => x.on && !x.del);
  const svcList = (s, only) => {
    if (s === 'ambos') s = 'corte,barba';
    const parts = String(s || '').split(',').map((x) => x.trim());
    const out = (only || services()).map((x) => x.id).filter((k) => parts.includes(k));
    return out.length ? out : ['corte'];
  };
  const validSvc = (s) => svcList(s).join(',');
  /** Para reservas del cliente: sólo servicios activos. */
  const bookSvc = (s) => {
    const ok = bookable();
    const parts = String(s || '').split(',').map((x) => x.trim());
    const out = ok.map((x) => x.id).filter((k) => parts.includes(k));
    if (!out.length) fail('Elige al menos un servicio.');
    return out.join(',');
  };
  const svcLabel = (s) => {
    const all = services();
    const n = svcList(s).map((k) => (all.find((x) => x.id === k)?.name || k).toLowerCase());
    const last = n.pop();
    const t = n.length ? `${n.join(', ')} y ${last}` : last;
    return t[0].toUpperCase() + t.slice(1);
  };
  const publicSvc = () => bookable().map(({ id, name, sub }) => ({ id, name, sub }));

  function newCode(db) {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c;
    do { c = Array.from({ length: 8 }, () => abc[Math.floor(Math.random() * abc.length)]).join(''); } while (db.appts.some((a) => a.code === c));
    return c;
  }
  const S = () => DB.settings;

  // ---------- Lógica (igual que el servidor) ----------
  /** Minutos que aparta la cita con ese barbero (la suma de los servicios elegidos). */
  function serviceDur(b, svc) {
    // Corte, barba y cejas pueden tener minutos propios del barbero; los demás, los de Ajustes → Servicios
    const own = { corte: +b.dur_corte || +b.duration_min, barba: +b.dur_barba, cejas: +b.dur_cejas };
    const all = services();
    return svcList(svc).reduce((t, k) => t + (own[k] || all.find((x) => x.id === k)?.dur || 30), 0);
  }
  const durs = (b) => Object.fromEntries(services().filter((x) => !x.del).map((x) => [x.id, serviceDur(b, x.id)]));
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
  // Sin barberos dados de alta: la barbería agenda con su propio horario (una cita a la vez) y queda por asignar
  const NOBODY = { id: 0, schedule: null, break_start: null, break_end: null };
  function anySlots(date, barbers = activeBarbers(), svc = 'corte') {
    if (!barbers.length) return daySlots(NOBODY, date, svc).filter((s) => s.free);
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
    return { unassigned, unconfirmed, next, now_ts: Math.floor(nowMs() / 1000) };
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
    const recent = DB.appts.filter((a) => a.source === 'cliente' && nowMs() - a.created < 15 * 60000).sort((a, b) => b.id - a.id).slice(0, 10)
      .map((a) => ({ id: a.id, name: a.client_name, barber: barberName(a.barber_id), service: a.service ? svcLabel(a.service) : '', when: `${diaRel(a.date)} · ${minLabel(a.start)}` }));
    return {
      ok: true, date, label: fechaLarga(date), range: [rs, re], rows,
      barbers: DB.barbers.filter((b) => !b.archived).sort((a, b) => a.sort - b.sort || a.id - b.id).map(barberAdmin),
      appointments: list, cancelled: DB.appts.filter((a) => a.date === date && a.status === 'cancelada').length,
      recent, last_id: DB.nextId - 1, now: { date: today(), min: nowMin() }, default_duration: +S().default_duration, week: weekOcc(date), inbox: inbox(),
    };
  }

  const fileToDataUrl = async (f) => `data:${f.type || 'image/jpeg'};base64,${encodeBase64(new Uint8Array(await f.arrayBuffer()))}`;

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
          const off = b ? !win(b, d) : activeBarbers().length ? !activeBarbers().some((x) => win(x, d)) : !win(NOBODY, d);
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
      const id = +body.barber_id || 0, date = body.date, time = body.time, svc = bookSvc(body.service);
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
        if (S().any_mode === 'manual' || !activeBarbers().length) dur = serviceDur({}, svc);
        else { b = leastBusy(date, min, activeBarbers(), svc); if (!b) fail('Ese horario se acaba de ocupar. Elige otro, por favor.'); dur = serviceDur(b, svc); }
      } else {
        b = DB.barbers.find((x) => x.id === id && x.active && !x.archived);
        if (!b) fail('Ese barbero ya no está disponible.');
        if (!available(b, date, svc).includes(min)) fail('Ese horario se acaba de ocupar. Elige otro, por favor.');
        dur = serviceDur(b, svc);
      }
      const a = { id: DB.nextId++, barber_id: b ? b.id : null, kind: 'cita', service: svc, client_name: name, client_phone: phone, notes: String(body.notes || '').slice(0, 300), date, start: min, end: min + dur, status: 'confirmada', source: 'cliente', code: newCode(DB), created: nowMs(), confirmed: false, confirm_sent: false };
      DB.appts.push(a);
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
      else DB.appts.push({ id: DB.nextId++, ...data, source: 'admin', code: newCode(DB), created: nowMs(), confirmed: true, confirm_sent: false });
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
      return { ok: true, barber: barberAdmin(b) };
    }
    if (method === 'POST' && path === 'admin/barbers/order') {
      (body.ids || []).forEach((id, i) => { const b = DB.barbers.find((x) => x.id === +id); if (b) b.sort = i + 1; });
      return { ok: true };
    }
    m = path.match(/^admin\/barbers\/(\d+)\/delete$/);
    if (method === 'POST' && m) {
      const b = DB.barbers.find((x) => x.id === +m[1]);
      if (!b) fail('Ese barbero ya no existe.', 404);
      const future = DB.appts.filter((a) => a.barber_id === b.id && a.status === 'confirmada' && a.kind === 'cita' && a.date >= today()).length;
      if (future) fail(`Tiene ${future} ${future === 1 ? 'cita próxima' : 'citas próximas'}. Muévelas o cancélalas antes, o desactívalo para ocultarlo a los clientes.`);
      if (b._hist || DB.appts.some((a) => a.barber_id === b.id)) Object.assign(b, { archived: true, active: false });
      else DB.barbers = DB.barbers.filter((x) => x !== b);
      return { ok: true };
    }
    if (method === 'POST' && path === 'admin/settings') {
      if (!String(body.shop_name || '').trim()) fail('Escribe el nombre de la barbería.');
      if (body.default_duration !== undefined && !(+body.default_duration >= 5)) fail('Escribe el tiempo de un corte.');
      if (body.shop_close && body.shop_open && body.shop_close <= body.shop_open) fail('La hora de cierre debe ser después de la apertura.');
      if (Array.isArray(body.shop_days) && !body.shop_days.length) fail('Elige al menos un día que abra la barbería.');
      Object.assign(S(), {
        shop_name: String(body.shop_name).trim(), tagline: String(body.tagline || ''), phone: String(body.phone || ''), address: String(body.address || ''),
        whatsapp: digits(body.whatsapp), days_ahead: String(+body.days_ahead || 14),
        min_notice: String(+body.min_notice || 30), max_per_phone: String(+body.max_per_phone || 2), confirm_alert: String(+body.confirm_alert || 0),
        allow_any: body.allow_any ? '1' : '0', any_mode: body.any_mode === 'manual' ? 'manual' : 'auto',
        maps_url: /^https?:\/\//i.test(String(body.maps_url || '')) ? String(body.maps_url).slice(0, 300) : '',
        maps_coords: /^-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$/.test(String(body.maps_coords || '').trim()) ? String(body.maps_coords).trim() : '',
      });
      if (validHm(body.shop_open)) S().shop_open = body.shop_open;
      if (validHm(body.shop_close)) S().shop_close = body.shop_close;
      if (Array.isArray(body.shop_days)) S().shop_days = body.shop_days.map(Number).join(',');
      if (+body.default_duration >= 5) S().default_duration = String(+body.default_duration);
      if (+body.barba_duration >= 5) S().barba_duration = String(+body.barba_duration);
      if (+body.cejas_duration >= 5) S().cejas_duration = String(+body.cejas_duration);
      return { ok: true, settings: { ...S() } };
    }
    if (method === 'POST' && path === 'admin/services') {
      // Lista completa desde Ajustes → Servicios: corte/barba/cejas (nombre, descripción, minutos, apagado) y los agregados
      const list = Array.isArray(body.services) ? body.services : [];
      const old = services();
      const used = new Set(DB.appts.flatMap((a) => String(a.service || '').split(',')));
      let next = Math.max(0, ...old.filter((x) => !x.base).map((x) => +x.id.slice(1))) + 1;
      const out = [];
      for (const x of list) {
        const name = String(x?.name || '').trim().slice(0, 40);
        if (!name) fail('Cada servicio necesita un nombre.');
        const dur = Math.round(+x.dur);
        if (!(dur >= 5 && dur <= 480)) fail(`Escribe los minutos de "${name}" (de 5 a 480).`);
        const base = BASE_SVC[x.id];
        const id = base || old.some((o) => o.id === x.id && !o.base) ? x.id : 's' + next++;
        if (base) S()[base.key] = String(dur);
        out.push({ id, name, sub: String(x.sub || '').trim().slice(0, 60), dur, on: x.on !== false });
      }
      for (const id of Object.keys(BASE_SVC)) if (!out.some((x) => x.id === id)) fail('Corte, barba y cejas no se pueden borrar; apágalos si no los ofreces.');
      if (!out.some((x) => x.on)) fail('Deja al menos un servicio activo.');
      // Los borrados que ya tienen citas se guardan ocultos para seguir mostrando su nombre
      for (const o of old) if (!o.base && !out.some((x) => x.id === o.id) && used.has(o.id)) out.push({ id: o.id, name: o.name, sub: o.sub, dur: o.dur, on: false, del: true });
      S().services = JSON.stringify(out);
      return { ok: true, settings: { ...S() }, services: services() };
    }
    if (method === 'POST' && path === 'admin/hero') {
      if (get('remove')) S().hero_image = '';
      else if (get('photo')?.size) S().hero_image = await fileToDataUrl(get('photo'));
      else fail('No se recibió ninguna imagen.');
      return { ok: true, settings: { ...S() } };
    }
    if (method === 'POST' && path === 'admin/password') fail('La contraseña se cambia en Supabase → Authentication.');
    fail('No encontrado', 404);
  }


  function boot(kind: string) {
    if (kind === 'agenda') return { ok: true, today: today(), user: '', colors: COLORS, settings: { ...S() }, services: services(), openAccess: false };
    const list = activeBarbers().map((b: Any) => ({ ...barberPublic(b), next: nextAvail(b) }));
    if (!list.length || (list.length > 1 && S().allow_any === '1')) list.unshift({ ...anyBarber(), next: nextAvail(null) });
    return {
      ok: true, barbers: list, shop: S().shop_name, tagline: S().tagline, address: S().address, phone: S().phone, whatsapp: waNum(S().whatsapp),
      hours: shopSchedule(), lead: +S().min_notice || 30, heroImage: S().hero_image || null, maps: S().maps_url || '', coords: S().maps_coords || '', home: './', admin: './admin', services: publicSvc(),
    };
  }
  return { route, boot };
}

// ---------- Tablas ⇄ datos de la lógica ----------
const num = (v: Any) => (v === null || v === undefined ? null : Number(v));
async function load(db: Any, from: string, code: string) {
  const settings = { ...DEFAULTS };
  for (const r of await db`select k, v from settings`) settings[r.k] = r.v;
  const barbers = (await db`select b.*, exists(select 1 from appointments a where a.barber_id = b.id) as hist from barbers b`).map((b: Any) => ({
    id: b.id, name: b.name, specialty: b.specialty, whatsapp: b.whatsapp || '', photo: b.photo, color: b.color, duration_min: num(b.duration_min),
    dur_corte: num(b.dur_corte), dur_barba: num(b.dur_barba), dur_cejas: num(b.dur_cejas), schedule: b.schedule ? JSON.parse(b.schedule) : null,
    break_start: b.break_start, break_end: b.break_end, active: b.active === 1, archived: b.archived === 1, sort: b.sort, _hist: b.hist,
  }));
  const appts = (await db`
    select id, barber_id, kind, service, client_name, client_phone, notes, status, source, code,
      to_char(starts_at, 'YYYY-MM-DD') as d,
      (extract(hour from starts_at) * 60 + extract(minute from starts_at))::int as s,
      (extract(epoch from (ends_at - date_trunc('day', starts_at))) / 60)::int as e,
      (extract(epoch from created_at) * 1000)::bigint as created,
      confirmed_at is not null as confirmed, confirm_sent_at is not null as sent
    from appointments where starts_at >= ${from + ' 00:00:00'} or code = ${code}`).map((a: Any) => ({
    id: a.id, barber_id: a.barber_id, kind: a.kind, service: a.service, client_name: a.client_name, client_phone: a.client_phone, notes: a.notes,
    date: a.d, start: a.s, end: a.e, status: a.status, source: a.source, code: a.code, created: Number(a.created), confirmed: a.confirmed, confirm_sent: a.sent,
  }));
  const [{ m }] = await db`select coalesce(max(id), 0)::int as m from appointments`;
  return { settings, barbers, appts, nextId: m + 1 };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const ts = (date: string, min: number) => {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) + min * 60000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:00`;
};
const barberRow = (b: Any) => ({
  name: b.name, specialty: b.specialty || '', whatsapp: b.whatsapp || null, photo: b.photo || null, color: b.color, duration_min: b.duration_min ?? null,
  dur_corte: b.dur_corte ?? null, dur_barba: b.dur_barba ?? null, dur_cejas: b.dur_cejas ?? null, schedule: b.schedule ? JSON.stringify(b.schedule) : null,
  break_start: b.break_start || null, break_end: b.break_end || null, active: b.active ? 1 : 0, archived: b.archived ? 1 : 0, sort: b.sort || 0,
});
const apptRow = (a: Any) => ({
  barber_id: a.barber_id || null, kind: a.kind, service: a.service || null, client_name: a.client_name || '', client_phone: a.client_phone || '', notes: a.notes || '',
  starts_at: ts(a.date, a.start), ends_at: ts(a.date, a.end), status: a.status, source: a.source, code: a.code,
});

/** Guarda sólo lo que cambió la petición. */
async function persist(db: Any, before: Any, after: Any) {
  for (const [k, v] of Object.entries(after.settings)) {
    if (before.settings[k] !== v) await db`insert into settings (k, v) values (${k}, ${String(v ?? '')}) on conflict (k) do update set v = excluded.v`;
  }
  const oldB = new Map(before.barbers.map((b: Any) => [b.id, JSON.stringify(barberRow(b))]));
  for (const b of after.barbers) {
    const row = barberRow(b);
    if (!oldB.has(b.id)) await db`insert into barbers ${db({ id: b.id, ...row })}`;
    else if (oldB.get(b.id) !== JSON.stringify(row)) await db`update barbers set ${db(row)} where id = ${b.id}`;
  }
  for (const id of oldB.keys()) if (!after.barbers.some((b: Any) => b.id === id)) await db`delete from barbers where id = ${id}`;
  await db`select setval(pg_get_serial_sequence('barbers', 'id'), greatest((select coalesce(max(id), 0) from barbers), 1))`;

  const now = nowTs();
  const oldA = new Map(before.appts.map((a: Any) => [a.id, JSON.stringify([apptRow(a), a.confirmed, a.confirm_sent])]));
  for (const a of after.appts) {
    const row = apptRow(a);
    if (!oldA.has(a.id)) {
      await db`insert into appointments ${db({ id: a.id, ...row, created_at: now, confirmed_at: a.confirmed ? now : null, confirm_sent_at: a.confirm_sent ? now : null })}`;
    } else if (oldA.get(a.id) !== JSON.stringify([row, a.confirmed, a.confirm_sent])) {
      await db`update appointments set ${db({ ...row, updated_at: now })},
        confirmed_at = case when ${a.confirmed} then coalesce(confirmed_at, ${now}::timestamp) else null end,
        confirm_sent_at = case when ${a.confirm_sent} then coalesce(confirm_sent_at, ${now}::timestamp) else null end
        where id = ${a.id}`;
    }
  }
  for (const id of oldA.keys()) if (!after.appts.some((a: Any) => a.id === id)) await db`delete from appointments where id = ${id}`;
  await db`select setval(pg_get_serial_sequence('appointments', 'id'), greatest((select coalesce(max(id), 0) from appointments), 1))`;
}

// ---------- Acceso al panel: usuario y contraseña (tabla users) ----------
// La contraseña se guarda cifrada (bcrypt, igual que la versión PHP). Al entrar, el servidor
// firma un pase (HMAC) que vence en 12 horas; cada consulta del panel lo vuelve a verificar
// y revisa que el usuario siga existiendo.
const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_DB_URL') || '';
const b64u = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
async function hmac(data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return b64u(String.fromCharCode(...new Uint8Array(sig)));
}
async function makeToken(user) {
  const body = b64u(JSON.stringify({ uid: user.id, exp: Date.now() + 12 * 3600 * 1000 }));
  return { token: `${body}.${await hmac(body)}`, user: { name: user.name, username: user.username } };
}
const err = (msg, status) => Object.assign(new Error(msg), { status });
async function requireAdmin(req) {
  const t = req.headers.get('x-user-token') || '';
  const [body, sig] = t.split('.');
  if (!body || !sig || sig !== (await hmac(body))) throw err('Inicia sesión para entrar al panel.', 401);
  let p;
  try { p = JSON.parse(unb64u(body)); } catch { throw err('Inicia sesión para entrar al panel.', 401); }
  if (p.k) throw err('Inicia sesión para entrar al panel.', 401); // un pase de avisos no sirve como sesión
  if (!p.exp || p.exp < Date.now()) throw err('Tu sesión terminó. Inicia sesión de nuevo.', 401);
  const [u] = await sql`select id, name, username, role from users where id = ${p.uid}`;
  if (!u) throw err('Tu usuario ya no existe.', 401);
  if (u.role !== 'admin') throw err('Tu cuenta no es de administrador.', 403);
  return u;
}
const hashOk = (pass, hash) => bcrypt.compareSync(pass, String(hash).replace(/^\$2y\$/, () => '$2b$'));
/** auth/status · auth/setup (sólo si no hay usuarios) · auth/login */
async function authRoute(path, method, body) {
  if (path === 'auth/status') {
    const [{ n }] = await sql`select count(*)::int as n from users`;
    return { ok: true, needsSetup: n === 0 };
  }
  if (method !== 'POST') throw err('No encontrado', 404);
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (path === 'auth/setup') {
    const name = String(body.name || '').trim().slice(0, 100);
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw err('El usuario debe tener de 3 a 40 letras o números, sin espacios.', 422);
    if (password.length < 6) throw err('La contraseña debe tener al menos 6 caracteres.', 422);
    if (password !== String(body.password2 || '')) throw err('Las contraseñas no coinciden.', 422);
    return await sql.begin(async (db) => {
      await db`lock table users in exclusive mode`;
      const [{ n }] = await db`select count(*)::int as n from users`;
      if (n > 0) throw err('El administrador ya existe. Inicia sesión.', 409);
      const [u] = await db`insert into users (name, username, password_hash, role) values (${name || username}, ${username}, ${bcrypt.hashSync(password, 10)}, 'admin') returning id, name, username`;
      return { ok: true, ...(await makeToken(u)) };
    });
  }
  if (path === 'auth/login') {
    const [u] = await sql`select id, name, username, password_hash, role from users where username = ${username}`;
    if (!u || !hashOk(password, u.password_hash)) {
      await new Promise((r) => setTimeout(r, 700)); // frena a quien prueba contraseñas
      throw err('Usuario o contraseña incorrectos.', 401);
    }
    if (u.role !== 'admin') throw err('Tu cuenta no es de administrador.', 403);
    await sql`update users set last_login_at = ${nowTs()} where id = ${u.id}`;
    return { ok: true, ...(await makeToken(u)) };
  }
  throw err('No encontrado', 404);
}
// ---------- Avisos push al panel (Web Push con VAPID, sin servicios externos) ----------
// Cuando un cliente agenda, cambia o cancela, el servidor manda el aviso directo a los
// teléfonos del panel que activaron los avisos (aunque la app esté cerrada).
// Las llaves VAPID se crean aquí la primera vez y se guardan en app_keys (nadie las ve).
const bytes = (s) => new TextEncoder().encode(s);
const b64uB = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64uB = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const concat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac256(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
/** Cifrado aes128gcm de RFC 8291 (lo que exige Web Push). */
async function encryptPush(uaPublic, authSecret, payload, fixed = null) {
  const salt = fixed?.salt || crypto.getRandomValues(new Uint8Array(16));
  const as = fixed?.keys || (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']));
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac256(authSecret, shared);
  const ikm = await hmac256(prkKey, concat(bytes('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])));
  const prk = await hmac256(salt, ikm);
  const cek = (await hmac256(prk, concat(bytes('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac256(prk, concat(bytes('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))));
  const head = new Uint8Array(21 + asPublic.length);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = asPublic.length;
  head.set(asPublic, 21);
  return concat(head, ct);
}
let vapidCache = null;
/** Llaves VAPID del panel: se crean una sola vez. */
async function vapid() {
  if (vapidCache) return vapidCache;
  let [row] = await sql`select v from app_keys where k = 'vapid'`;
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const v = JSON.stringify({ jwk: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64uB(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))) });
    await sql`insert into app_keys (k, v) values ('vapid', ${v}) on conflict (k) do nothing`;
    [row] = await sql`select v from app_keys where k = 'vapid'`;
  }
  const d = JSON.parse(row.v);
  vapidCache = { pub: d.pub, key: await crypto.subtle.importKey('jwk', d.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']) };
  return vapidCache;
}
async function vapidJwt(aud, v) {
  const head = b64uB(bytes(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64uB(bytes(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: Deno.env.get('PUSH_CONTACT') || 'https://jp-softwar3.github.io/barberia-obregon/' })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.key, bytes(`${head}.${body}`)));
  return `${head}.${body}.${b64uB(sig)}`;
}
// Cada teléfono guarda un pase firmado por el servidor al registrarlo con una sesión de administrador
// (dura 30 días y se renueva cada vez que ese administrador abre el panel). Antes de mandar cada
// aviso se verifica la firma, que el pase sea de ese teléfono y de ese usuario, que no haya vencido
// y que el usuario siga existiendo con rol de administrador. Si algo falla, ese teléfono se borra.
const PUSH_DAYS = 30;
const epHash = async (endpoint) => b64uB(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(endpoint)))).slice(0, 22);
async function pushPass(uid, endpoint) {
  const body = b64u(JSON.stringify({ uid, ep: await epHash(endpoint), exp: Date.now() + PUSH_DAYS * 86400000, k: 'push' }));
  return `${body}.${await hmac(body)}`;
}
async function pushPassOk(s) {
  const [body, sig] = String(s.session || '').split('.');
  if (!body || !sig || sig !== (await hmac(body))) return false;
  let p;
  try { p = JSON.parse(unb64u(body)); } catch { return false; }
  return p.k === 'push' && p.uid === Number(s.user_id) && p.exp > Date.now() && p.ep === (await epHash(s.endpoint)) && s.role === 'admin';
}
/** Manda el aviso sólo a teléfonos de administradores con pase válido (o sólo a uno); borra los demás. */
async function pushAll(msg, onlyEndpoint = null) {
  const all = onlyEndpoint
    ? await sql`select s.*, u.role from push_subs s left join users u on u.id = s.user_id where s.endpoint = ${onlyEndpoint}`
    : await sql`select s.*, u.role from push_subs s left join users u on u.id = s.user_id`;
  const subs = [];
  for (const s of all) {
    if (await pushPassOk(s)) subs.push(s);
    else await sql`delete from push_subs where id = ${s.id}`; // sin sesión de administrador válida: no recibe nada
  }
  if (!subs.length) return 0;
  const v = await vapid();
  const payload = bytes(JSON.stringify(msg));
  let sent = 0;
  await Promise.allSettled(subs.map(async (s) => {
    const aud = new URL(s.endpoint).origin;
    const body = await encryptPush(unb64uB(s.p256dh), unb64uB(s.auth), payload);
    const r = await fetch(s.endpoint, {
      method: 'POST',
      headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: `vapid t=${await vapidJwt(aud, v)}, k=${v.pub}` },
      body,
    });
    if (r.status === 404 || r.status === 410) await sql`delete from push_subs where id = ${s.id}`;
    else if (r.ok) sent++;
    else console.error('push', r.status, await r.text().catch(() => ''));
  }));
  return sent;
}
const h12 = (m) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'am' : 'pm'}`;
const DSHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], MSHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function dayRel(date) {
  const t = today(), d = new Date(date + 'T12:00:00Z');
  const tm = new Date(t + 'T12:00:00Z');
  const diff = Math.round((d - tm) / 86400000);
  return diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : `${DSHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MSHORT[d.getUTCMonth()]}`;
}
/** El aviso (limpio) de lo que acaba de pasar, o null si no hay que avisar. */
function pushEventFor(method, path, body, data, res) {
  if (method !== 'POST' || !res?.ok) return null;
  const barber = (id) => data.barbers.find((b) => b.id === id)?.name || '';
  if (path === 'book') {
    const a = data.appts.find((x) => x.code === res.code);
    if (!a) return null;
    const who = [a.client_name, `${dayRel(a.date)} · ${h12(a.start)}`, barber(a.barber_id)].filter(Boolean).join(' · ');
    return { title: body.replace ? 'Cita cambiada' : 'Nueva cita', body: body.replace ? `${a.client_name} · ahora ${dayRel(a.date)} · ${h12(a.start)}` : who, tag: 'cita-' + a.id, url: './admin#agenda' };
  }
  const m = path.match(/^cita\/([A-Za-z0-9]+)\/cancelar$/);
  if (m) {
    const a = data.appts.find((x) => x.code === m[1].toUpperCase());
    if (!a) return null;
    return { title: 'Cita cancelada', body: [a.client_name, `${dayRel(a.date)} · ${h12(a.start)}`, barber(a.barber_id)].filter(Boolean).join(' · '), tag: 'cita-' + a.id, url: './admin#agenda' };
  }
  return null;
}
/** admin/push/key · admin/push/subscribe · admin/push/unsubscribe · admin/push/test */
async function pushRoute(path, body, me) {
  if (path === 'admin/push/key') return { ok: true, key: (await vapid()).pub };
  const s = body?.subscription || {};
  const endpoint = String(s.endpoint || body?.endpoint || '');
  if (!/^https:\/\//.test(endpoint)) throw err('No se recibió el teléfono para los avisos.', 422);
  // (me ya pasó requireAdmin: sesión firmada vigente de un usuario con rol de administrador)
  if (path === 'admin/push/unsubscribe') {
    await sql`delete from push_subs where endpoint = ${endpoint}`;
    return { ok: true };
  }
  if (path === 'admin/push/subscribe') {
    const p256dh = String(s.keys?.p256dh || ''), auth = String(s.keys?.auth || '');
    if (!p256dh || !auth) throw err('El navegador no dio las llaves para los avisos.', 422);
    const session = await pushPass(me.id, endpoint);
    await sql`insert into push_subs (endpoint, p256dh, auth, user_id, session) values (${endpoint}, ${p256dh}, ${auth}, ${me.id}, ${session})
      on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_id = excluded.user_id, session = excluded.session`;
    return { ok: true };
  }
  if (path === 'admin/push/test') {
    const [mine] = await sql`select id from push_subs where endpoint = ${endpoint} and user_id = ${me.id}`;
    if (!mine) throw err('Este teléfono no tiene los avisos activados con tu cuenta. Desactívalos y vuelve a activarlos.', 422);
    const n = await pushAll({ title: 'Nueva cita', body: 'Juan Pérez · Hoy · 5:30 pm · Luis', tag: 'test', url: './admin#agenda' }, endpoint);
    if (!n) throw err('No se pudo mandar el aviso a este teléfono. Desactiva y vuelve a activar los avisos.', 422);
    return { ok: true };
  }
  throw err('No encontrado', 404);
}
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info, x-user-token',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  const path = (url.pathname.split('/api/')[1] || '').replace(/\/+$/, '');
  const method = req.method.toUpperCase();
  try {
    if (path.startsWith('auth/')) {
      const body = method === 'POST' ? await req.json().catch(() => ({})) : {};
      return json(await authRoute(path, method, body));
    }
    let me = null;
    if (path.startsWith('admin/') || path === 'boot/agenda') me = await requireAdmin(req);
    let body: Any = {};
    const ct = req.headers.get('content-type') || '';
    if (method === 'POST' && ct.includes('multipart/form-data')) body = await req.formData();
    else if (method === 'POST' && ct.includes('json')) body = await req.json().catch(() => ({}));
    if (path.startsWith('admin/push/')) return json(await pushRoute(path, body, me));
    // Se cargan las citas de los últimos 60 días (o desde la semana que se pide) y las del código consultado
    const qd = url.searchParams.get('date') || '';
    let from = new Date(nowMs() - 60 * 86400000).toISOString().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(qd) && qd < from) from = new Date(Date.parse(qd) - 7 * 86400000).toISOString().slice(0, 10);
    const code = (url.searchParams.get('c') || path.match(/^cita\/([A-Za-z0-9]+)\//)?.[1] || (typeof body?.get === 'function' ? '' : body?.replace) || '').toUpperCase();
    const write = method === 'POST';
    let evt = null;
    const out = await sql.begin(async (db: Any) => {
      // Una escritura a la vez: dos clientes no pueden tomar el mismo horario
      if (write) await db`lock table appointments in share row exclusive mode`;
      const data = await load(db, from, code);
      const before = JSON.parse(JSON.stringify(data));
      const api = makeApi(data);
      const res = path.startsWith('boot/') ? api.boot(path.slice(5)) : await api.route(method, path, url.searchParams, body);
      if (path === 'boot/agenda') res.user = me.name || me.username;
      if (write) await persist(db, before, data);
      evt = pushEventFor(method, path, body, data, res);
      return res;
    });
    // Aviso a los teléfonos del panel, ya guardada la cita (sin hacer esperar al cliente)
    if (evt) {
      const p = pushAll(evt).catch((e) => console.error('push', e));
      const rt = (globalThis as Any).EdgeRuntime;
      if (rt?.waitUntil) rt.waitUntil(p); else await p;
    }
    return json(out);
  } catch (e) {
    const status = (e as Any)?.status;
    if (!status) console.error(e);
    return json({ ok: false, error: status ? (e as Error).message : 'Ocurrió un error. Intenta de nuevo.' }, status || 500);
  }
});
