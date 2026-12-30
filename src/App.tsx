/* ─────────────────────────────────────────────
   OPENMOTORS — Enrutador principal
   React Router v7 + protección de rutas + guardas por rol + carga diferida
   ───────────────────────────────────────────── */

import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useOutletContext } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthProvider';
import { useAuth } from './contexts/AuthContext';
import { ToastProvider } from './components/ui/ToastProvider';
import ProtectedRoute from './components/layout/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';
import ErrorBoundary from './components/ui/ErrorBoundary';
import { useIntervalosStore } from './lib/intervalosStore';
import { canAccessModulo } from './lib/utils';

/* Entrada inmediata */
import LoginPage from './pages/auth/LoginPage';

/* Carga diferida por ruta para reducir el bundle inicial */
const RegisterPage          = lazy(() => import('./pages/auth/RegisterPage'));
const RecuperarPage         = lazy(() => import('./pages/auth/RecuperarPage'));
const EmailVerificationPage = lazy(() => import('./pages/auth/EmailVerificationPage'));
const PrivacidadPage        = lazy(() => import('./pages/legal/PrivacidadPage'));
const TerminosPage          = lazy(() => import('./pages/legal/TerminosPage'));

const OrdenPage             = lazy(() => import('./pages/taller/OrdenPage'));
const HerramientasPage      = lazy(() => import('./pages/herramientas/HerramientasPage'));
const EscaneoPage           = lazy(() => import('./pages/inventory/EscaneoPage'));
const DashboardPage         = lazy(() => import('./pages/dashboard/DashboardPage'));
const InventoryPage         = lazy(() => import('./pages/inventory/InventoryPage'));
const ProfilesPage          = lazy(() => import('./pages/profiles/ProfilesPage'));
const EmpleadoDetailPage    = lazy(() => import('./pages/profiles/EmpleadoDetailPage'));
const CarrosPage            = lazy(() => import('./pages/carros/CarrosPage'));
const CarroPerfilPage       = lazy(() => import('./pages/carros/CarroPerfilPage'));
const RecordsPage           = lazy(() => import('./pages/records/RecordsPage'));
const ClientesPage          = lazy(() => import('./pages/clientes/ClientesPage'));

const AlertasPage           = lazy(() => import('./pages/alertas/AlertasPage'));
const InvoicePage           = lazy(() => import('./pages/invoice/InvoicePage'));
const PortalClientePage     = lazy(() => import('./pages/portal/PortalClientePage'));
const SeguimientoPublicoPage = lazy(() => import('./pages/portal/SeguimientoPublicoPage'));
const MiCarroPage           = lazy(() => import('./pages/carro-cliente/MiCarroPage'));
const DiagnosticoPage       = lazy(() => import('./pages/diagnostico/DiagnosticoPage'));
const PagosPage             = lazy(() => import('./pages/pagos/PagosPage'));
const ContabilidadPage      = lazy(() => import('./pages/contabilidad/ContabilidadPage'));
const ProveedoresPage       = lazy(() => import('./pages/proveedores/ProveedoresPage'));
const PersonalPage          = lazy(() => import('./pages/personal/PersonalPage'));
const AjustesPage           = lazy(() => import('./pages/settings/AjustesPage'));
const MetodologiaPage       = lazy(() => import('./pages/metodologia/MetodologiaPage'));
const IntervalosMantenimientoPage = lazy(() => import('./pages/settings/IntervalosMantenimientoPage'));
const NotFoundPage          = lazy(() => import('./pages/NotFoundPage'));

function PageLoader() {
  return (
    <div role="status" className="min-h-[40vh] flex items-center justify-center p-6 text-sm text-slate-500">
      Cargando módulo…
    </div>
  );
}

/* ─── Guarda de roles ─────────────────────────────────────────────────────────
   Redirige a /portal (clientes) o /dashboard (staff) si no tiene rol requerido.
   Debe usarse siempre dentro de <ProtectedRoute> (token garantizado).
   ──────────────────────────────────────────────────────────────────────────── */
function RequireRole({ roles }: { roles: Array<'admin' | 'mecanico' | 'cliente'> }) {
  const outletContext = useOutletContext();
  const { isAdmin, isMecanico, isCliente } = useAuth();
  const allowed =
    (roles.includes('admin') && isAdmin) ||
    (roles.includes('mecanico') && isMecanico) ||
    (roles.includes('cliente') && isCliente);
  const fallback = !isAdmin && !isMecanico && isCliente ? '/portal' : '/dashboard';
  return allowed ? <Outlet context={outletContext} /> : <Navigate to={fallback} replace />;
}

function RequireModule({ modulo }: { modulo: string }) {
  const outletContext = useOutletContext();
  const { user, isAdmin, isMecanico, isCliente } = useAuth();
  const fallback = !isAdmin && !isMecanico && isCliente ? '/portal' : '/dashboard';
  return canAccessModulo(user?.permisos, modulo, isAdmin, isMecanico)
    ? <Outlet context={outletContext} />
    : <Navigate to={fallback} replace />;
}

function HomeRedirect() {
  const { user, isAdmin, isMecanico, isCliente } = useAuth();
  const target = user && !isAdmin && !isMecanico && isCliente ? '/portal' : '/dashboard';
  return <Navigate to={target} replace />;
}

function IntervalosSync() {
  const { user, token } = useAuth();
  const fetchParametros = useIntervalosStore(s => s.fetchParametros);

  useEffect(() => {
    if (!user || !token) return;
    void fetchParametros();
  }, [user, token, fetchParametros]);

  return null;
}

export default function App() {
  useEffect(() => {
    (window as Window & { __openMotorsBootDone?: () => void }).__openMotorsBootDone?.();
  }, []);

  return (
    <AuthProvider>
      <IntervalosSync />
      <ToastProvider>
        <BrowserRouter>
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* ── Rutas públicas ───────────────────────────────────────── */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/registro" element={<RegisterPage />} />
                <Route path="/recuperar" element={<div className="gallery-public"><RecuperarPage /></div>} />
                <Route path="/verificar-email" element={<div className="gallery-public"><EmailVerificationPage /></div>} />
                <Route path="/privacidad" element={<div className="gallery-public"><PrivacidadPage /></div>} />
                <Route path="/terminos" element={<div className="gallery-public"><TerminosPage /></div>} />
                <Route path="/seguimiento/:token" element={<SeguimientoPublicoPage />} />

                {/* ── Rutas protegidas (requieren JWT) ─────────────────────── */}
                <Route element={<ProtectedRoute />}>
                  <Route element={<AppLayout />}>

                    {/* Accesibles para TODOS los roles autenticados */}
                    <Route path="/invoice/:id" element={<InvoicePage />} />
                    <Route path="/ordenes/:id" element={<OrdenPage />} />
                    <Route path="/portal" element={<PortalClientePage />} />
                    <Route path="/mi-carro" element={<MiCarroPage />} />
                    <Route path="/ajustes" element={<AjustesPage />} />

                    {/* Solo ADMIN + MECÁNICO */}
                    <Route element={<RequireRole roles={['admin', 'mecanico']} />}>
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/herramientas" element={<HerramientasPage />} />
                      <Route path="/personal" element={<PersonalPage />} />
                      <Route path="/metodologia" element={<MetodologiaPage />} />
                      <Route path="/ajustes/intervalos" element={<IntervalosMantenimientoPage />} />
                      <Route element={<RequireModule modulo="carros" />}>
                        <Route path="/carros" element={<CarrosPage />} />
                        <Route path="/carros/:id" element={<CarroPerfilPage />} />
                      </Route>
                      <Route element={<RequireModule modulo="registros" />}>
                        <Route path="/registros" element={<RecordsPage />} />
                      </Route>
                      <Route element={<RequireModule modulo="inventario" />}>
                        <Route path="/inventario" element={<InventoryPage />} />
                      </Route>
                      <Route element={<RequireModule modulo="alertas" />}>
                        <Route path="/alertas" element={<AlertasPage />} />
                      </Route>
                      <Route element={<RequireModule modulo="diagnostico" />}>
                        <Route path="/diagnostico" element={<DiagnosticoPage />} />
                      </Route>
                      <Route element={<RequireModule modulo="proveedores" />}>
                        <Route path="/proveedores" element={<ProveedoresPage />} />
                      </Route>
                      <Route element={<RequireModule modulo="clientes" />}>
                        <Route path="/clientes" element={<ClientesPage />} />
                      </Route>
                    </Route>

                    {/* ADMIN + MECÁNICO: contabilidad (mecánico ve solo sus datos) */}
                    <Route element={<RequireRole roles={['admin', 'mecanico']} />}>
                      <Route element={<RequireModule modulo="contabilidad" />}>
                        <Route path="/contabilidad" element={<ContabilidadPage />} />
                      </Route>
                    </Route>

                    {/* ADMIN + MECÁNICO con permisos de inventario */}
                    <Route element={<RequireRole roles={['admin', 'mecanico']} />}>
                      <Route element={<RequireModule modulo="escaneo" />}>
                        <Route path="/inventario/escaneo" element={<EscaneoPage />} />
                      </Route>
                    </Route>

                    {/* Solo ADMIN */}
                    <Route element={<RequireRole roles={['admin']} />}>
                      <Route path="/usuarios" element={<ProfilesPage />} />
                      <Route path="/perfiles" element={<Navigate to="/usuarios" replace />} />
                      <Route path="/perfiles/:id" element={<EmpleadoDetailPage />} />
                      <Route path="/pagos" element={<PagosPage />} />
                    </Route>

                  </Route>
                </Route>

                {/* ── Redirecciones y 404 ──────────────────────────────────── */}
                <Route path="/" element={<HomeRedirect />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
