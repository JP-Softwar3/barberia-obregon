-- Agenda de Barbería · esquema para Supabase (PostgreSQL)
-- Pégalo en Supabase → SQL Editor → New query → Run (sólo una vez).
-- Si no lo corres, la app lo aplica sola la primera vez que se abre.
--
-- La app (PHP) entra con el usuario "postgres" de tu proyecto, que no está sujeto a RLS.
-- RLS queda ACTIVADO y sin reglas para que nadie pueda leer ni cambiar estas tablas
-- desde fuera de la app (por ejemplo con la llave pública "anon" de Supabase).

CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(64) PRIMARY KEY,
  v TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login_at TIMESTAMP NULL
);

CREATE TABLE IF NOT EXISTS barbers (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  specialty VARCHAR(140) NOT NULL DEFAULT '',
  whatsapp VARCHAR(20) NULL,
  photo TEXT NULL,                       -- ruta o la foto misma (versión GitHub Pages + Supabase)
  color VARCHAR(7) NOT NULL DEFAULT '#a1a1aa',
  duration_min SMALLINT NULL,
  dur_corte SMALLINT NULL,               -- minutos de un corte (vacío = el general)
  dur_barba SMALLINT NULL,               -- minutos de una barba (vacío = el general)
  dur_cejas SMALLINT NULL,               -- minutos de cejas (vacío = el general)
  schedule TEXT NULL,
  break_start VARCHAR(5) NULL,
  break_end VARCHAR(5) NULL,
  active SMALLINT NOT NULL DEFAULT 1,
  archived SMALLINT NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS appointments (
  id SERIAL PRIMARY KEY,
  barber_id INTEGER NULL REFERENCES barbers (id) ON DELETE CASCADE, -- NULL = "por asignar"
  kind VARCHAR(10) NOT NULL DEFAULT 'cita' CHECK (kind IN ('cita', 'bloqueo')),
  service VARCHAR(40) NULL,              -- servicios elegidos: corte,barba,cejas
  client_name VARCHAR(120) NOT NULL DEFAULT '',
  client_phone VARCHAR(40) NOT NULL DEFAULT '',
  notes VARCHAR(500) NOT NULL DEFAULT '',
  starts_at TIMESTAMP NOT NULL,          -- hora local de la barbería (sin zona)
  ends_at TIMESTAMP NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'confirmada' CHECK (status IN ('confirmada', 'completada', 'no_asistio', 'cancelada')),
  source VARCHAR(10) NOT NULL DEFAULT 'admin' CHECK (source IN ('cliente', 'admin')),
  code VARCHAR(12) NOT NULL UNIQUE,
  confirmed_at TIMESTAMP NULL,           -- cuándo la barbería confirmó la cita
  confirm_sent_at TIMESTAMP NULL,        -- cuándo se mandó el WhatsApp para confirmar
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL
);

CREATE INDEX IF NOT EXISTS idx_appointments_barber_time ON appointments (barber_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_appointments_time ON appointments (starts_at);
CREATE INDEX IF NOT EXISTS idx_appointments_phone ON appointments (client_phone);

ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE barbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

INSERT INTO settings (k, v) VALUES ('schema_v', '6') ON CONFLICT (k) DO NOTHING;

-- Avisos push del panel: teléfonos suscritos y llaves VAPID (las crea la función la primera vez)
CREATE TABLE IF NOT EXISTS push_subs (
  id BIGSERIAL PRIMARY KEY,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_id BIGINT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS app_keys (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
ALTER TABLE push_subs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_keys ENABLE ROW LEVEL SECURITY;

-- Avisos sólo para administradores: rol en users y pase firmado por teléfono
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE push_subs ADD COLUMN IF NOT EXISTS session TEXT;
