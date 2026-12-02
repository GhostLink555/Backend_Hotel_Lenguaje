-- Hardening PostgreSQL (Neon) — Fase A (idempotente)

-- 1. Extensión para constraint de exclusión sobre room_id + tstzrange
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 2. Prevenir overbooking a nivel de BD (Race Condition)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'reservations_no_room_overlap'
      AND conrelid = 'public.reservations'::regclass
  ) THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_no_room_overlap
      EXCLUDE USING gist (
        room_id WITH =,
        tstzrange(scheduled_checkin, scheduled_checkout, '[)') WITH &&
      )
      WHERE (status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN'));
  END IF;
END $$;

-- 3. Vincular clients con users por FK inmutable (user_id)
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS user_id INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clients_user_id_fkey'
      AND conrelid = 'public.clients'::regclass
  ) THEN
    ALTER TABLE public.clients
      ADD CONSTRAINT clients_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.users(id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS clients_user_id_unique
  ON public.clients (user_id)
  WHERE user_id IS NOT NULL;

-- Backfill seguro de clients.user_id para clientes cuyo email coincide con un usuario GUEST
UPDATE public.clients c
SET user_id = u.id, updated_at = NOW()
FROM public.users u
JOIN public.roles r ON r.id = u.role_id
WHERE c.user_id IS NULL
  AND LOWER(c.email) = LOWER(u.email)
  AND r.name = 'GUEST';

-- 4. Expiración de reservas web PENDING
ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ(6);

-- 5. Estado CANCELLED en room_service_status_enum
ALTER TYPE public.room_service_status_enum ADD VALUE IF NOT EXISTS 'CANCELLED';

-- 6. Índices compuestos para rendimiento
CREATE INDEX IF NOT EXISTS idx_reservations_room_status_dates
  ON public.reservations (room_id, status, scheduled_checkin, scheduled_checkout);

CREATE INDEX IF NOT EXISTS idx_reservations_pending_expires
  ON public.reservations (status, expires_at)
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_payments_reservation_status
  ON public.payments (reservation_id, status);

CREATE INDEX IF NOT EXISTS idx_account_charges_reservation
  ON public.account_charges (reservation_id);

CREATE INDEX IF NOT EXISTS idx_account_charges_origin_created
  ON public.account_charges (module_origin, created_at);

CREATE INDEX IF NOT EXISTS idx_operational_tasks_module_status_room
  ON public.operational_tasks (module_type, status, room_id);

