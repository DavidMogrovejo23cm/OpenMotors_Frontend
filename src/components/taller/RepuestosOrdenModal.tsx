import { useRef, useState } from 'react';
import { ScanBarcode } from 'lucide-react';
import { kardexApi, tallerApi, type Flujo } from '../../lib/tallerApi';
import type { Producto } from '../../types';
import { getErrorMsg, fmtMoney } from '../../lib/utils';
import BarcodeCamera from '../inventory/BarcodeCamera';
import Modal from '../ui/Modal';
import Button from '../ui/Button';

export default function RepuestosOrdenModal({ flow, modo, onClose, onSaved }: {
  flow: Flujo; modo: 'agregar' | 'salida' | 'devolucion'; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const [codigo, setCodigo] = useState('');
  const [producto, setProducto] = useState<Producto | null>(null);
  const [cantidad, setCantidad] = useState('1');
  const [motivo, setMotivo] = useState('');
  const [camara, setCamara] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const operacion = useRef(crypto.randomUUID());
  const reg = flow.registro;
  const budget = flow.presupuestos[0];
  const consumido = flow.repuestos_consumidos?.find(it => it.id_producto === producto?.id_producto)?.cantidad_consumida ?? 0;
  const aprobado = budget && ['APROBADO_TOTAL', 'APROBADO_PARCIAL'].includes(budget.estado)
    ? budget.items.filter(it => it.id_producto === producto?.id_producto && it.estado_aprobacion === 'APROBADO').reduce((s, it) => s + Number(it.cantidad), 0) : 0;
  const adicionales = flow.danos.filter(it => it.id_producto === producto?.id_producto && it.estado === 'APROBADO').length;
  const disponible = Math.max(0, aprobado + adicionales - consumido);

  const buscar = async (code: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError(''); setProducto(null); setCamara(false);
    try {
      const { data } = await kardexApi.buscar(code.trim());
      if (!data.producto || !data.encontrado || data.desactivado) throw new Error(data.mensaje || 'No se encontró un repuesto activo con ese código.');
      setCodigo(code.trim()); setProducto(data.producto); operacion.current = crypto.randomUUID();
    } catch (e) { setError(getErrorMsg(e)); }
    finally { setBusy(false); lock.current = false; }
  };

  const guardar = async (nuevo: boolean) => {
    if (lock.current || !producto) return;
    const n = Number(cantidad);
    if (!Number.isSafeInteger(n) || n <= 0) { setError('Ingresa una cantidad entera mayor a cero.'); return; }
    if (modo === 'devolucion' && n > consumido) { setError(`Puedes devolver hasta ${consumido} unidades.`); return; }
    if (!nuevo && modo !== 'devolucion' && n > disponible) { setError(`Quedan ${disponible} unidades aprobadas por retirar.`); return; }
    if (modo === 'devolucion' && motivo.trim().length < 2) { setError('Indica el motivo de la devolución.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      if (nuevo) {
        await tallerApi.utilizarRepuesto(reg.id_registro, { id_producto: producto.id_producto, cantidad: n, id_operacion: operacion.current });
      } else {
        await kardexApi.mover(modo === 'devolucion', {
          codigo_barras: codigo, cantidad: n, id_registro: reg.id_registro,
          origen: modo === 'devolucion' ? 'DEVOLUCION_TALLER' : 'TALLER_ORDEN',
          motivo: motivo.trim() || 'Repuesto utilizado en orden de trabajo', id_operacion: operacion.current,
        });
      }
      await onSaved(); onClose();
    } catch (e) { setError(getErrorMsg(e)); }
    finally { setBusy(false); lock.current = false; }
  };

  return <Modal open onClose={() => { if (!busy) onClose(); }} title={modo === 'devolucion' ? 'Devolver repuestos' : modo === 'salida' ? 'Retirar repuestos aprobados' : 'Agregar repuestos al trabajo'} size="md">
    <div className="space-y-4">
      <p className="text-sm opacity-70">Escanear código o colocar código del repuesto.</p>
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void buscar(codigo); }}>
        <input className="gm-input-d flex-1 min-w-0" aria-label="Código del repuesto" placeholder="Código de barras o código personal" value={codigo} required disabled={busy} onChange={e => { setCodigo(e.target.value); setProducto(null); }} />
        <Button type="submit" disabled={busy}>Buscar</Button>
      </form>
      <Button type="button" variant="secondary" disabled={busy} icon={<ScanBarcode size={16} />} onClick={() => setCamara(true)}>Escanear código</Button>
      {camara && <BarcodeCamera onRead={code => { setCodigo(code); void buscar(code); }} onClose={() => setCamara(false)} />}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {producto && <div className="space-y-3 rounded-xl border p-3">
        <p className="font-bold">{producto.nombre} · {fmtMoney(producto.pvp)}</p>
        <p className="text-xs opacity-70">Disponibles en bodega: {producto.stock_disponible ?? Math.max(0, producto.stock - (producto.stock_reservado ?? 0))} · Utilizados: {consumido} · Aprobados pendientes de retiro: {disponible}</p>
        <label className="block text-sm">Cantidad<input className="gm-input-d block w-full mt-1" type="number" min="1" step="1" value={cantidad} disabled={busy} onChange={e => { setCantidad(e.target.value); operacion.current = crypto.randomUUID(); }} /></label>
        {modo === 'devolucion' && <label className="block text-sm">Motivo de devolución<input className="gm-input-d block w-full mt-1" value={motivo} disabled={busy} onChange={e => { setMotivo(e.target.value); operacion.current = crypto.randomUUID(); }} /></label>}
        {modo === 'agregar' && <p className="text-xs opacity-70">Agregar unidades nuevas las aprueba, las retira de bodega y las suma al presupuesto. Si ya están aprobadas, usa «Retirar aprobadas».</p>}
        {modo === 'devolucion' && <p className="text-xs opacity-70">La devolución reintegra las existencias y descuenta estas unidades del presupuesto.</p>}
        <div className="flex flex-wrap gap-2">
          {(modo !== 'agregar' || disponible > 0) && <Button loading={busy} onClick={() => guardar(false)}>{modo === 'devolucion' ? 'Confirmar devolución' : 'Retirar aprobadas'}</Button>}
          {modo === 'agregar' && <Button loading={busy} variant={disponible > 0 ? 'secondary' : 'primary'} onClick={() => guardar(true)}>Agregar unidades nuevas y utilizar</Button>}
        </div>
      </div>}
    </div>
  </Modal>;
}
