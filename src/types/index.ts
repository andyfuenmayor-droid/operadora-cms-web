export type PlanType = 'basico' | 'profesional' | 'elite';

export interface UserProfile {
  id: string;
  email: string;
  nombre?: string;
  nombre_banca?: string;
  banca?: string;
  plan?: string;
  status?: string;
  fecha_inicio?: string;
  fecha_vencimiento?: string;
  role?: string;
  rol?: string;
  limite_agencias?: number;
  estado?: string;
}

export interface SubUserAccess {
  id: string;
  email: string;
  parent_id: string;
  rol: string;
  accesos: string[];
}

export interface UserSession {
  id: string; // real auth id
  effectiveId: string; // parent_id if sub-user, otherwise real id
  email: string;
  nombre?: string;
  isSubUser: boolean;
  role: string;
  plan: PlanType;
  profile: UserProfile | null;
  subUserAccess: SubUserAccess | null;
}

export interface SystemCycle {
  desde: string; // YYYY-MM-DD
  hasta: string; // YYYY-MM-DD
  tipo: 'SEMANAL' | 'DIARIO';
  semana: string;
}

export interface CuadreDiarioConfig {
  tipos_transaccion: string[];
  permitir_agencia_acceso: boolean;
  fondos_iniciales: Record<string, number>;
  denominaciones_por_moneda: Record<string, number[]>;
}

export interface Agency {
  id: number;
  nombre_agencia: string;
  comision?: number;
  participacion_ag?: number;
  condiciones_sistemas?: Record<string, any> | string;
  monedas?: string;
  sistemas?: string;
  cuentas_asignadas?: string;
  usuario_taquilla?: string;
  clave_taquilla?: string;
  saldo_inicial_bs?: number;
  saldo_inicial_usd?: number;
  saldo_inicial_cop?: number;
  saldos_iniciales?: Record<string, number> | string;
  saldos_iniciales_json?: Record<string, number> | string;
  grupo_id?: number | null;
  grupo_nombre?: string | null;
  cuadre_diario_activo?: boolean;
  cuadre_diario_config?: CuadreDiarioConfig | string | null;
  user_id?: string;
  created_at?: string;
}

export interface Grupo {
  id: number;
  user_id?: string;
  nombre_grupo: string;
  codigo?: string;
  responsable?: string;
  telefono?: string;
  email_acceso?: string;
  password_acceso?: string;
  monedas?: string;
  comision_pct_default?: number;
  participacion_pct_default?: number;
  condiciones_sistemas?: Record<string, any> | string;
  saldo_inicial_bs?: number;
  saldo_inicial_usd?: number;
  saldo_inicial_cop?: number;
  saldos_iniciales_json?: Record<string, number> | string;
  agencias_ids?: number[];
  activo?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PagoGrupo {
  id?: number;
  user_id?: string;
  grupo_id?: number;
  grupo_nombre: string;
  fecha: string;
  moneda: string;
  monto: number;
  tipo_pago: 'LIQUIDACION_GRUPO' | 'ABONO_GRUPO' | 'ADELANTO_GRUPO' | string;
  metodo?: string;
  banco?: string;
  referencia?: string;
  observaciones?: string;
  created_at?: string;
}

export interface TaquillaUser {
  id: string | number;
  usuario: string;
  clave?: string;
  nombre_cajero?: string;
  rol: 'cajero' | 'supervisor' | 'supervisor_taquilla' | 'agencia';
  agencia_id?: number | null;
  agencias_asignadas?: number[] | string | null;
  user_id?: string;
  activo: boolean;
  created_at?: string;
}

export interface BetSystem {
  id: number;
  nombre_sistema: string;
  comision_comercializador?: number;
  participacion_comercializador?: number;
  saldo_inicial_bs?: number;
  saldo_inicial_usd?: number;
  saldo_inicial_cop?: number;
  saldos_iniciales?: Record<string, number> | string;
  user_id?: string;
  created_at?: string;
  activo?: boolean;
}

export interface Currency {
  id: number;
  nombre_moneda: string;
  Nombre_Moneda?: string;
  simbolo?: string;
  Simbolo?: string;
  user_id?: string;
  created_at?: string;
  activo?: boolean;
}

export interface MasterSystem {
  id?: number;
  nombre_sistema: string;
  col_agencia: string;
  col_venta: string;
  col_premio: string;
  descripcion?: string;
  icono?: string;
  creado_por_user_id?: string;
}

export interface MasterCurrency {
  id?: number;
  codigo: string;
  nombre: string;
  simbolo: string;
  decimales: number;
  es_base?: boolean;
  icono?: string;
  creado_por_user_id?: string;
}

export interface BankAccount {
  id: number;
  banco: string;
  titular: string;
  numero_cuenta: string;
  moneda: string;
  tipo_cuenta?: string;
  agencia_asignada?: string;
  saldo_inicial?: number;
  estatus?: string;
  user_id?: string;
  metodos_aceptados?: string;
}

export interface PaymentDevice {
  id: number;
  nombre_dispositivo?: string;
  alias?: string;
  alias_nombre?: string;
  tipo_dispositivo: string;
  serial_tid?: string;
  cuenta_asociada?: string;
  agencia_asignada?: string;
  moneda: string;
  estatus?: string;
  notas?: string;
  user_id?: string;
}

export interface Collector {
  id: number;
  nombre: string;
  usuario: string;
  clave?: string;
  telefono?: string;
  cedula_identidad?: string;
  activo: boolean;
  user_id?: string;
  created_at?: string;
}

export interface ConfirmationTransaction {
  id: number;
  tabla: string;
  origen_tabla?: string;
  categoria: string;
  fecha: string;
  agencia: string;
  cajero_id?: string;
  cajero_nombre?: string;
  metodo: string;
  banco?: string;
  monto: number;
  moneda: string;
  referencia: string;
  concepto: string;
  pagador: string;
  pos_o_cuenta?: string;
  confirmado: boolean;
  confirmado_por?: string | null;
  rechazado: boolean;
  rechazado_por?: string | null;
  motivo_rechazo?: string | null;
  fecha_rechazo?: string | null;
  cobrador_nombre?: string;
  qr_token?: string;
  is_cobrador?: boolean;
  estado_raw?: string;
  liquidado_admin?: boolean;
  fecha_escaneo_cobrador?: string;
  created_at?: string;
}

export interface DailySaleItem {
  id: number;
  fecha: string;
  agencia: string;
  sistema: string;
  moneda: string;
  venta?: number;
  monto_venta?: number;
  comision: number;
  premios?: number;
  monto_premios?: number;
  neto?: number;
  util_op?: number;
  util_ag?: number;
  cerrado?: boolean;
  user_id?: string;
}

export interface DailyExpenseItem {
  id: number;
  fecha: string;
  agencia: string;
  concepto: string;
  descripcion?: string;
  monto: number;
  moneda: string;
  confirmado?: boolean;
  rechazado?: boolean;
  motivo_rechazo?: string;
  comprobante_url?: string;
  user_id?: string;
  cajero_id?: string;
}

export type ModuleId =
  | 'Inicio'
  | 'Confirmaciones'
  | 'Confirmados'
  | 'Rep. Confirmaciones'
  | 'Pizarra Confirmaciones'
  | 'Agencias'
  | 'Grupos'
  | 'Cobradores'
  | 'Sistemas'
  | 'Monedas'
  | 'Cuentas Bancarias'
  | 'Cargar Ventas'
  | 'Pagos Agencias'
  | 'Gastos Agencias'
  | 'Gastos por Agencia'
  | 'Saldo Agencias'
  | 'Venta Real'
  | 'Pagos a Proveedores'
  | 'Pagos a Operador'
  | 'Venta Operadora'
  | 'Reporte Proveedores'
  | 'Reporte Operadora'
  | 'Cierre Operadora'
  | 'Config. Proveedores'
  | 'Gastos Administrativos'
  | 'Cierre '
  | 'Auditoría'
  | 'Ajustes'
  | 'Usuarios';
