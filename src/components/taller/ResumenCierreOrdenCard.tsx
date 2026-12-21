import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
  Package,
  Stethoscope,
  Wrench,
} from 'lucide-react';
import Badge, { type BadgeVariant } from '../ui/Badge';
import type { OrderTabKey, ResumenCierreOrden } from '../../lib/ordenFormHelpers';
import { fmtDate, fmtMoney } from '../../lib/utils';

const TAREA_ESTADO_META: Record<
  'PENDIENTE' | 'EN_PROCESO' | 'COMPLETADO' | 'CANCELADO',
  { label: string; variant: BadgeVariant }
> = {
  PENDIENTE: { label: 'Pendiente', variant: 'danger' },
  EN_PROCESO: { label: 'En proceso', variant: 'warning' },
  COMPLETADO: { label: 'Completado', variant: 'success' },
  CANCELADO: { label: 'Cancelado', variant: 'default' },
};

const DANO_ESTADO_META: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDIENTE: { label: 'Pendiente de respuesta', variant: 'warning' },
  APROBADO: { label: 'Aprobado', variant: 'success' },
  RECHAZADO: { label: 'Rechazado', variant: 'default' },
};

const REC_PRIORIDAD_META: Record<'URGENTE' | 'PREVENTIVA' | 'INFORMATIVA', { label: string; variant: BadgeVariant }> = {
  URGENTE: { label: 'Urgente', variant: 'danger' },
  PREVENTIVA: { label: 'Preventiva', variant: 'warning' },
  INFORMATIVA: { label: 'Informativa', variant: 'info' },
};

export function ResumenCierreOrdenCard({
  resumen,
  onNavigateTab,
}: {
  resumen: ResumenCierreOrden;
  onNavigateTab: (tab: OrderTabKey) => void;
}) {
  const { diagnostico, avances, repuestos, tareas, danos, recomendaciones, bloqueosCalidad, puedeGuardarCalidad } = resumen;

  return (
    <section className="gm-card-d rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Resumen del trabajo realizado</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verificación rápida de diagnóstico, avances, repuestos, tareas, daños adicionales y recomendaciones antes de cerrar.
          </p>
        </div>
        {puedeGuardarCalidad ? (
          <Badge variant="success">Listo para control de calidad</Badge>
        ) : (
          <Badge variant="warning">
            {bloqueosCalidad.length} pendiente{bloqueosCalidad.length === 1 ? '' : 's'} antes de calidad
          </Badge>
        )}
      </div>

      {/* Aviso destacado cuando existen tareas abiertas o daños sin responder */}
      {tareas.avisoTipo === 'BLOQUEO_ABIERTAS' && (
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-red-800 dark:text-red-200">
          <span className="flex items-center gap-2 font-semibold">
            <AlertTriangle size={15} className="shrink-0" />
            {tareas.avisoTexto}
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab('trabajo')}
            className="font-bold underline underline-offset-2 shrink-0"
          >
            Ir a Trabajo
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* 1. Diagnóstico de ingreso */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Stethoscope size={14} /> Diagnóstico de ingreso
            </h3>
            {diagnostico.registrado ? (
              <Badge variant="info">{diagnostico.origen}</Badge>
            ) : (
              <Badge variant="default">Sin registro</Badge>
            )}
          </div>
          {diagnostico.registrado ? (
            <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {diagnostico.observaciones ? (
                <p className="leading-relaxed">{diagnostico.observaciones}</p>
              ) : (
                <p className="opacity-65">Sin observaciones generales anotadas.</p>
              )}
              {(diagnostico.escaner || diagnostico.codigosDtc) && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {diagnostico.escaner ? `Escáner: ${diagnostico.escaner}` : ''}
                  {diagnostico.escaner && diagnostico.codigosDtc ? ' · ' : ''}
                  {diagnostico.codigosDtc ? `DTC: ${diagnostico.codigosDtc}` : ''}
                </p>
              )}
              {diagnostico.detalles.length > 0 && (
                <ul className="pt-1 space-y-1 border-t border-slate-200/70 dark:border-white/10">
                  {diagnostico.detalles.slice(0, 4).map((d, idx) => (
                    <li key={`${d.parte}-${idx}`} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate">
                        <strong>{d.parte}</strong>
                        {d.observacion ? ` — ${d.observacion}` : ''}
                      </span>
                      <span className="shrink-0 font-semibold uppercase opacity-75">{d.estado}</span>
                    </li>
                  ))}
                  {diagnostico.detalles.length > 4 && (
                    <li className="text-[11px] opacity-60">+{diagnostico.detalles.length - 4} punto(s) revisado(s) más</li>
                  )}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">No se ha registrado diagnóstico en Ingreso.</p>
          )}
        </div>

        {/* 2. Avances del trabajo */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Wrench size={14} /> Avances del trabajo
            </h3>
            {avances.total > 0 ? (
              <Badge variant="success">
                {avances.total} registro{avances.total === 1 ? '' : 's'} · {avances.horasTotales} h
              </Badge>
            ) : (
              <Badge variant="warning">Sin avances</Badge>
            )}
          </div>
          {avances.total > 0 ? (
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {avances.items.slice(0, 4).map(av => (
                <li key={av.id} className="border-b last:border-0 border-slate-200/60 dark:border-white/10 pb-1.5 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {fmtDate(av.fecha)}
                      {av.mecanico ? ` · ${av.mecanico}` : ''}
                    </span>
                    <span className="font-semibold tabular-nums">{av.horas} h</span>
                  </div>
                  <p className="mt-0.5 leading-snug">{av.descripcion}</p>
                </li>
              ))}
              {avances.items.length > 4 && (
                <li className="text-[11px] opacity-60">+{avances.items.length - 4} avance(s) registrado(s) más</li>
              )}
            </ul>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Aún no se registran avances en bitácora.</span>
              <button type="button" onClick={() => onNavigateTab('trabajo')} className="font-bold underline text-slate-700 dark:text-slate-200">
                Registrar
              </button>
            </div>
          )}
        </div>

        {/* 3. Repuestos utilizados */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <Package size={14} /> Repuestos utilizados
            </h3>
            {repuestos.seUtilizaron ? (
              <Badge variant="success">
                {repuestos.items.length} ítem{repuestos.items.length === 1 ? '' : 's'} ({repuestos.totalUnidades} u.)
              </Badge>
            ) : (
              <Badge variant="default">No se utilizaron</Badge>
            )}
          </div>
          {repuestos.seUtilizaron ? (
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {repuestos.items.map(rep => (
                <li key={rep.key} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">
                    <strong>{rep.nombre}</strong> · {rep.cantidad} {rep.unidad}{' '}
                    <span className="text-[11px] opacity-60">({rep.origen === 'BODEGA' ? 'Bodega' : 'Externo'})</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{fmtMoney(rep.subtotal)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">No se utilizaron repuestos en esta orden.</p>
          )}
        </div>

        {/* 4. Lista de tareas */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <ClipboardList size={14} /> Lista de tareas
            </h3>
            {tareas.avisoTipo === 'BLOQUEO_ABIERTAS' ? (
              <Badge variant="danger">{tareas.abiertas} abierta{tareas.abiertas === 1 ? '' : 's'}</Badge>
            ) : tareas.avisoTipo === 'CON_CANCELADAS' ? (
              <Badge variant="info">
                {tareas.completadas} comp. · {tareas.canceladas} canc.
              </Badge>
            ) : tareas.avisoTipo === 'COMPLETADAS' ? (
              <Badge variant="success">
                {tareas.completadas}/{tareas.total} completadas
              </Badge>
            ) : (
              <Badge variant="default">Sin tareas</Badge>
            )}
          </div>
          <p
            className={`text-xs flex items-center gap-1.5 ${
              tareas.avisoTipo === 'BLOQUEO_ABIERTAS'
                ? 'text-red-700 dark:text-red-300 font-semibold'
                : tareas.avisoTipo === 'COMPLETADAS'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {tareas.avisoTipo === 'COMPLETADAS' && <CheckCircle2 size={14} className="shrink-0" />}
            {tareas.avisoTipo === 'BLOQUEO_ABIERTAS' && <AlertTriangle size={14} className="shrink-0" />}
            <span>{tareas.avisoTexto}</span>
          </p>
          {tareas.items.length > 0 && (
            <ul className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-white/10">
              {tareas.items.map(t => {
                const meta = TAREA_ESTADO_META[t.estado] ?? { label: t.estado, variant: 'default' as BadgeVariant };
                return (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
                    <span className="truncate">{t.titulo}</span>
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 5. Daños adicionales detectados */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <AlertTriangle size={14} /> Daños adicionales detectados
            </h3>
            {danos.pendientes > 0 ? (
              <Badge variant="warning">{danos.pendientes} pendiente{danos.pendientes === 1 ? '' : 's'}</Badge>
            ) : danos.total > 0 ? (
              <Badge variant="info">{danos.total} reportado{danos.total === 1 ? '' : 's'}</Badge>
            ) : (
              <Badge variant="default">Ninguno</Badge>
            )}
          </div>
          {danos.total > 0 ? (
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {danos.items.map(d => {
                const meta = DANO_ESTADO_META[d.estado] ?? { label: d.estado, variant: 'default' as BadgeVariant };
                return (
                  <li key={d.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {d.descripcion}
                      {d.costo > 0 ? ` (${fmtMoney(d.costo)})` : ''}
                    </span>
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">Sin daños adicionales detectados.</p>
          )}
        </div>

        {/* 6. Recomendaciones para el cliente */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] p-3.5 space-y-2 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <MessageSquare size={14} /> Recomendaciones
            </h3>
            {recomendaciones.total > 0 ? (
              <Badge variant={recomendaciones.urgentes > 0 ? 'danger' : 'info'}>
                {recomendaciones.total} registrada{recomendaciones.total === 1 ? '' : 's'}
              </Badge>
            ) : (
              <Badge variant="default">Ninguna</Badge>
            )}
          </div>
          {recomendaciones.total > 0 ? (
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {recomendaciones.items.map(rec => {
                const meta = REC_PRIORIDAD_META[rec.prioridad] ?? { label: rec.prioridad, variant: 'info' as BadgeVariant };
                return (
                  <li key={rec.id} className="flex items-start gap-2">
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                    <span className="leading-snug">{rec.descripcion}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">Sin recomendaciones registradas para el cliente.</p>
          )}
        </div>
      </div>
    </section>
  );
}
