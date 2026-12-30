import { Trash2 } from 'lucide-react';
/* ─────────────────────────────────────────────
   OpenMotors — Control de Cambio de Aceite de Motor
   Único mantenimiento monitoreado por kilometraje:
   el mecánico/admin registra cada cambio indicando el
   kilometraje, cada cuántos km toca el siguiente y qué
   aceite se colocó; el cliente recibe alertas automáticas.
   ───────────────────────────────────────────── */

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Droplet,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RotateCcw,
  MessageCircle,
  Wrench,
  Calendar,
  Gauge,
  FileText,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { alertasApi, mantenimientosApi, productosApi, type EstadoAceiteAPI } from '../../lib/api';
import { whatsappCitaLink, WORKSHOP_CONTACT } from '../../lib/constants';
import {
  ACEITES_SUGERIDOS,
  INTERVALO_ACEITE_DEFAULT_KM,
  INTERVALOS_ACEITE_SUGERIDOS,
  TIPO_ACEITE,
} from '../../lib/mantenimiento';
import { fmtDate, getErrorMsg } from '../../lib/utils';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { useToast } from '../ui/Toast';
import type { Carro, Producto } from '../../types';

export interface ModalRegistroAceiteProps {
  open: boolean;
  onClose: () => void;
  idVehiculo: number;
  placa?: string;
  kmActual: number;
  intervaloInicial?: number;
  aceiteInicial?: string | null;
  observacionesInicial?: string | null;
  idRegistro?: number;
  onSaved: () => void;
}

export function ModalRegistroAceite({
  open,
  onClose,
  idVehiculo,
  placa,
  kmActual,
  intervaloInicial,
  aceiteInicial,
  observacionesInicial,
  idRegistro,
  onSaved,
}: ModalRegistroAceiteProps) {
  const toast = useToast();
  const [kmServicio, setKmServicio] = useState(String(kmActual || 0));
  const [intervaloKm, setIntervaloKm] = useState(
    String(intervaloInicial && intervaloInicial > 0 ? intervaloInicial : INTERVALO_ACEITE_DEFAULT_KM),
  );
  const [aceite, setAceite] = useState(aceiteInicial ?? '');
  const [observaciones, setObservaciones] = useState(observacionesInicial ?? '');
  const [aceitesInventario, setAceitesInventario] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKmServicio(String(kmActual || 0));
    setIntervaloKm(
      String(intervaloInicial && intervaloInicial > 0 ? intervaloInicial : INTERVALO_ACEITE_DEFAULT_KM),
    );
    setAceite(aceiteInicial ?? '');
    setObservaciones(observacionesInicial ?? '');
    setErrorMsg(null);

    productosApi
      .list()
      .then(({ data }) => {
        const prods = Array.isArray(data) ? (data as Producto[]) : [];
        const nombres = prods
          .filter((p) => p.activo !== false && /\baceite\b/i.test(`${p.nombre ?? ''} ${p.descripcion ?? ''}`))
          .map((p) => p.nombre.trim())
          .filter(Boolean);
        setAceitesInventario(Array.from(new Set(nombres)).slice(0, 6));
      })
      .catch(() => setAceitesInventario([]));
  }, [open, kmActual, intervaloInicial, aceiteInicial, observacionesInicial]);

  const kmNum = Number(kmServicio);
  const intNum = Number(intervaloKm);
  const proximoKm =
    Number.isFinite(kmNum) && kmNum >= 0 && Number.isFinite(intNum) && intNum > 0
      ? Math.round(kmNum + intNum)
      : null;

  const sugerencias = useMemo(() => {
    const merged = [...aceitesInventario, ...ACEITES_SUGERIDOS];
    return Array.from(new Set(merged)).slice(0, 8);
  }, [aceitesInventario]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setErrorMsg(null);
    if (!Number.isFinite(kmNum) || kmNum < 0) {
      setErrorMsg('Ingresa un kilometraje válido (0 o mayor).');
      return;
    }
    if (!Number.isFinite(intNum) || intNum < 500 || intNum > 50000) {
      setErrorMsg('El intervalo para el próximo cambio debe estar entre 500 y 50.000 km.');
      return;
    }

    setSaving(true);
    try {
      await mantenimientosApi.registrar({
        id_vehiculo: idVehiculo,
        tipo: TIPO_ACEITE,
        km_servicio: Math.round(kmNum),
        intervalo_km: Math.round(intNum),
        aceite_utilizado: aceite.trim(),
        observaciones: observaciones.trim(),
        id_registro: idRegistro,
      });
      toast.success(
        proximoKm != null
          ? `Cambio de aceite guardado · Próximo cambio a los ${proximoKm.toLocaleString('es-EC')} km`
          : 'Cambio de aceite guardado',
      );
      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(getErrorMsg(err) || 'No se pudo registrar el cambio de aceite.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      dismissible={!saving}
      title={`Registrar cambio de aceite${placa ? ` · ${placa}` : ''}`}
      size="md"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="form-registro-aceite" loading={saving} icon={<Droplet size={15} />}>
            Guardar cambio de aceite
          </Button>
        </>
      }
    >
      <form id="form-registro-aceite" onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Indica a qué kilometraje se realizó el cambio, el aceite colocado y cada cuántos kilómetros toca el próximo.
          El cliente recibirá un aviso con la nueva proyección.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="aceite-km-servicio"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Kilometraje del cambio <span className="text-[#C81E2B]">*</span>
            </label>
            <input
              id="aceite-km-servicio"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              required
              className="gm-input-d w-full"
              value={kmServicio}
              onChange={(e) => setKmServicio(e.target.value)}
              placeholder="Ej. 50000"
            />
          </div>

          <div>
            <label
              htmlFor="aceite-intervalo-km"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Próximo cambio cada (km) <span className="text-[#C81E2B]">*</span>
            </label>
            <input
              id="aceite-intervalo-km"
              type="number"
              inputMode="numeric"
              min={500}
              max={50000}
              step={100}
              required
              className="gm-input-d w-full"
              value={intervaloKm}
              onChange={(e) => setIntervaloKm(e.target.value)}
              placeholder="Ej. 5000"
            />
          </div>
        </div>

        {/* Atajos rápidos de intervalo */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
            Intervalos frecuentes:
          </span>
          {INTERVALOS_ACEITE_SUGERIDOS.map((kmOpt) => {
            const active = Math.round(intNum) === kmOpt;
            return (
              <button
                key={kmOpt}
                type="button"
                onClick={() => setIntervaloKm(String(kmOpt))}
                className={`inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-md text-xs font-semibold border transition-colors ${
                  active
                    ? 'border-[#C81E2B] bg-[#C81E2B]/10 text-[#C81E2B] dark:text-red-300'
                    : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                {kmOpt.toLocaleString('es-EC')} km
              </button>
            );
          })}
        </div>

        {/* Aceite colocado */}
        <div>
          <label
            htmlFor="aceite-tipo-colocado"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Aceite colocado
          </label>
          <input
            id="aceite-tipo-colocado"
            type="text"
            maxLength={150}
            className="gm-input-d w-full"
            value={aceite}
            onChange={(e) => setAceite(e.target.value)}
            placeholder="Ej. Castrol GTX 10W-30 Semisintético"
          />
          {sugerencias.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {sugerencias.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => setAceite(sug)}
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-md text-[11px] font-medium border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/25"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Observaciones */}
        <div>
          <label
            htmlFor="aceite-observaciones"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Observaciones (opcional)
          </label>
          <input
            id="aceite-observaciones"
            type="text"
            maxLength={400}
            className="gm-input-d w-full"
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            placeholder="Ej. Se cambió también filtro de aceite"
          />
        </div>

        {/* Vista previa del próximo cambio */}
        {proximoKm != null && (
          <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2 flex-wrap">
            <span>Próximo cambio programado:</span>
            <strong className="text-sm text-slate-900 dark:text-white tabular-nums">
              {proximoKm.toLocaleString('es-EC')} km
            </strong>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

/* ════════ Estado de Aceite de Motor de UN vehículo ════════ */
export function EstadoCarroLive({
  carro,
  compact = false,
  canEdit,
  onUpdated,
}: {
  carro: Carro;
  compact?: boolean;
  canEdit?: boolean;
  onUpdated?: () => void;
}) {
  const { isAdmin, isMecanico } = useAuth();
  const toast = useToast();
  const isStaff = isAdmin || isMecanico;
  const canService = isStaff && (canEdit ?? true);

  const [estado, setEstado] = useState<EstadoAceiteAPI | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorServ, setErrorServ] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const cargarEstado = useCallback(() => {
    setLoading(true);
    alertasApi
      .estadoCarro(carro.id_vehiculo)
      .then(({ data }) => {
        const primero = Array.isArray(data) && data.length > 0 ? data[0] : null;
        setEstado(primero);
        setErrorServ(false);
      })
      .catch((err) => {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 404) {
          setEstado(null);
          setErrorServ(false);
        } else {
          setErrorServ(true);
        }
      })
      .finally(() => setLoading(false));
  }, [carro.id_vehiculo]);

  useEffect(() => {
    cargarEstado();
  }, [cargarEstado, carro.kilometraje]);

  const eliminarRegistro = async () => {
    if (!window.confirm('¿Eliminar el registro de cambio de aceite?')) return;
    if (deleting) return;
    setDeleting(true);
    try {
      await mantenimientosApi.borrar(carro.id_vehiculo, TIPO_ACEITE);
      toast.info('Registro de cambio de aceite eliminado');
      cargarEstado();
      onUpdated?.();
    } catch (err) {
      toast.error(getErrorMsg(err) || 'No se pudo eliminar el registro');
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !estado) {
    return <div className="skeleton-d h-28 rounded-xl" />;
  }

  const registrado = Boolean(estado?.registrado);
  const st = estado?.estado ?? 'SIN_REGISTRO';
  const pct = Math.max(0, Math.min(100, estado?.porcentajeDesgaste ?? 0));
  const intervalo = estado?.intervaloKm ?? INTERVALO_ACEITE_DEFAULT_KM;
  const ultimoKm = estado?.ultimoCambioKm ?? null;
  const proximoKm = estado?.proximoCambioKm ?? carro.kilometraje + intervalo;
  const kmRecorridos = estado?.kmRecorridos ?? 0;
  const kmRestante = estado?.kmRestante ?? intervalo;
  const kmExcedido = estado?.kmExcedido ?? 0;

  const badgeStyles: Record<
    EstadoAceiteAPI['estado'],
    { label: string; cls: string; bar: string; iconBg: string; iconColor: string }
  > = {
    OK: {
      label: 'Al día',
      cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      bar: '#10B981',
      iconBg: 'bg-emerald-500/10',
      iconColor: 'text-emerald-600 dark:text-emerald-400',
    },
    PROXIMO: {
      label: 'Próximo a cambiar',
      cls: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
      bar: '#F59E0B',
      iconBg: 'bg-amber-500/12',
      iconColor: 'text-amber-600 dark:text-amber-400',
    },
    VENCIDO: {
      label: 'Cambio vencido',
      cls: 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30',
      bar: '#C81E2B',
      iconBg: 'bg-red-500/10',
      iconColor: 'text-[#C81E2B] dark:text-red-400',
    },
    SIN_REGISTRO: {
      label: 'Sin registro',
      cls: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/25',
      bar: '#94A3B8',
      iconBg: 'bg-slate-500/10',
      iconColor: 'text-slate-600 dark:text-slate-400',
    },
  };

  const visual = badgeStyles[st];

  const citaMsg = (() => {
    const detalleAceite = estado?.aceiteUtilizado ? `\nAceite anterior: ${estado.aceiteUtilizado}.` : '';
    const detalleProx = registrado
      ? `\nPróximo cambio programado: ${proximoKm.toLocaleString('es-EC')} km (cada ${intervalo.toLocaleString('es-EC')} km).`
      : '';
    return (
      `¡Hola ${WORKSHOP_CONTACT.nombre}!\n\n` +
      `Quiero agendar un cambio de aceite de motor para mi vehículo ${carro.marca} ${carro.modelo} (placa ${carro.placa}).\n` +
      `Kilometraje actual: ${carro.kilometraje.toLocaleString('es-EC')} km.` +
      detalleAceite +
      detalleProx +
      `\n\n¿Qué horarios tienen disponibles? Gracias.`
    );
  })();

  return (
    <div className="space-y-3">
      {errorServ && (
        <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          No se pudo consultar el estado de cambio de aceite en el servidor. Verifica tu conexión.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.025] p-4 space-y-4">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${visual.iconBg} ${visual.iconColor}`}>
              <Droplet size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                Aceite de motor
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {registrado
                  ? estado?.aceiteUtilizado || `Cambio cada ${intervalo.toLocaleString('es-EC')} km`
                  : 'Sin cambio de aceite registrado todavía'}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border shrink-0 ${visual.cls}`}
          >
            {st === 'VENCIDO' ? (
              <AlertTriangle size={12} />
            ) : st === 'PROXIMO' ? (
              <Clock size={12} />
            ) : st === 'OK' ? (
              <CheckCircle2 size={12} />
            ) : (
              <Droplet size={12} />
            )}
            {visual.label}
          </span>
        </div>

        {/* Contenido según si ya existe cambio registrado */}
        {registrado ? (
          <>
            {/* Barra de progreso 0–100% */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-600 dark:text-slate-300 font-medium tabular-nums">
                  {st === 'VENCIDO'
                    ? kmExcedido > 0
                      ? `Excedido por ${kmExcedido.toLocaleString('es-EC')} km`
                      : 'Kilometraje de cambio alcanzado'
                    : `Faltan ${kmRestante.toLocaleString('es-EC')} km para el cambio`}
                </span>
                <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  {pct}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: visual.bar }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Recorridos: {kmRecorridos.toLocaleString('es-EC')} km</span>
                <span>Intervalo: cada {intervalo.toLocaleString('es-EC')} km</span>
              </div>
            </div>

            {/* Datos clave */}
            {!compact && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Gauge size={11} /> Último cambio
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {ultimoKm != null ? `${ultimoKm.toLocaleString('es-EC')} km` : '—'}
                  </p>
                  {estado?.fechaUltimoCambio && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                      <Calendar size={10} /> {fmtDate(estado.fechaUltimoCambio)}
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Droplet size={11} /> Aceite colocado
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate" title={estado?.aceiteUtilizado ?? undefined}>
                    {estado?.aceiteUtilizado || 'No especificado'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    Cada {intervalo.toLocaleString('es-EC')} km
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Clock size={11} /> Próximo cambio
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {proximoKm.toLocaleString('es-EC')} km
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    Odómetro: {carro.kilometraje.toLocaleString('es-EC')} km
                  </p>
                </div>
              </div>
            )}

            {!compact && estado?.observaciones && (
              <p className="text-xs text-slate-600 dark:text-slate-400 flex items-start gap-1.5 pt-0.5">
                <FileText size={13} className="shrink-0 mt-0.5 opacity-70" />
                <span>{estado.observaciones}</span>
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {canService
              ? 'Registra el último cambio de aceite indicando el tipo de aceite y cada cuántos kilómetros corresponde el siguiente. Así el sistema alertará automáticamente al cliente.'
              : isStaff
                ? 'Aún no hay un cambio de aceite registrado para este vehículo. Para registrarlo o modificarlo necesitas una orden asignada.'
                : 'Cuando realices tu próximo cambio de aceite en OpenMotors, aquí verás el aceite aplicado, cuántos kilómetros faltan y te avisaremos automáticamente cuando toque cambiarlo.'}
          </p>
        )}

        {/* Acciones */}
        {!compact && (
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/80 dark:border-white/[0.07] flex-wrap">
            {canService ? (
              <>
                <Button
                  size="sm"
                  icon={<Wrench size={14} />}
                  onClick={() => setModalOpen(true)}
                >
                  {registrado ? 'Registrar nuevo cambio' : 'Registrar cambio de aceite'}
                </Button>
                {registrado && (
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={eliminarRegistro}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors disabled:opacity-50"
                  >
                    <Trash2 size={15} className="md:hidden" /><RotateCcw size={12} className="hidden md:block" />
                    {deleting ? 'Eliminando…' : 'Eliminar registro'}
                  </button>
                )}
              </>
            ) : isStaff ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Solo puedes registrar o eliminar cambios de aceite en vehículos con una orden asignada.
              </p>
            ) : (
              <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {registrado
                    ? st === 'VENCIDO'
                      ? 'Te recomendamos agendar tu cambio de aceite lo antes posible.'
                      : `Te alertaremos automáticamente cuando te acerques a los ${proximoKm.toLocaleString('es-EC')} km.`
                    : 'Agenda tu cambio de aceite para activar el recordatorio automático.'}
                </p>
                <a
                  href={whatsappCitaLink(citaMsg)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#16A34A] hover:bg-[#15803D] !text-white transition-colors shrink-0"
                >
                  <MessageCircle size={15} /> Agendar cambio por WhatsApp
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {canService && (
        <ModalRegistroAceite
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          idVehiculo={carro.id_vehiculo}
          placa={carro.placa}
          kmActual={carro.kilometraje}
          intervaloInicial={estado?.intervaloKm}
          aceiteInicial={estado?.aceiteUtilizado}
          observacionesInicial={estado?.observaciones}
          onSaved={() => {
            cargarEstado();
            onUpdated?.();
          }}
        />
      )}
    </div>
  );
}
