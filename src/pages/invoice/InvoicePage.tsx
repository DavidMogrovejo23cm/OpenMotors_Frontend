/* ─────────────────────────────────────────────
   OpenMotors — Nota de Servicio / Comprobante
   Diseño premium · datos del técnico · logo
   ───────────────────────────────────────────── */

import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer, AlertCircle, CheckCircle, Clock, Package, FileText, Mail } from 'lucide-react';
import Button from '../../components/ui/Button';
import { ArchivoPrivadoImg } from '../../components/ui/ArchivoPrivadoImg';
import { registrosApi, detallesFacturaApi, facturasApi, productosApi } from '../../lib/api';
import { fmtDate, fmtMoney, extractCedula, extractPhone, ordenNumero, getErrorMsg } from '../../lib/utils';
import { useToast } from '../../components/ui/Toast';
import { WORKSHOP_CONTACT, whatsappCitaLink } from '../../lib/constants';
import { useAuth } from '../../contexts/AuthContext';
import {
  detalleKind, cleanDescripcion, splitTotales,
} from '../../lib/detalles';
import { isComprobanteEnviadoOEncolado } from '../../lib/inventarioHelpers';
import { validarCorreo } from '../../lib/validaciones';
import type { Factura, RegistroDetalle } from '../../types';

interface DetalleFila {
  idDetalleFactura?: number;
  descripcion?: string | null;
  cantidad?: number;
  precioUnitario?: number;
  subtotal?: number;
  idProducto?: number | null;
}

const ESTADO_LABEL: Record<number, { label: string; color: string }> = {
  0: { label: 'Pendiente',  color: '#92400E' },
  1: { label: 'En proceso', color: '#1D4ED8' },
  2: { label: 'Finalizada', color: '#047857' },
  3: { label: 'Entregado',  color: '#6D28D9' },
};

const genNumero = ordenNumero;

export default function InvoicePage() {
  const { id }   = useParams<{ id: string }>();
  const { user, isAdmin, isMecanico } = useAuth();
  const isStaff = isAdmin || isMecanico;
  const toast = useToast();

  const [reg,       setReg]       = useState<RegistroDetalle | null>(null);
  const [detalles,  setDetalles]  = useState<DetalleFila[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendEmail, setResendEmail] = useState('');

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setReg(null);
    setDetalles([]);
    setResendEmail('');
    setResending(false);

    async function load() {
      try {
        const isDirectSale = id!.startsWith('f_');
        const realId = isDirectSale ? id!.replace('f_', '') : id!;

        if (isDirectSale) {
          // VENTA DIRECTA (Sin registro)
          try {
            const facReq = await facturasApi.get(Number(realId));
            if (cancelled) return;
            const factura = facReq.data as Factura;
            
            // Creamos un "pseudo-registro" para que la UI no se rompa
            setReg({
              id_registro: 0,
              id_vehiculo: 0,
              id_factura: factura.id_factura,
              fecha: factura.fecha_emision || factura.fecha,
              estado: 3, // Venta directa, sin flujo de taller
              estado_pago: 'PAGADO',
              monto_pagado: factura.costo_total,
              saldo_pendiente: 0,
              costo_total: factura.costo_total,
              nombre_cliente: factura.cliente_nombre || 'Consumidor final',
              cliente_cedula: factura.cliente_cedula,
              cliente_telefono: factura.cliente_telefono,
              cliente_correo: factura.cliente_correo,
              cliente_direccion: factura.cliente_direccion,
              placa: 'VENTA DIRECTA',
              marca_vehiculo: 'OpenMotors',
              modelo_vehiculo: 'Inventario',
              ruta_imagen_vehiculo: null,
              descripcion: 'Venta de mostrador',
              tipo_servicio: 'Venta de inventario',
              kilometraje: null,
              nombre_encargado: 'Administración'
            });
            
            const { data } = await detallesFacturaApi.byFactura(factura.id_factura);
            if (cancelled) return;
            setDetalles((data as DetalleFila[]) ?? []);
          } catch (err) {
            if (cancelled) return;
            const status = (err as { response?: { status?: number } })?.response?.status;
            if (status === 401) {
              localStorage.removeItem('gm_token');
              localStorage.removeItem('gm_user');
              window.dispatchEvent(new Event('gm:unauthorized'));
              return;
            }
            setError('Factura no encontrada');
          }
        } else {
          // NOTA DE SERVICIO (Con registro)
          const det = await registrosApi.get(Number(realId));
          if (cancelled) return;
          const found = det.data as RegistroDetalle;
          if (!found?.id_registro) { setError('Registro no encontrado'); setLoading(false); return; }
          setReg(found);
          if (found.detalles?.length) {
            setDetalles(found.detalles as DetalleFila[]);
          } else if (found.id_factura) {
            try {
              const { data } = await detallesFacturaApi.byFactura(found.id_factura);
              if (cancelled) return;
              setDetalles((data as DetalleFila[]) ?? []);
            } catch {
              if (!cancelled) setDetalles([]);
            }
          } else {
            setDetalles([]);
          }
        }
      } catch {
        if (!cancelled) setError('Error al cargar el comprobante');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [id]);

  if (loading) return (
    <div className="flex items-center justify-center py-24">
      <div className="text-center space-y-3">
        <div className="w-12 h-12 border-2 border-gm-red/30 border-t-gm-red rounded-full animate-spin mx-auto" />
        <p className="text-slate-600 dark:text-slate-300 text-sm" role="status">Cargando comprobante…</p>
      </div>
    </div>
  );

  if (error || !reg) return (
    <div className="flex items-center justify-center py-24">
      <div className="text-center space-y-4">
        <AlertCircle size={40} className="mx-auto text-red-400/50" />
        <p className="text-slate-700 dark:text-slate-200" role="alert">{error ?? 'No se pudo cargar el comprobante'}</p>
      </div>
    </div>
  );

  const isDirectSale = Boolean(id?.startsWith('f_'));
  const numComp  = isDirectSale && reg.id_factura
    ? `FAC-${String(reg.id_factura).padStart(6, '0')}`
    : genNumero(reg.id_registro);
  const cedula   = reg.cliente_cedula || extractCedula('');
  const telefono = reg.cliente_telefono || extractPhone('');
  const correoCliente = reg.cliente_correo || '';
  const direccionCliente = reg.cliente_direccion || '';
  const estInfo  = ESTADO_LABEL[reg.estado] ?? ESTADO_LABEL[0];
  const mecanico = reg.nombre_encargado ?? 'Técnico OpenMotors';

  /* Quién despachó / cobró el pedido: para clientes sólo se muestra el responsable o taller. */
  const despachadoPor = isStaff
    ? (reg.nombre_encargado ?? user?.nombre_completo ?? reg.nombre_cliente ?? 'OpenMotors')
    : (reg.nombre_encargado || WORKSHOP_CONTACT.nombre);
  /* Desde qué cuenta se realizó el comprobante (usuario autenticado). */
  const cuentaEmisora = user?.correo
    ?? (user?.nombre_usuario ? `@${user.nombre_usuario}` : null)
    ?? WORKSHOP_CONTACT.email;
  const placa = reg.placa?.trim() || '—';

  /* Separar los detalles en mano de obra y repuestos para la factura */
  const { mano: totalMano, repuestos: totalRep, descuentos: totalDesc, total: totalDetalles } = splitTotales(detalles);
  /* Si no hay detalles cargados (orden vieja), usar el costo_total como mano de obra */
  const hayDetalles = detalles.length > 0;
  // La liquidación del servidor ya incluye los descuentos de la nota de venta.
  const subtotalFactura = reg.costo_total ?? totalDetalles;
  const diffDescuento = Math.round((subtotalFactura - totalMano - totalRep) * 100) / 100;
  const descuentoFactura =
    totalDesc < 0
      ? totalDesc
      : hayDetalles && diffDescuento < 0
        ? diffDescuento
        : 0;
  const saldoFactura = reg.saldo_pendiente ?? Math.max(0, Math.round((subtotalFactura - (reg.monto_pagado ?? 0)) * 100) / 100);

  return (
    <div className="space-y-6 pb-8">
      {/* ── Barra de acciones (solo pantalla) ── */}
      <div className="no-print invoice-actions flex items-center justify-between flex-wrap gap-3 px-2">
        <div className="flex items-center gap-3">
          <span className="text-sm font-mono font-semibold text-slate-700 dark:text-slate-200">{numComp}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {id?.startsWith('f_') && isAdmin && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 w-full sm:w-auto">
              <input
                type="email"
                aria-label="Correo para enviar comprobante"
                placeholder={correoCliente || 'correo@cliente.com'}
                value={resendEmail}
                onChange={e => setResendEmail(e.target.value)}
                className="gm-input-d text-xs w-full sm:w-48"
              />
              <button
                type="button"
                disabled={resending}
                onClick={async () => {
                  const destino = (resendEmail || correoCliente || '').trim();
                  const errCorreo = validarCorreo(destino, true);
                  if (errCorreo) {
                    toast.error(errCorreo);
                    return;
                  }
                  setResending(true);
                  try {
                    const fechaFormateada = reg.fecha
                      ? fmtDate(reg.fecha)
                      : new Date().toLocaleDateString('es-EC', { day: '2-digit', month: 'long', year: 'numeric' });
                    const res = (await productosApi.enviarComprobante({
                      correo: destino,
                      nombreCliente: reg.nombre_cliente || 'Consumidor final',
                      fecha: fechaFormateada,
                      idFactura: reg.id_factura || null,
                      referencia: reg.id_factura ? `FAC-${String(reg.id_factura).padStart(5, '0')}` : undefined,
                      total: subtotalFactura,
                      cliente: {
                        nombre: reg.nombre_cliente || 'Consumidor final',
                        cedula: cedula || '',
                        telefono: telefono || '',
                        correo: destino,
                        direccion: direccionCliente || '',
                      },
                      items: detalles.map(d => ({
                        idProducto: d.idProducto ?? 0,
                        cantidad: d.cantidad ?? 1,
                        nombreProducto: d.descripcion || 'Producto',
                        pvp: d.precioUnitario ?? 0,
                        subtotal: d.subtotal ?? 0,
                      })),
                    })).data as { sent?: boolean; queued?: boolean; mensaje?: string };
                    if (isComprobanteEnviadoOEncolado(res)) {
                      toast.success(
                        res.queued
                          ? `Comprobante programado para envío a ${destino}`
                          : `Comprobante enviado a ${destino}`,
                      );
                    } else {
                      toast.warning(res.mensaje || 'No se pudo enviar el correo; la venta sigue guardada.');
                    }
                  } catch (err) {
                    toast.error(getErrorMsg(err));
                  } finally {
                    setResending(false);
                  }
                }}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl font-bold text-xs border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <Mail size={14} /> {resending ? 'Enviando…' : 'Reenviar correo'}
              </button>
            </div>
          )}
          <Button
            onClick={() => window.print()}
            icon={<Printer size={16} />}
          >
            Imprimir / PDF
          </Button>
        </div>
      </div>

      {/* ══ COMPROBANTE ══ */}
      <div
        className="invoice-print bg-white text-gray-900 rounded-2xl overflow-hidden shadow-2xl max-w-[800px] mx-auto"
        style={{ fontFamily: "'Segoe UI', Arial, sans-serif", fontSize: '13px', lineHeight: '1.5' }}
      >
        {/* ── Cabecera premium ── */}
        <div style={{ background: 'linear-gradient(135deg, #FEF2F2 0%, #FEE2E2 100%)', borderBottom: '1px solid rgba(220,38,38,0.1)' }} className="p-6 border-b border-red-100">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Logo + taller */}
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl overflow-hidden shrink-0 relative bg-white shadow-sm"
                   style={{ border: '1px solid rgba(220,38,38,0.2)' }}>
                <img src="/brand/open-motor-logo.png" alt="OpenMotors"
                     className="w-full h-full object-cover relative z-10"
                     onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              </div>
              <div>
                <h1 className="font-black text-2xl leading-none" style={{ color: '#991B1B', fontFamily: "'Inter', sans-serif", letterSpacing: '-0.5px' }}>
                  OpenMotors
                </h1>
                <p style={{ color: '#7F1D1D', fontSize: 12, marginTop: 4 }}>
                  {WORKSHOP_CONTACT.direccion}
                </p>
                <p style={{ color: '#7F1D1D', fontSize: 12 }}>
                  {WORKSHOP_CONTACT.telefono} · {WORKSHOP_CONTACT.email}
                </p>
              </div>
            </div>
            {/* Badge número */}
            <div className="text-right">
              <div style={{
                background: '#FFFFFF', border: '1px solid rgba(220,38,38,0.15)',
                borderRadius: 12, padding: '10px 18px', boxShadow: '0 4px 12px rgba(220,38,38,0.05)'
              }}>
                <p style={{ color: '#DC2626', fontSize: 9, fontWeight: 900, letterSpacing: '0.2em', textTransform: 'uppercase' }}>
                  {isDirectSale ? 'Comprobante de Venta' : 'Nota de Servicio'}
                </p>
                <p className="font-black" style={{ color: '#7F1D1D', fontSize: 22, letterSpacing: '-0.5px', marginTop: 2 }}>
                  {numComp}
                </p>
                <p style={{ color: '#991B1B', fontSize: 12, marginTop: 2 }}>{fmtDate(reg.fecha)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* ── Info meta ── */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-gray-100"
             style={{ background: '#F9FAFB' }}>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-gray-600">
            <span><strong className="text-gray-700">Ingreso:</strong> {fmtDate(reg.fecha)}</span>
            {reg.fecha_entrega_estimada && (
              <span><strong className="text-gray-700">Entrega estimada:</strong> {fmtDate(reg.fecha_entrega_estimada)}</span>
            )}
            <span><strong className="text-gray-700">Pago:</strong> {reg.estado_pago ?? 'PENDIENTE'}</span>
            <span><strong className="text-gray-700">Emision:</strong> {fmtDate(reg.fecha_facturado || reg.fecha)}</span>
          </div>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold"
               style={{ background: `${estInfo.color}14`, color: estInfo.color, border: `1px solid ${estInfo.color}30` }}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: estInfo.color }} />
            {estInfo.label}
          </div>
        </div>

        <dl aria-label="Resumen de pago" className="grid grid-cols-1 sm:grid-cols-3 gap-3 px-6 py-4 border-b border-gray-200">
          <div><dt className="text-xs font-semibold text-gray-600">Total del servicio</dt><dd className="font-bold text-base text-gray-900">{fmtMoney(subtotalFactura)}</dd></div>
          <div><dt className="text-xs font-semibold text-gray-600">Total abonado</dt><dd className="font-bold text-base text-emerald-800">{fmtMoney(reg.monto_pagado ?? 0)}</dd></div>
          <div><dt className="text-xs font-semibold text-gray-600">Deuda pendiente</dt><dd className="font-bold text-base" style={{ color: saldoFactura > 0 ? '#991B1B' : '#111827' }}>{fmtMoney(saldoFactura)}</dd></div>
        </dl>

        {/* ── Cuerpo: cliente + vehículo ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-0 border-b border-gray-200">

          {/* Cliente */}
          <div className="p-6 border-b sm:border-b-0 sm:border-r border-gray-200">
            <div className="rounded-xl p-4" style={{ border: '1px solid #E5E7EB', background: '#F9FAFB' }}>
            <h2 className="text-[10px] font-black uppercase tracking-[0.22em] text-gray-400 mb-3">
              Datos del Cliente
            </h2>
            <div className="space-y-2">
              {([
                ['Nombre',   reg.nombre_cliente || '—'],
                ['C.I.',     cedula   ?? 'S/D'],
                ['Teléfono', telefono ?? 'S/D'],
                ['Correo',   correoCliente || 'S/D'],
                ['Dirección', direccionCliente || 'S/D'],
              ] as [string,string][]).map(([k,v]) => (
                <div key={k} className="flex gap-2 items-start">
                  <span className="text-[13px] text-gray-700 font-black min-w-[78px]">{k}:</span>
                  <span className={`font-semibold text-gray-900 break-words min-w-0 ${k==='Nombre' ? 'text-[16px]' : 'text-[14px]'}`}>{v}</span>
                </div>
              ))}
            </div>
            </div>
          </div>

          {/* Vehículo */}
          <div className="p-6">
            <h2 className="text-[10px] font-black uppercase tracking-[0.18em] text-gray-400 mb-3">
              Datos del Vehículo
            </h2>

            {/* Hero foto carro */}
            {reg.ruta_imagen_vehiculo ? (
              <div className="relative rounded-2xl overflow-hidden mb-3" style={{ height: 110 }}>
                <ArchivoPrivadoImg
                  src={reg.ruta_imagen_vehiculo}
                  alt={`${reg.marca_vehiculo} ${reg.modelo_vehiculo}`}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(12,12,16,0.88) 0%, rgba(12,12,16,0.4) 55%, transparent 100%)' }} />
                <div className="absolute inset-0 flex flex-col justify-end p-3">
                  <span className="font-mono font-black text-white" style={{ fontSize: 20, letterSpacing: '0.18em', textShadow: '0 1px 6px rgba(0,0,0,0.6)' }}>
                    {placa}
                  </span>
                  <span className="text-[11px] font-semibold mt-0.5" style={{ color: '#FFFFFF' }}>
                    {reg.marca_vehiculo} {reg.modelo_vehiculo}
                    {reg.kilometraje ? ` · ${reg.kilometraje.toLocaleString('es-EC')} km` : ''}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mb-3 p-3 rounded-xl flex items-center justify-between"
                   style={{ background: '#0C0C10', border: '2px solid #E11428' }}>
                <span className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: 'rgba(255,255,255,0.55)' }}>
                  Placa
                </span>
                <span className="font-mono font-black text-white" style={{ fontSize: 22, letterSpacing: '0.18em' }}>
                  {placa}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {([
                ['Marca',  reg.marca_vehiculo || '—'],
                ['Modelo', reg.modelo_vehiculo || '—'],
                ['Km',     reg.kilometraje ? `${reg.kilometraje.toLocaleString('es-EC')} km` : '—'],
              ] as [string,string][]).map(([k,v]) => (
                <div key={k} className="p-2.5 rounded-xl text-center"
                     style={{ background: '#F3F4F6', border: '1px solid #E5E7EB' }}>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-gray-400">{k}</p>
                  <p className="font-black text-gray-900 mt-0.5 text-[15px]">
                    {v}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Detalle del servicio ── */}
        <div className="border-b border-gray-200">
          {(reg.descripcion || reg.observaciones) && (
            <div className="px-6 pt-4 pb-3" style={{ background: '#FFFDFD', borderBottom: '1px solid #F3F4F6' }}>
              <h2 className="text-[10px] font-black uppercase tracking-[0.18em] text-gray-400 mb-2">
                Ingreso y observaciones
              </h2>
              {reg.descripcion && (
                <p className="text-[12px] text-gray-700 leading-relaxed">{reg.descripcion}</p>
              )}
              {reg.observaciones && reg.observaciones !== reg.descripcion && (
                <p className="text-[12px] text-gray-700 leading-relaxed mt-1">{reg.observaciones}</p>
              )}
            </div>
          )}
          <div className="px-6 pt-5 pb-2 flex items-center gap-2">
            <h2 className="text-[10px] font-black uppercase tracking-[0.18em] text-gray-400">
              Detalle del Servicio
            </h2>
            {hayDetalles && (
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: '#F3F4F6', color: '#6B7280' }}>
                {detalles.length} ítem{detalles.length !== 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full" style={{ borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#0C0C10' }}>
                  {['', 'Cant.', 'Descripción del servicio / repuesto', 'P. Unit.', 'Total'].map((h, idx) => (
                    <th key={idx} className={`px-3 py-2.5 ${idx >= 3 ? 'text-right' : 'text-left'}`}
                        style={{ color: 'rgba(255,255,255,0.75)', fontSize: 9, fontWeight: 800,
                                 textTransform: 'uppercase', letterSpacing: '0.1em', width: idx === 0 ? 4 : undefined }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!hayDetalles && (
                  <tr style={{ borderBottom: "1px solid #F0F1F3" }}>
                    <td style={{ width: 4, background: "#0C0C10", padding: 0 }} />
                    <td className="px-3 py-3.5 text-sm text-gray-600">1</td>
                    <td className="px-3 py-3.5">
                      <p className="text-sm font-bold text-gray-800">{reg.tipo_servicio || "Servicio"}</p>
                      {reg.descripcion && (
                        <p className="text-xs text-gray-500 mt-0.5 font-normal leading-relaxed">{reg.descripcion}</p>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-sm text-gray-600 text-right">{fmtMoney(reg.costo_total || 0)}</td>
                    <td className="px-3 py-3.5 text-sm font-black text-gray-900 text-right">{fmtMoney(reg.costo_total || 0)}</td>
                  </tr>
                )}
                {detalles.map((d, i) => {
                  const kind = detalleKind(d);
                  const isDesc = kind === "descuento";
                  return (
                    <tr key={i} style={{ borderBottom: "1px solid #F0F1F3", background: i % 2 === 0 ? "#FFFCFC" : "#FFFFFF" }}>
                      <td style={{ width: 4, background: isDesc ? "#10B981" : "#0C0C10", padding: 0 }} />
                      <td className="px-3 py-3 text-sm text-gray-500 font-mono text-center">{d.cantidad ?? 1}</td>
                      <td className="px-3 py-3">
                        <p className="text-sm font-bold text-gray-800">{cleanDescripcion(d.descripcion) || "Detalle"}</p>
                        {isDesc && <p className="text-[10px] text-emerald-500 mt-0.5 font-semibold">Descuento aplicado</p>}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-500 text-right">{fmtMoney(Number(d.precioUnitario ?? 0))}</td>
                      <td className={`px-3 py-3 text-sm font-black text-right ${isDesc ? "text-emerald-700" : "text-gray-800"}`}>{fmtMoney(Number(d.subtotal ?? 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* ── Total + Técnico ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-0 border-b border-gray-200">

          {/* Info técnico */}
          <div className="p-6 border-b sm:border-b-0 sm:border-r border-gray-200">
            <h2 className="text-[10px] font-black uppercase tracking-[0.18em] text-gray-400 mb-3">
              Técnico Responsable
            </h2>
            <div className="flex items-center gap-3 p-3 rounded-xl"
                 style={{ background: '#F3F4F6', border: '1px solid #E5E7EB' }}>
              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0"
                   style={{ background: '#0C0C10' }}>
                {mecanico.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-black text-gray-800">{mecanico}</p>
                <p className="text-xs text-gray-500">{WORKSHOP_CONTACT.nombre} · Técnico certificado</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  Despachado por: <span className="font-semibold text-gray-600">{despachadoPor}</span>
                </p>
                {isStaff && (
                  <p className="text-xs text-gray-400">
                    Cuenta: <span className="font-mono text-gray-600">{cuentaEmisora}</span>
                  </p>
                )}
              </div>
            </div>
            
          </div>

          {/* Total */}
          <div className="p-6 flex flex-col justify-between">
            <div className="space-y-1.5 mb-4">
              {hayDetalles && (
                <>
                  <div className="flex justify-between items-center py-2 px-3 rounded-lg"
                       style={{ background: '#EFF6FF', border: '1px solid #DBEAFE' }}>
                    <span className="text-xs text-blue-700 font-semibold flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#3B82F6', flexShrink: 0 }} />
                      Mano de obra
                    </span>
                    <span className="font-black text-blue-800 text-sm">{fmtMoney(totalMano)}</span>
                  </div>
                  <div className="flex justify-between items-center py-2 px-3 rounded-lg"
                       style={{ background: '#FFFBEB', border: '1px solid #FDE68A' }}>
                    <span className="text-xs text-amber-700 font-semibold flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#F59E0B', flexShrink: 0 }} />
                      Repuestos
                    </span>
                    <span className="font-black text-amber-800 text-sm">{fmtMoney(totalRep)}</span>
                  </div>
                  {descuentoFactura < 0 && (
                    <div className="flex justify-between items-center py-2 px-3 rounded-lg"
                         style={{ background: '#ECFDF5', border: '1px solid #BBF7D0' }}>
                      <span className="text-xs text-emerald-700 font-semibold flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#10B981', flexShrink: 0 }} />
                        Descuento
                      </span>
                      <span className="font-black text-emerald-800 text-sm">{fmtMoney(descuentoFactura)}</span>
                    </div>
                  )}
                  <div className="border-t border-dashed border-gray-200 my-2" />
                </>
              )}
              <div className="flex justify-between text-xs text-gray-500 px-1">
                <span>Subtotal:</span>
                <span className="font-bold text-gray-700">{fmtMoney(subtotalFactura)}</span>
              </div>
              <div className="flex justify-between text-xs text-gray-400 px-1">
                <span>IVA (no aplica):</span>
                <span>$0.00</span>
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden" style={{ boxShadow: '0 8px 32px rgba(220,38,38,0.15)' }}>
              <div className="p-4" style={{ background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)' }}>
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.2em]" style={{ color: '#FFFFFF' }}>Total del servicio</p>
                    <p className="text-white font-black leading-none mt-1" style={{ fontSize: 32, letterSpacing: '-1px' }}>
                      {fmtMoney(subtotalFactura)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold uppercase" style={{ color: '#FFFFFF' }}>{reg.estado_pago ?? 'PENDIENTE'}</p>
                    <p className="text-[11px] mt-0.5" style={{ color: '#FFFFFF' }}>Sin IVA</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Firmas ── */}
        <div className="grid grid-cols-2 gap-8 px-8 py-6 border-b border-gray-200">
          {[
            { label: 'Firma del Cliente', sub: reg.nombre_cliente },
            { label: 'Firma del Técnico', sub: mecanico },
          ].map(({ label, sub }) => (
            <div key={label} className="flex flex-col items-center">
              <div className="w-full h-14 border-b-2 border-gray-300 mb-2" />
              <p className="text-[11px] font-black text-gray-600 uppercase tracking-wider text-center">{label}</p>
              <p className="text-[10px] text-gray-400 mt-0.5 text-center">{sub}</p>
            </div>
          ))}
        </div>

        {/* ── Garantía ── */}
        <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3"
             style={{ background: 'linear-gradient(90deg,#F0FDF4,#ECFDF5)' }}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                 style={{ background: '#10B981', boxShadow: '0 0 16px rgba(16,185,129,0.4)' }}>
              <CheckCircle size={18} className="text-white" />
            </div>
            <div>
              <p className="text-[11px] font-black text-emerald-800 uppercase tracking-wider">Garantía de servicio</p>
              <p className="text-[10px] text-emerald-700 mt-0.5">30 días en mano de obra · 90 días en repuestos instalados</p>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-[9px] font-bold text-emerald-700 uppercase tracking-wider">Presenta este comprobante</p>
            <p className="text-[9px] text-emerald-700">para hacer válida tu garantía</p>
          </div>
        </div>

        {/* ── Pie ── */}
        <div style={{ background: '#0C0C10' }} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <CheckCircle size={12} style={{ color: '#10B981' }} />
            <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 10 }}>
              {WORKSHOP_CONTACT.horario} · {WORKSHOP_CONTACT.web}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <a href={whatsappCitaLink('Hola, quiero agendar una cita en OpenMotors')}
               target="_blank" rel="noopener noreferrer"
               className="inline-flex items-center gap-1.5 min-h-[44px] px-2 font-bold text-xs"
               style={{ color: '#34D399' }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              WhatsApp citas
            </a>
            <p style={{ color: '#E11428', fontSize: 10, fontWeight: 700 }}>
              OpenMotors © {new Date().getFullYear()}
            </p>
          </div>
        </div>
      </div>

      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; margin: 0 !important; }
          .invoice-print {
            box-shadow: none !important;
            border-radius: 0 !important;
            max-width: 100% !important;
            margin: 0 !important;
          }
          @page { margin: 0.5cm; size: A4; }
        }
        .invoice-print table td, .invoice-print table th {
          break-inside: avoid;
        }
      `}</style>
    </div>
  );
}

// Re-export icons for use in RecordsPage status labels (avoids circular import)
export { CheckCircle, Clock, Package, FileText };
