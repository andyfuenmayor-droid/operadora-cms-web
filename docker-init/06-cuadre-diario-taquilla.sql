-- ==============================================================================
-- Migración 06: Cuadre Diario, Conteo de Transacciones, Contador de Billetes
--               y Caja Interna de Taquilla (100% Aislado del Cierre CMS)
-- Proyecto: Operadora CMS / Taquilla Web POS (Multibanca Express)
-- Compatible con: PostgreSQL 17 (DigitalOcean Docker) y Supabase (PostgREST / RLS)
-- ==============================================================================

-- 1. Configuración de Cuadre Diario y Caja Interna por Agencia
ALTER TABLE IF EXISTS public.agencias
  ADD COLUMN IF NOT EXISTS cuadre_diario_activo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cuadre_diario_config JSONB NOT NULL DEFAULT '{
    "tipos_transaccion": ["EFECTIVO", "PAGO_MOVIL", "PUNTO_VENTA", "TRANSFERENCIA", "ZELLE"],
    "permitir_agencia_acceso": true,
    "fondos_iniciales": {},
    "denominaciones_por_moneda": {
      "BS": [500, 200, 100, 50, 20, 10, 5, 1],
      "USD": [100, 50, 20, 10, 5, 2, 1],
      "COP": [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500]
    }
  }'::jsonb;

-- 2. Soporte Multi-Taquilla y rol supervisor_taquilla en taquilla_usuarios
ALTER TABLE IF EXISTS public.taquilla_usuarios
  ADD COLUMN IF NOT EXISTS agencias_asignadas JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE IF EXISTS public.taquilla_usuarios
  ALTER COLUMN rol TYPE VARCHAR(40),
  ALTER COLUMN agencia_id DROP NOT NULL;

ALTER TABLE IF EXISTS public.taquilla_usuarios
  DROP CONSTRAINT IF EXISTS taquilla_usuarios_rol_check;

ALTER TABLE IF EXISTS public.taquilla_usuarios
  ADD CONSTRAINT taquilla_usuarios_rol_check
  CHECK (rol::text = ANY (ARRAY[
    'cajero'::text,
    'supervisor'::text,
    'supervisor_taquilla'::text,
    'agencia'::text,
    'admin'::text,
    'cobrador'::text,
    'grupo'::text
  ]));

ALTER TABLE IF EXISTS public.taquilla_usuarios
  DROP CONSTRAINT IF EXISTS taquilla_usuarios_agencia_id_fkey;

ALTER TABLE IF EXISTS public.taquilla_usuarios
  ADD CONSTRAINT taquilla_usuarios_agencia_id_fkey
  FOREIGN KEY (agencia_id) REFERENCES public.agencias(id) ON DELETE SET NULL;

-- 3. Tabla de Jornadas Diarias y Arqueo de Caja Interna / Billetes
CREATE TABLE IF NOT EXISTS public.taq_cuadre_jornadas (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    agencia_id BIGINT,
    agencia TEXT NOT NULL,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    estado TEXT NOT NULL DEFAULT 'ABIERTA',
    fondos_iniciales_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    desglose_billetes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    efectivo_contado_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    resumen_cierre_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    abierta_por TEXT,
    cerrada_por TEXT,
    fecha_cierre TIMESTAMPTZ,
    observaciones TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_taq_cuadre_jornada UNIQUE (user_id, agencia, fecha)
);

CREATE INDEX IF NOT EXISTS idx_taq_cuadre_jornadas_user_ag_fecha
  ON public.taq_cuadre_jornadas(user_id, agencia, fecha);

-- 4. Tabla de Carga de Ventas Diarias (solo uso interno de la taquilla)
CREATE TABLE IF NOT EXISTS public.taq_cuadre_ventas (
    id BIGSERIAL PRIMARY KEY,
    jornada_id BIGINT REFERENCES public.taq_cuadre_jornadas(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    agencia_id BIGINT,
    agencia TEXT NOT NULL,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    sistema TEXT NOT NULL,
    moneda TEXT NOT NULL,
    monto_venta NUMERIC(15,2) NOT NULL DEFAULT 0,
    monto_comision NUMERIC(15,2) NOT NULL DEFAULT 0,
    monto_premios NUMERIC(15,2) NOT NULL DEFAULT 0,
    monto_anulaciones NUMERIC(15,2) NOT NULL DEFAULT 0,
    cantidad_tickets INTEGER NOT NULL DEFAULT 0,
    turno TEXT DEFAULT 'MAÑANA',
    nombre_vendedor TEXT,
    observacion TEXT,
    registrado_por TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE IF EXISTS public.taq_cuadre_ventas
  ADD COLUMN IF NOT EXISTS monto_comision NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monto_premios NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS turno TEXT DEFAULT 'MAÑANA',
  ADD COLUMN IF NOT EXISTS nombre_vendedor TEXT;

CREATE INDEX IF NOT EXISTS idx_taq_cuadre_ventas_jornada ON public.taq_cuadre_ventas(jornada_id);
CREATE INDEX IF NOT EXISTS idx_taq_cuadre_ventas_user_ag_fecha
  ON public.taq_cuadre_ventas(user_id, agencia, fecha);

-- 5. Tabla de Conteo y Registro de Transacciones por Tipo y Moneda
CREATE TABLE IF NOT EXISTS public.taq_cuadre_transacciones (
    id BIGSERIAL PRIMARY KEY,
    jornada_id BIGINT REFERENCES public.taq_cuadre_jornadas(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    agencia_id BIGINT,
    agencia TEXT NOT NULL,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    tipo_transaccion TEXT NOT NULL,
    moneda TEXT NOT NULL,
    cantidad INTEGER NOT NULL DEFAULT 1,
    monto NUMERIC(15,2) NOT NULL DEFAULT 0,
    referencia TEXT,
    nota TEXT,
    registrado_por TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_taq_cuadre_tx_jornada ON public.taq_cuadre_transacciones(jornada_id);
CREATE INDEX IF NOT EXISTS idx_taq_cuadre_tx_user_ag_fecha
  ON public.taq_cuadre_transacciones(user_id, agencia, fecha);

-- 6. Tabla de Movimientos de Caja Interna, Gastos Internos y Pagos de Premios
CREATE TABLE IF NOT EXISTS public.taq_cuadre_movimientos_caja (
    id BIGSERIAL PRIMARY KEY,
    jornada_id BIGINT REFERENCES public.taq_cuadre_jornadas(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    agencia_id BIGINT,
    agencia TEXT NOT NULL,
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    categoria TEXT NOT NULL, -- 'PREMIO' | 'GASTO' | 'CAJA_INGRESO' | 'CAJA_RETIRO'
    canal TEXT NOT NULL DEFAULT 'EFECTIVO', -- 'EFECTIVO' | 'PAGO_MOVIL' | 'TRANSFERENCIA' | 'ZELLE' | 'PUNTO_VENTA'
    moneda TEXT NOT NULL,
    monto NUMERIC(15,2) NOT NULL DEFAULT 0,
    concepto TEXT NOT NULL,
    sistema TEXT,
    referencia TEXT,
    registrado_por TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_taq_cuadre_mov_jornada ON public.taq_cuadre_movimientos_caja(jornada_id);
CREATE INDEX IF NOT EXISTS idx_taq_cuadre_mov_user_ag_fecha
  ON public.taq_cuadre_movimientos_caja(user_id, agencia, fecha);

-- 7. Habilitar RLS y políticas permisivas compatibles con PostgREST/Supabase
ALTER TABLE IF EXISTS public.taq_cuadre_jornadas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.taq_cuadre_ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.taq_cuadre_transacciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.taq_cuadre_movimientos_caja ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'taq_cuadre_jornadas' AND policyname = 'taq_cuadre_jornadas_allow_all') THEN
        CREATE POLICY taq_cuadre_jornadas_allow_all ON public.taq_cuadre_jornadas FOR ALL USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'taq_cuadre_ventas' AND policyname = 'taq_cuadre_ventas_allow_all') THEN
        CREATE POLICY taq_cuadre_ventas_allow_all ON public.taq_cuadre_ventas FOR ALL USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'taq_cuadre_transacciones' AND policyname = 'taq_cuadre_transacciones_allow_all') THEN
        CREATE POLICY taq_cuadre_transacciones_allow_all ON public.taq_cuadre_transacciones FOR ALL USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'taq_cuadre_movimientos_caja' AND policyname = 'taq_cuadre_movimientos_caja_allow_all') THEN
        CREATE POLICY taq_cuadre_movimientos_caja_allow_all ON public.taq_cuadre_movimientos_caja FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- 8. Grants seguros para roles PostgREST si existen
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        GRANT ALL ON TABLE public.taq_cuadre_jornadas, public.taq_cuadre_ventas, public.taq_cuadre_transacciones, public.taq_cuadre_movimientos_caja TO anon;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT ALL ON TABLE public.taq_cuadre_jornadas, public.taq_cuadre_ventas, public.taq_cuadre_transacciones, public.taq_cuadre_movimientos_caja TO authenticated;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT ALL ON TABLE public.taq_cuadre_jornadas, public.taq_cuadre_ventas, public.taq_cuadre_transacciones, public.taq_cuadre_movimientos_caja TO service_role;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';
