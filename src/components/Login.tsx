import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Shield, ArrowRight, MessageSquare, Mail, Lock, ShieldCheck, Building2, Activity } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Logo } from './Common/Logo';
import { ThemeToggle } from './Common/ThemeToggle';

export const Login: React.FC = () => {
  const { login } = useAuth();

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loadingLogin, setLoadingLogin] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setLoginError('Por favor ingrese correo y contraseña.');
      return;
    }

    setLoadingLogin(true);
    setLoginError(null);

    const res = await login(email, password);
    if (!res.success) {
      setLoginError(res.message || 'Error de autenticación.');
      setLoadingLogin(false);
    } else {
      confetti({ particleCount: 40, spread: 60, origin: { y: 0.8 } });
    }
  };

  const renderWhatsAppBanner = () => (
    <a
      href="https://wa.me/19542259188?text=Hola%2C%20necesito%20atenci%C3%B3n%20y%20soporte%20en%20Multibanca%20Express"
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 hover:border-indigo-300 dark:hover:border-indigo-500/40 transition-colors cursor-pointer group"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200/80 dark:border-white/10 flex items-center justify-center shrink-0">
          <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 dark:text-zinc-50 truncate">
            ¿Necesitas soporte técnico?
          </div>
          <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400 truncate mt-0.5">
            WhatsApp: +1 (954) 225-9188
          </div>
        </div>
      </div>
      <span className="text-[11px] font-semibold px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 shrink-0 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
        Chatear
      </span>
    </a>
  );

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-50 transition-colors">
      {/* LEFT PANEL: Sober Neo-Banking Form */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white dark:bg-zinc-950">
        <div className="flex items-center justify-between">
          <Logo className="h-9 w-auto" />
          <ThemeToggle />
        </div>

        <div className="w-full max-w-sm mx-auto my-auto py-8 space-y-6">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-zinc-900 border border-slate-200/80 dark:border-white/10 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400 mb-3">
              <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" strokeWidth={1.75} />
              <span>Control Maestro CRM</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
              Acceso a Operadora
            </h1>
            <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
              Ingrese sus credenciales autorizadas para gestionar su banca.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Correo de Suscriptor / Usuario
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="ejemplo@tubanca.com"
                  className="w-full rounded-lg pl-10 pr-3.5 py-2.5 text-sm bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-zinc-50 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 dark:text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••••••"
                  className="w-full rounded-lg pl-10 pr-3.5 py-2.5 text-sm font-mono bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-zinc-50 placeholder-slate-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all"
                />
              </div>
            </div>

            {loginError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 text-xs font-medium flex items-center gap-2">
                <Shield className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loadingLogin}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loadingLogin ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Ingresar al Panel</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </>
              )}
            </button>
          </form>

          {renderWhatsAppBanner()}
        </div>

        <footer className="text-xs text-slate-400 dark:text-zinc-500 flex items-center justify-between">
          <span>Multibanca Express SaaS</span>
          <span className="font-mono">v3.0</span>
        </footer>
      </div>

      {/* RIGHT PANEL: Midnight Indigo Architectural Surface (Desktop Only) */}
      <div className="hidden lg:flex flex-col justify-between p-14 bg-slate-950 text-white relative overflow-hidden">
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 80% 20%, rgba(79, 70, 229, 0.24), transparent 55%), radial-gradient(circle at 20% 85%, rgba(37, 99, 235, 0.16), transparent 50%)',
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <Logo className="h-9 w-auto" variant="dark" />
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-medium text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Conexión Cifrada SSL
          </span>
        </div>

        <div className="relative z-10 max-w-md space-y-6 my-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-indigo-500/15 border border-indigo-400/25 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
            <Activity className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Infraestructura SaaS Operadoras</span>
          </div>

          <h2 className="text-3xl font-semibold tracking-tight leading-tight text-white">
            Tesorería, confirmaciones y cierre semanal en un solo ledger.
          </h2>

          <p className="text-sm text-slate-400 leading-relaxed">
            Supervise agencias, liquidaciones multidivisa, recaudación en ruta y auditorías de cierre con trazabilidad contable en tiempo real.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="p-4 rounded-xl bg-white/[0.04] border border-white/10">
              <div className="text-xs text-slate-400">Conciliación</div>
              <div className="text-sm font-semibold text-white mt-1">Multidivisa en Vivo</div>
            </div>
            <div className="p-4 rounded-xl bg-white/[0.04] border border-white/10">
              <div className="text-xs text-slate-400">Auditoría</div>
              <div className="text-sm font-semibold text-white mt-1">Actas Inmutables</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500 border-t border-white/10 pt-5">
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" strokeWidth={1.75} />
            Canal Cifrado 256-Bit
          </span>
          <span className="font-mono text-slate-400">V3.0 · CONTROL MAESTRO</span>
        </div>
      </div>
    </div>
  );
};

export default Login;
