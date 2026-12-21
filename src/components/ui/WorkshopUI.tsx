/* ─────────────────────────────────────────────
   OpenMotors — Componentes compartidos de taller
   Cabecera de página, estados consistentes y progreso real de órdenes.
   ───────────────────────────────────────────── */

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CheckCircle2, Clock, PackageCheck, RefreshCw, Wrench,
  type LucideIcon,
} from 'lucide-react';
import Badge, { type BadgeVariant } from './Badge';
import Button from './Button';

/* ── Cabecera de pantalla: ubicación clara + acción principal destacada ── */
export function PageHeader({
  section,
  title,
  description,
  actions,
  meta,
}: {
  section?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-1">
      <div className="min-w-0 space-y-1">
        {section && (
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {section}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold text-slate-900 dark:text-white tracking-tight leading-tight">
            {title}
          </h1>
          {meta}
        </div>
        {description && (
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </header>
  );
}

/* ── Estados consistentes: carga, error o vacío con acción útil ── */
export function StateBlock({
  kind,
  title,
  description,
  icon: Icon,
  actionLabel,
  onAction,
  actionTo,
}: {
  kind: 'empty' | 'error' | 'loading';
  title: string;
  description?: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
  actionTo?: string;
}) {
  if (kind === 'loading') {
    return (
      <div role="status" className="om-surface p-8 text-center space-y-3">
        <div className="w-8 h-8 mx-auto rounded-full border-2 border-[#C81E2B] border-t-transparent animate-spin" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{title}</p>
        {description && <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
    );
  }

  const DisplayIcon = Icon ?? (kind === 'error' ? AlertTriangle : Wrench);

  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className="om-surface p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3"
    >
      <div
        className={`w-12 h-12 rounded-xl flex items-center justify-center ${
          kind === 'error'
            ? 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300'
            : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-300'
        }`}
      >
        <DisplayIcon size={22} aria-hidden="true" />
      </div>
      <div className="space-y-1 max-w-md">
        <p className="text-base font-bold text-slate-900 dark:text-white">{title}</p>
        {description && (
          <p className="text-sm text-slate-600 dark:text-slate-400">{description}</p>
        )}
      </div>
      {actionLabel && onAction && (
        <Button
          variant={kind === 'error' ? 'primary' : 'secondary'}
          onClick={onAction}
          icon={kind === 'error' ? <RefreshCw size={15} /> : undefined}
          className="mt-1"
        >
          {actionLabel}
        </Button>
      )}
      {actionLabel && actionTo && !onAction && (
        <Link
          to={actionTo}
          className="mt-1 inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-lg text-sm font-semibold bg-[#C81E2B] !text-white hover:bg-[#A11520] transition-colors"
        >
          {actionLabel}
        </Link>
      )}
    </div>
  );
}

/* ── Estados reales de orden (0..3) con icono, texto, color y siguiente paso ── */
export interface OrderStateMeta {
  value: number;
  label: string;
  shortLabel: string;
  clientLabel: string;
  clientExplain: string;
  nextStep: string;
  variant: BadgeVariant;
  icon: LucideIcon;
}

export const ORDER_STATES: OrderStateMeta[] = [
  {
    value: 0,
    label: 'Pendiente',
    shortLabel: 'Pendiente',
    clientLabel: 'Recibido en taller',
    clientExplain: 'Registramos el ingreso de tu vehículo y pronto iniciará la revisión.',
    nextStep: 'Completar recepción e iniciar revisión',
    variant: 'warning',
    icon: Clock,
  },
  {
    value: 1,
    label: 'En proceso',
    shortLabel: 'En proceso',
    clientLabel: 'En revisión y reparación',
    clientExplain: 'Nuestro equipo está trabajando en tu vehículo.',
    nextStep: 'Registrar avance, repuestos o control de calidad',
    variant: 'info',
    icon: Wrench,
  },
  {
    value: 2,
    label: 'Finalizada',
    shortLabel: 'Lista',
    clientLabel: 'Listo para retirar',
    clientExplain: 'El trabajo terminó. Puedes coordinar el retiro de tu vehículo.',
    nextStep: 'Confirmar cobro y registrar entrega al cliente',
    variant: 'success',
    icon: CheckCircle2,
  },
  {
    value: 3,
    label: 'Entregada',
    shortLabel: 'Entregada',
    clientLabel: 'Entregado',
    clientExplain: 'Tu vehículo fue entregado. Conservas aquí todo el historial y evidencias.',
    nextStep: 'Orden cerrada',
    variant: 'purple',
    icon: PackageCheck,
  },
];

export function getOrderStateMeta(estado: number): OrderStateMeta {
  return ORDER_STATES[estado] ?? ORDER_STATES[0];
}

export function OrderStatusBadge({
  estado,
  forClient = false,
  className,
}: {
  estado: number;
  forClient?: boolean;
  className?: string;
}) {
  const meta = getOrderStateMeta(estado);
  const Icon = meta.icon;
  return (
    <Badge variant={meta.variant} icon={<Icon size={13} />} className={className}>
      {forClient ? meta.clientLabel : meta.label}
    </Badge>
  );
}

/* ── Línea de progreso de los 4 estados reales del sistema ── */
export function OrderProgressBar({
  estado,
  forClient = false,
}: {
  estado: number;
  forClient?: boolean;
}) {
  const current = Math.max(0, Math.min(3, estado));
  const activeMeta = ORDER_STATES[current] ?? ORDER_STATES[0];
  const ActiveIcon = activeMeta.icon;

  return (
    <div>
      {/* Móvil (< sm): barra segmentada de 4 pasos + etiqueta completa del paso actual */}
      <div className="sm:hidden space-y-1.5" role="group" aria-label="Avance de la orden">
        <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
          {ORDER_STATES.map((step) => {
            const done = step.value < current;
            const active = step.value === current;
            return (
              <div
                key={step.value}
                className={`h-1.5 rounded-full transition-colors ${
                  done
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : active
                      ? 'bg-[#C81E2B]'
                      : 'bg-slate-200 dark:bg-white/10'
                }`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <ActiveIcon
              size={13}
              aria-hidden="true"
              className="shrink-0 text-[#C81E2B] dark:text-red-400"
            />
            <span className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
              {forClient ? activeMeta.clientLabel : activeMeta.label}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            Paso {current + 1}/{ORDER_STATES.length}
          </span>
        </div>
      </div>

      {/* Escritorio/tablet (>= sm): 4 columnas */}
      <ol className="hidden sm:grid grid-cols-4 gap-2" aria-label="Avance de la orden">
        {ORDER_STATES.map((step) => {
          const done = step.value < current;
          const active = step.value === current;
          const Icon = step.icon;
          return (
            <li
              key={step.value}
              aria-current={active ? 'step' : undefined}
              className="flex flex-col gap-1.5 min-w-0"
            >
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  done
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : active
                      ? 'bg-[#C81E2B]'
                      : 'bg-slate-200 dark:bg-white/10'
                }`}
              />
              <div className="flex items-center gap-1 min-w-0">
                <Icon
                  size={12}
                  aria-hidden="true"
                  className={`shrink-0 ${
                    done
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : active
                        ? 'text-[#C81E2B] dark:text-red-400'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span
                  className={`text-[11px] truncate ${
                    active
                      ? 'font-bold text-slate-900 dark:text-white'
                      : done
                        ? 'font-semibold text-emerald-800 dark:text-emerald-300'
                        : 'font-medium text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {forClient ? step.clientLabel : step.shortLabel}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
