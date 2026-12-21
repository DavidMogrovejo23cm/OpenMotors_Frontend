import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass, Home, Wrench } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { hasRouterHistory } from '../lib/navigation';

export default function NotFoundPage() {
  const { user, isCliente } = useAuth();
  const isAuthenticated = Boolean(user);
  const location = useLocation();
  const navigate = useNavigate();
  const homePath = !isAuthenticated ? '/login' : isCliente ? '/portal' : '/dashboard';
  const homeLabel = !isAuthenticated ? 'Ir a iniciar sesión' : isCliente ? 'Volver al portal' : 'Volver al inicio';

  const handleBack = () => {
    if (hasRouterHistory()) navigate(-1);
    else navigate(homePath, { replace: true });
  };

  return (
    <main className="min-h-screen bg-[var(--om-bg)] text-[var(--om-ink)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-[var(--om-surface)] border border-[var(--om-border)] rounded-xl p-5 sm:p-7 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-500/15 text-[#C81E2B] flex items-center justify-center mx-auto">
          <Compass size={24} aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#C81E2B]">Error 404</p>
          <h1 className="text-2xl font-extrabold tracking-tight">Página no encontrada</h1>
          <p className="text-sm text-[var(--om-muted)] leading-relaxed">
            La dirección <code className="px-1.5 py-0.5 rounded bg-[var(--om-surface-alt)] text-xs font-mono break-all">{location.pathname}</code> no existe o ya no está disponible en OpenMotors.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
          <Link
            to={homePath}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] px-4 rounded-lg bg-[#C81E2B] !text-white font-semibold text-sm hover:bg-[#A61722] transition-colors"
          >
            <Home size={16} aria-hidden="true" />
            {homeLabel}
          </Link>
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] px-4 rounded-lg border border-[var(--om-border)] bg-[var(--om-surface-alt)] text-[var(--om-ink)] font-semibold text-sm hover:border-slate-400 transition-colors"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Regresar
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--om-border)] flex items-center justify-center gap-1.5 text-xs text-[var(--om-subtle)]">
          <Wrench size={12} aria-hidden="true" />
          <span>OpenMotors · Gestión de taller</span>
        </div>
      </div>
    </main>
  );
}
