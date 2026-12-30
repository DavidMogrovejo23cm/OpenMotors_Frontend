import { Link } from 'react-router-dom';
import { CheckCircle2, ArrowRight, UserPlus } from 'lucide-react';

export default function EmailVerificationPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-[#0B0E14]">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11151E] p-6 sm:p-8 shadow-sm space-y-5 text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
          <CheckCircle2 size={24} aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Verificación de correo
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            En OpenMotors tu cuenta queda activa automáticamente al completar el registro, sin necesidad de un paso adicional de verificación por correo.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Link
            to="/login"
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C81E2B] !text-white text-sm font-bold hover:bg-[#A11520] transition-colors"
          >
            Iniciar sesión <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <Link
            to="/registro"
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-white/[0.08] transition-colors"
          >
            <UserPlus size={16} aria-hidden="true" /> Crear cuenta
          </Link>
        </div>
      </section>
    </main>
  );
}
