import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { tallerApi, type Flujo, type Recepcion, type Presupuesto } from '../../lib/tallerApi';
import { productosApi, usuariosApi, registrosApi } from '../../lib/api';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import type { Producto, Usuario } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg, fmtDate, fmtMoney, ESTADO_REGISTRO, toIsoStr } from '../../lib/utils';
import { buildOrderWhatsappUrl } from '../../lib/whatsapp';
import { Foto, Firma } from '../../components/taller/Evidencia';
import Button from '../../components/ui/Button';

const tabs = [['recepcion','Recepción'],['diagnostico','Diagnóstico'],['presupuesto','Presupuesto'],['reparacion','Reparación'],['calidad','Calidad'],['cobro','Cobro'],['entrega','Entrega']] as const;
const sistemas = ['MOTOR','FRENOS','SUSPENSION','DIRECCION','TRANSMISION','SISTEMA_ELECTRICO','CLIMATIZACION','ESCAPE_EMISIONES'];
const fotos = [['foto_frente','Frente'],['foto_posterior','Posterior'],['foto_lateral_izq','Lateral izquierdo'],['foto_lateral_der','Lateral derecho']] as const;
type Item = { tipo_item: string; id_producto?: number; descripcion: string; cantidad: number; precio_unitario: number };
const draft = (): Item => ({tipo_item:'MANO_OBRA',descripcion:'',cantidad:1,precio_unitario:0});
const values = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string,string>;
function EvidenciaItem({ raw, idx }: { raw: string; idx: number }) {
  const { urlFirmada, urlDescarga, loading } = useArchivoPrivadoUrl(raw);
  const isPdf = raw.toLowerCase().split('?')[0].endsWith('.pdf');
  if (loading || !urlFirmada) {
    return <span className="px-2 py-1 text-xs opacity-60">Cargando evidencia #{idx + 1}…</span>;
  }
  return isPdf
    ? (
      <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs">
        <a href={urlFirmada} target="_blank" rel="noreferrer" className="font-semibold text-gm-red underline">PDF adjunto #{idx + 1}</a>
        <a href={urlDescarga} download className="underline opacity-70">Descargar</a>
      </div>
    )
    : (
      <a href={urlFirmada} target="_blank" rel="noreferrer">
        <img src={urlFirmada} alt={`Evidencia ${idx + 1}`} className="h-24 w-32 object-cover rounded-lg border" />
      </a>
    );
}
function ImageList({data}:{data?: string|string[]}) {
  let list: string[]=[];
  if(Array.isArray(data)) list=data;
  else if(data){try{const parsed=JSON.parse(data);list=Array.isArray(parsed)?parsed:[];}catch{list=data.split(',').map(s=>s.trim());}}
  return <div className="flex flex-wrap gap-2">{list.filter(x=>/^(https?:|\/static\/|\/api\/archivos\/|data:image)/.test(x)).map((raw,i)=><EvidenciaItem key={`${raw}-${i}`} raw={raw} idx={i} />)}</div>;
}
function Card({title,children}:{title:string;children:React.ReactNode}){return <section className="gm-card-d rounded-xl p-5 space-y-4"><h2 className="text-lg font-bold">{title}</h2>{children}</section>;}
function Field({label,name,defaultValue,type='text',required=false,min,step}:{label:string;name:string;defaultValue?:string|number;type?:string;required?:boolean;min?:number;step?:number}){return <label className="block text-sm">{label}<input name={name} type={type} className="gm-input-d block w-full mt-1" defaultValue={defaultValue} required={required} min={min} step={step} /></label>;}
export default function OrdenPage(){
  const {id}=useParams(), orderId=Number(id), {user,isAdmin,isMecanico}=useAuth(), toast=useToast();
  const [flow,setFlow]=useState<Flujo|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[tab,setTab]=useState<string>('recepcion');
  const [productos,setProductos]=useState<Producto[]>([]),[usuarios,setUsuarios]=useState<Usuario[]>([]),[recDraft,setRecDraft]=useState<Partial<Recepcion>>({}),[items,setItems]=useState<Item[]>([draft()]),[diagFoto,setDiagFoto]=useState(''),[trabajoFoto,setTrabajoFoto]=useState(''),[danoFoto,setDanoFoto]=useState(''),[firmaEntrega,setFirmaEntrega]=useState(''),[approved,setApproved]=useState<number[]>([]),[prepared,setPrepared]=useState(false);
  const paymentKey=useRef(crypto.randomUUID());
  const staff=isAdmin||isMecanico, reception=isAdmin||!!user?.permisos?.includes('recepcion'), consume=isAdmin||!!user?.permisos?.includes('inventario_consumos');
  const load=useCallback(async()=>{setError('');try{const result=await tallerApi.flujo(orderId);setFlow(result.data);setRecDraft(result.data.recepcion??{});}catch(e){setError(getErrorMsg(e));}finally{setLoading(false);}},[orderId]);
  useEffect(()=>{if(!Number.isInteger(orderId)||orderId<=0){setError('Orden inválida');setLoading(false);return;}load();},[load,orderId]);
  useEffect(()=>{if(staff)productosApi.list().then(r=>setProductos(r.data)).catch(()=>{});if(isAdmin)usuariosApi.list().then(r=>setUsuarios(r.data)).catch(()=>{});},[staff,isAdmin]);
  const run=async(action:()=>Promise<unknown>,message:string)=>{if(busy)return false;setBusy(true);try{await action();await load();toast.success(message);return true;}catch(e){toast.error(getErrorMsg(e));await load();return false;}finally{setBusy(false);}};
  if(loading)return <p role="status">Cargando orden…</p>;
  if(error||!flow)return <div role="alert" className="space-y-3"><p>{error||'Orden no disponible'}</p><Button onClick={load}>Reintentar</Button><Link to="/dashboard">Volver al inicio</Link></div>;
  const r=flow.registro, closed=r.estado===3, budget=flow.presupuestos[0], rec=flow.recepcion;
  const receptionReady=!!rec?.completa, approvedBudget=!!budget&&['APROBADO_TOTAL','APROBADO_PARCIAL'].includes(budget.estado), canAnswer=isAdmin||!isMecanico, canWork=staff&&!closed;
  const mechanics=usuarios.filter(u=>u.roles?.some(role=>role.estado===1&&role.rol?.nombre==='MECANICO'));
  const waUrl = staff ? buildOrderWhatsappUrl(r) : null;
  const decide=(p:Presupuesto,decision:string)=>run(()=>tallerApi.decidir(p.id_presupuesto,{decision,items_aprobados_ids:decision==='APROBADO_PARCIAL'?approved:undefined,cobrar_solo_diagnostico:decision==='RECHAZADO',motivo:decision==='RECHAZADO'?'Rechazado por el cliente':undefined}),'Respuesta registrada');
  return <div className="space-y-5 pb-8">
    <Link to={staff?'/registros':'/portal'}>← {staff?'Órdenes':'Mi portal'}</Link>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold">Orden #{r.id_registro} · {r.placa}</h1><p>{r.nombre_cliente} · {r.marca_vehiculo} {r.modelo_vehiculo}</p><p className="text-sm opacity-60">{r.descripcion||r.tipo_servicio}</p>{(r.fecha_entrega_estimada||r.horas_estimadas!=null)&&<p className="text-xs opacity-75 mt-1">Entrega estimada: {r.fecha_entrega_estimada?fmtDate(r.fecha_entrega_estimada):'Sin fecha'} {r.horas_estimadas!=null?`· ${r.horas_estimadas} h estimadas`:''}</p>}</div><div className="text-sm space-y-1"><p>Trabajo: <strong>{ESTADO_REGISTRO[r.estado]?.label}</strong></p><p>Pago: <strong>{r.estado_pago??'PENDIENTE'}</strong></p><p>Total: {fmtMoney(r.costo_total)} · Saldo: {fmtMoney(r.saldo_pendiente??r.costo_total)}</p>{waUrl&&<a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 mt-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500">Avisar por WhatsApp</a>}</div></div>
    {r.revision_estado&&<p className="text-amber-600">Esta orden contiene un estado histórico pendiente de revisión.</p>}
    {canWork&&<form className="gm-card-d rounded-xl p-4 flex flex-wrap gap-3 items-end" onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);run(()=>registrosApi.actualizarEstimacion(orderId,{fecha_entrega_estimada:v.fecha_entrega_estimada||null,horas_estimadas:v.horas_estimadas!==''?Number(v.horas_estimadas):null}),'Estimación de tiempo actualizada');}}><label className="text-sm">Entrega estimada<input type="date" name="fecha_entrega_estimada" min={toIsoStr(r.fecha)} defaultValue={toIsoStr(r.fecha_entrega_estimada)} className="gm-input-d block mt-1" /></label><label className="text-sm">Horas estimadas<input type="number" name="horas_estimadas" min={0} step={0.5} defaultValue={r.horas_estimadas??''} placeholder="Ej. 4" className="gm-input-d block mt-1 w-32" /></label><Button type="submit" variant="secondary" loading={busy}>Guardar estimación</Button></form>}
    {isAdmin&&!closed&&<div className="gm-card-d rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        <form className="flex flex-wrap gap-3 items-end" onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);run(()=>tallerApi.asignarMecanicoAdicional(orderId,Number(v.mecanico),(v.rol_orden as 'PRINCIPAL'|'APOYO')||'PRINCIPAL'),'Mecánico asignado');}}>
          <label className="text-sm">Mecánico<select name="mecanico" required className="gm-input-d block mt-1" defaultValue={r.id_encargado??''}><option value="">Selecciona un mecánico</option>{mechanics.map(m=><option key={m.id_usuario} value={m.id_usuario}>{m.nombre_completo}</option>)}</select></label>
          <label className="text-sm">Rol<select name="rol_orden" className="gm-input-d block mt-1" defaultValue="PRINCIPAL"><option value="PRINCIPAL">Principal</option><option value="APOYO">Apoyo</option></select></label>
          <Button type="submit" loading={busy}>Asignar mecánico</Button>
        </form>
        <Button type="button" variant="secondary" loading={busy} onClick={()=>run(()=>tallerApi.crearEnlace(orderId,72),'Enlace privado de seguimiento generado')}>Generar enlace cliente</Button>
      </div>
      {!!flow.mecanicos?.length&&<div className="flex flex-wrap gap-2 text-xs">{flow.mecanicos.map(m=><span key={m.id_asignacion} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800">{m.nombre_mecanico||`Mecánico #${m.id_mecanico}`} ({m.rol_orden}) <button type="button" className="text-red-500 font-bold" onClick={()=>run(()=>tallerApi.retirarMecanico(orderId,m.id_mecanico),'Mecánico retirado')}>×</button></span>)}</div>}
      {!!flow.enlaces?.length&&<div className="space-y-1 text-xs border-t border-slate-200/50 dark:border-slate-800 pt-2">{flow.enlaces.slice(0,3).map(e=><div key={e.id_enlace} className="flex flex-wrap items-center justify-between gap-2"><span>Enlace: <a href={e.url_publica} target="_blank" rel="noreferrer" className="text-gm-red underline">{window.location.origin}{e.url_publica}</a> · {e.vigente?'Vigente':'Revocado/Expirado'}</span>{e.vigente&&<button type="button" className="text-red-500 underline" onClick={()=>run(()=>tallerApi.revocarEnlace(e.id_enlace),'Enlace revocado')}>Revocar</button>}</div>)}</div>}
    </div>}
    <nav className="flex gap-2 overflow-x-auto pb-2" aria-label="Etapas de la orden">{tabs.map(([key,label])=><button key={key} type="button" aria-current={tab===key?'step':undefined} onClick={()=>setTab(key)} className={`px-4 py-2 rounded-lg whitespace-nowrap border ${tab===key?'bg-red-600 text-white':'gm-card-d'}`}>{label}</button>)}</nav>

    {tab==='recepcion'&&<Card title="Recepción del carro">
      <p>{rec?(rec.completa?'Recepción completa':'Falta completar: '+rec.faltantes.join(', ')):'Todavía no hay una recepción registrada.'}</p>
      {reception&&!closed&&r.estado===0?<form key={rec?.id_recepcion??'new'} className="space-y-4" onSubmit={e=>{e.preventDefault();const formData=new FormData(e.currentTarget), v=Object.fromEntries(formData) as Record<string,string>, sinDanos=formData.get('sin_danos_previos')==='on', payload={...recDraft,...v,sin_danos_previos:sinDanos,id_registro:orderId,id_vehiculo:r.id_vehiculo,id_encargado:r.id_encargado||undefined,kilometraje:Number(v.kilometraje),crear_orden_automatica:false};run(()=>rec?tallerApi.actualizarRecepcion(rec.id_recepcion,payload):tallerApi.recepcion(payload),'Recepción guardada');}}>
        <div className="grid sm:grid-cols-2 gap-4"><Field name="kilometraje" label="Kilometraje de ingreso" type="number" min={0} required defaultValue={rec?.kilometraje??r.kilometraje??0} /><label>Nivel de combustible<select name="nivel_combustible" className="gm-input-d block w-full" defaultValue={rec?.nivel_combustible??'1/2'}>{['Vacío','1/4','1/2','3/4','Lleno'].map(x=><option key={x}>{x}</option>)}</select></label></div>
        <Field name="danos_previos" label="Condiciones físicas y daños previos" defaultValue={rec?.danos_previos??''} />
        <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="sin_danos_previos" defaultChecked={Boolean((rec as { sin_danos_previos?: boolean } | undefined)?.sin_danos_previos)} /> Vehículo evaluado sin daños previos visibles</label>
        <Field name="observaciones" label="Observaciones de ingreso" defaultValue={rec?.observaciones??''} />
        <div className="grid sm:grid-cols-2 gap-4">{fotos.map(([key,label])=><Foto key={key} label={label} value={recDraft[key]} disabled={busy} endpoint={`/recepciones/fotos?tipo=${key.replace('foto_','')}`} onChange={url=>setRecDraft(p=>({...p,[key]:url}))} />)}</div>
        <Firma value={recDraft.firma_cliente} disabled={busy} onChange={url=>setRecDraft(p=>({...p,firma_cliente:url}))} />
        <Button type="submit" loading={busy}>Guardar recepción</Button><p className="text-sm opacity-60">Puedes guardar el ingreso y completar después las fotos y la firma. El diagnóstico requiere la recepción completa.</p>
      </form>:rec&&<><p>Kilometraje: {rec.kilometraje} · Combustible: {rec.nivel_combustible}</p><p>{rec.danos_previos} {rec.observaciones}</p><ImageList data={fotos.map(([key])=>rec[key]??'')} /><ImageList data={rec.firma_cliente} /></>}
    </Card>}

    {tab==='diagnostico'&&<div className="space-y-4"><Card title="Diagnósticos registrados">{!flow.diagnosticos.length&&<p>No hay diagnósticos para esta orden.</p>}{flow.diagnosticos.map(d=><article key={d.id_diagnostico} className="border rounded-lg p-3 space-y-2"><p>{fmtDate(d.fecha)} · {d.origen_diagnostico}</p><p>{d.observaciones_generales}</p>{(d.escaner_utilizado||d.codigos_dtc||d.descripcion_escaner)&&<><p>Escáner: {d.escaner_utilizado} · DTC: {d.codigos_dtc || 'Sin códigos registrados'}</p><p>{d.descripcion_escaner}</p></>}<ul>{d.detalles?.map((x,i)=><li key={i}>{x.parte}: {x.estado} {x.observacion}</li>)}</ul><ImageList data={d.fotos_problemas} /></article>)}</Card>
      {canWork&&r.estado<2&&<Card title="Registrar diagnóstico">{!receptionReady?<p>Completa la recepción antes de registrar el diagnóstico.</p>:<form className="space-y-4" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,v=values(form);run(()=>tallerApi.diagnostico({id_registro:orderId,id_vehiculo:r.id_vehiculo,id_mecanico:isMecanico?user!.id_usuario:r.id_encargado||user!.id_usuario,id_recepcion:rec?.id_recepcion,kilometraje_ingreso:rec?.kilometraje??r.kilometraje,origen_diagnostico:v.origen,observaciones_generales:v.observaciones,escaner_utilizado:v.escaner||null,codigos_dtc:v.dtc||null,descripcion_escaner:v.lectura||null,fotos_problemas:diagFoto||null,detalles:sistemas.map(s=>({sistema:s,parte:s,estado:v['s_'+s],observacion:v['o_'+s]||null}))}),'Diagnóstico registrado').then(ok=>{if(ok){form.reset();setDiagFoto('');}});}}>
        <label>Origen<select name="origen" className="gm-input-d block w-full"><option value="CRITERIO_TECNICO">Criterio técnico del mecánico</option><option value="ESCANER">Resultados del escáner</option><option value="AMBOS">Criterio técnico y escáner</option></select></label>
        <div className="grid sm:grid-cols-2 gap-4">{sistemas.map(s=><div key={s} className="border rounded-lg p-3 space-y-2"><label>{s}<select required name={'s_'+s} defaultValue="" className="gm-input-d block w-full"><option value="">Selecciona un estado</option>{['BUENO','REGULAR','MALO','CRITICO'].map(x=><option key={x}>{x}</option>)}</select></label><Field name={'o_'+s} label="Hallazgos" /></div>)}</div>
        <label className="block text-sm">Hallazgos, diagnóstico y recomendaciones del mecánico<textarea name="observaciones" className="gm-input-d block w-full mt-1" rows={4} required /></label><Field name="escaner" label="Escáner utilizado, si corresponde" /><Field name="dtc" label="Códigos DTC" /><label className="block text-sm">Resultados del escáner e interpretación del mecánico<textarea name="lectura" className="gm-input-d block w-full mt-1" rows={3} /></label><Foto label="Evidencia o reporte PDF de escáner" value={diagFoto} onChange={setDiagFoto} endpoint="/diagnosticos/fotos-evidencia?sistema=GENERAL" disabled={busy} allowPdf /><Button type="submit" loading={busy}>Guardar diagnóstico</Button>
      </form>}</Card>}
    </div>}

    {tab==='presupuesto'&&<div className="space-y-4">{flow.presupuestos.map(p=><Card key={p.id_presupuesto} title={`${p.numero_presupuesto} · ${p.estado}`}><div className="overflow-x-auto"><table className="gm-table-d"><thead><tr><th>Trabajo / repuesto</th><th>Cantidad</th><th>Precio</th><th>Subtotal</th><th>Respuesta</th></tr></thead><tbody>{p.items.map(item=><tr key={item.id_item}><td>{canAnswer&&p.estado==='ENVIADO'&&<input type="checkbox" aria-label={`Aprobar ${item.descripcion}`} checked={approved.includes(item.id_item)} onChange={e=>setApproved(ids=>e.target.checked?[...ids,item.id_item]:ids.filter(x=>x!==item.id_item))} />} {item.descripcion}</td><td>{item.cantidad}</td><td>{fmtMoney(item.precio_unitario)}</td><td>{fmtMoney(item.subtotal)}</td><td>{item.estado_aprobacion}</td></tr>)}</tbody></table></div><p>Total propuesto: <strong>{fmtMoney(p.total_presupuestado)}</strong> · Aprobado: {fmtMoney(p.total_aprobado)}</p><p>{p.observaciones}</p>
      {isAdmin&&p.estado==='BORRADOR'&&!closed&&<Button loading={busy} onClick={()=>run(()=>tallerApi.enviar(p.id_presupuesto),'Presupuesto enviado al portal del cliente')}>Enviar al cliente</Button>}
      {canAnswer&&p.estado==='ENVIADO'&&!closed&&<div className="space-y-2"><p>{isAdmin?'Registrar la respuesta que dio el cliente:':'Selecciona tu respuesta al presupuesto:'}</p><div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>decide(p,'APROBADO_TOTAL')}>Aprobar todo</Button><Button variant="secondary" disabled={busy||!approved.some(id=>p.items.some(i=>i.id_item===id))} onClick={()=>decide(p,'APROBADO_PARCIAL')}>Aprobar seleccionados</Button><Button variant="danger" disabled={busy} onClick={()=>decide(p,'RECHAZADO')}>Rechazar reparación</Button></div><p className="text-xs opacity-60">El rechazo conserva el costo de diagnóstico indicado en la propuesta.</p></div>}
    </Card>)}{!flow.presupuestos.length&&<p>No hay presupuestos registrados.</p>}
      {isAdmin&&!closed&&(!budget||budget.estado==='RECHAZADO')&&<Card title="Preparar presupuesto">{!flow.diagnosticos.length?<p>Registra primero el diagnóstico de esta orden.</p>:<form className="space-y-4" onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);run(()=>tallerApi.presupuesto({id_registro:orderId,id_vehiculo:r.id_vehiculo,id_diagnostico:flow.diagnosticos[0]?.id_diagnostico,id_usuario:r.id_cliente,descuento:Number(v.descuento),costo_diagnostico:Number(v.costo_diagnostico),observaciones:v.observaciones,items}),'Presupuesto creado');}}>
        {items.map((item,i)=><div key={i} className="border rounded-lg p-3 space-y-2"><div className="grid sm:grid-cols-2 gap-2"><label>Tipo<select className="gm-input-d block w-full" value={item.tipo_item} onChange={e=>setItems(old=>old.map((x,n)=>n===i?{...draft(),tipo_item:e.target.value}:x))}><option value="MANO_OBRA">Mano de obra</option><option value="REPUESTO">Repuesto</option></select></label>{item.tipo_item==='REPUESTO'&&<label>Producto<select className="gm-input-d block w-full" value={item.id_producto??''} onChange={e=>{const p=productos.find(p=>p.id_producto===Number(e.target.value));setItems(old=>old.map((x,n)=>n===i?{...x,id_producto:p?.id_producto,descripcion:p?.nombre??'',precio_unitario:p?.pvp??0}:x));}}><option value="">Repuesto externo / manual</option>{productos.filter(p=>p.activo!==false).map(p=><option key={p.id_producto} value={p.id_producto}>{p.nombre} · Disp. {p.stock_disponible ?? Math.max(0, p.stock - (p.stock_reservado ?? 0))}</option>)}</select></label>}</div>
          <label>Descripción<input required className="gm-input-d block w-full" value={item.descripcion} onChange={e=>setItems(old=>old.map((x,n)=>n===i?{...x,descripcion:e.target.value}:x))} /></label><div className="grid grid-cols-2 gap-2"><label>Cantidad<input type="number" required min={item.id_producto?1:.01} step={item.id_producto?1:.01} className="gm-input-d block w-full" value={item.cantidad} onChange={e=>setItems(old=>old.map((x,n)=>n===i?{...x,cantidad:Number(e.target.value)}:x))} /></label><label>Precio unitario<input type="number" required min={0} step="0.01" className="gm-input-d block w-full" value={item.precio_unitario} onChange={e=>setItems(old=>old.map((x,n)=>n===i?{...x,precio_unitario:Number(e.target.value)}:x))} /></label></div><Button type="button" variant="secondary" disabled={items.length===1} onClick={()=>setItems(old=>old.filter((_,n)=>n!==i))}>Quitar concepto</Button>
        </div>)}<Button type="button" variant="secondary" onClick={()=>setItems(old=>[...old,draft()])}>Agregar concepto</Button><p>Subtotal: {fmtMoney(items.reduce((s,x)=>s+x.cantidad*x.precio_unitario,0))}</p>
        <Field name="descuento" label="Descuento" type="number" min={0} step={.01} defaultValue={0} /><Field name="costo_diagnostico" label="Costo del diagnóstico si se rechaza la reparación" type="number" min={0} step={.01} defaultValue={0} /><Field name="observaciones" label="Condiciones y observaciones para el cliente" /><Button type="submit" loading={busy}>Guardar presupuesto</Button>
      </form>}</Card>}
    </div>}

    {tab==='reparacion'&&<div className="space-y-4">
      <Card title="Trabajos solicitados">
        <p className="text-xs opacity-70">Lista de tareas del vehículo y su estado actual.</p>
        {!flow.trabajos?.length&&<p className="text-sm opacity-60">No hay trabajos estructurados registrados.</p>}
        {flow.trabajos?.map(t=><div key={t.id_trabajo} className="border rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <div><strong>{t.titulo}</strong> <span className="text-xs opacity-60">({t.tipo}{t.horas_estimadas!=null?` · ${t.horas_estimadas} h`:''})</span>{t.descripcion&&<p className="text-xs opacity-70">{t.descripcion}</p>}</div>
          <div className="flex items-center gap-2">
            {canWork?<select className="gm-input-d text-xs" value={t.estado} onChange={e=>run(()=>tallerApi.actualizarTrabajo(orderId,t.id_trabajo,{estado:e.target.value}),'Estado del trabajo actualizado')}><option value="PENDIENTE">PENDIENTE</option><option value="EN_PROCESO">EN_PROCESO</option><option value="COMPLETADO">COMPLETADO</option><option value="CANCELADO">CANCELADO</option></select>:<span className="text-xs font-bold">{t.estado}</span>}
            {canWork&&<button type="button" className="text-xs text-red-500 underline" onClick={()=>run(()=>tallerApi.eliminarTrabajo(orderId,t.id_trabajo),'Trabajo eliminado')}>Quitar</button>}
          </div>
        </div>)}
        {canWork&&<form className="grid sm:grid-cols-4 gap-2 items-end pt-2 border-t" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,v=values(form);run(()=>tallerApi.crearTrabajo(orderId,{titulo:v.titulo,descripcion:v.descripcion||null,tipo:v.tipo,horas_estimadas:v.horas?Number(v.horas):null}),'Trabajo agregado').then(ok=>{if(ok)form.reset();});}}>
          <Field name="titulo" label="Título del trabajo" required />
          <Field name="descripcion" label="Detalle" />
          <label className="text-sm">Tipo<select name="tipo" className="gm-input-d block w-full mt-1"><option value="SOLICITADO">SOLICITADO</option><option value="ADICIONAL">ADICIONAL</option><option value="DIAGNOSTICO">DIAGNOSTICO</option></select></label>
          <div className="flex gap-2 items-end"><Field name="horas" label="Horas" type="number" min={0.5} step={0.5} /><Button type="submit" loading={busy}>Agregar</Button></div>
        </form>}
      </Card>
      <Card title="Repuestos de esta orden">
        <p className="text-xs opacity-75">
          <strong>Apartar (reservar)</strong> separa unidades sin descontarlas todavía · <strong>Retirar para instalar</strong> o <strong>Usar por código</strong> descuenta de bodega una sola vez · <strong>Devolver</strong> regresa repuestos no usados.
        </p>
        {consume&&!closed&&<div className="flex flex-wrap gap-2 items-center">
          {approvedBudget&&<Button loading={busy} onClick={()=>run(()=>tallerApi.reservar(budget!.id_presupuesto),'Repuestos aprobados apartados para la orden')}>Apartar (reservar) repuestos aprobados</Button>}
          <Link className="inline-flex items-center px-3 py-2 rounded-xl border border-orange-500/40 bg-orange-500/10 text-orange-600 dark:text-orange-400 text-xs font-bold hover:bg-orange-500/20" to={`/inventario/escaneo?orden=${orderId}&tipo=salida`}>Usar repuesto por código de barras</Link>
          {isAdmin&&<Link className="inline-flex items-center px-3 py-2 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs font-bold hover:bg-sky-500/20" to={`/inventario/escaneo?orden=${orderId}&tipo=devolucion`}>Devolver repuesto a bodega</Link>}
        </div>}
        {!flow.reservas.length&&<p className="text-sm opacity-65">No hay repuestos apartados (reservados) en esta orden.</p>}
        {flow.reservas.map(res=><div key={res.id_reserva} className="border rounded-lg p-3 flex flex-wrap justify-between items-center gap-3">
          <p className="text-sm"><strong>{res.producto_nombre||res.nombre_producto||`Producto #${res.id_producto}`}</strong> · {res.cantidad} unidad(es) · <span className="font-semibold">{res.estado==='RESERVADO'?'Apartado (sin retirar aún)':res.estado==='RETIRADO'?'Retirado para instalación':'Liberado'}</span></p>
          {res.estado==='RESERVADO'&&!closed&&<div className="flex gap-2">{consume&&<Button disabled={busy} onClick={()=>run(()=>tallerApi.retirar(res.id_reserva),'Consumo verificado sin descuentos duplicados')}>Retirar para instalar</Button>}{isAdmin&&<Button variant="secondary" disabled={busy} onClick={()=>run(()=>tallerApi.liberar(res.id_reserva),'Reserva liberada')}>Liberar apartado</Button>}</div>}
        </div>)}
      {!!flow.repuestos_consumidos?.length&&<div className="border-t pt-3 space-y-1"><p className="text-xs font-bold uppercase opacity-60">Repuestos realmente consumidos en esta orden</p>{flow.repuestos_consumidos.map(rc=><div key={rc.id_producto} className="flex justify-between text-sm"><span>{rc.nombre} ({rc.cantidad_consumida} {rc.unidad_medida??'UNIDAD'})</span><strong>{fmtMoney(rc.subtotal_estimado)}</strong></div>)}</div>}
      </Card>
      <Card title="Recomendaciones técnicas para el cliente">
        {!flow.recomendaciones?.length&&<p className="text-sm opacity-60">Sin recomendaciones registradas aún.</p>}
        {flow.recomendaciones?.map(rec=><div key={rec.id_recomendacion} className="border rounded-lg p-3 text-sm"><span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded mr-2 ${rec.prioridad==='URGENTE'?'bg-red-100 text-red-700':rec.prioridad==='PREVENTIVA'?'bg-amber-100 text-amber-700':'bg-blue-100 text-blue-700'}`}>{rec.prioridad}</span>{rec.descripcion}</div>)}
        {canWork&&<form className="flex flex-wrap gap-2 items-end pt-2 border-t" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,v=values(form);run(()=>tallerApi.crearRecomendacion(orderId,{prioridad:v.prioridad as 'INFORMATIVA'|'PREVENTIVA'|'URGENTE',descripcion:v.descripcion}),'Recomendación guardada').then(ok=>{if(ok)form.reset();});}}>
          <label className="text-sm">Prioridad<select name="prioridad" className="gm-input-d block mt-1"><option value="PREVENTIVA">PREVENTIVA</option><option value="URGENTE">URGENTE</option><option value="INFORMATIVA">INFORMATIVA</option></select></label>
          <div className="flex-1 min-w-[200px]"><Field name="descripcion" label="Recomendación para el cliente" required /></div>
          <Button type="submit" loading={busy}>Guardar</Button>
        </form>}
      </Card>
      <Card title="Trabajos realizados">{!flow.bitacoras.length&&<p>No hay avances registrados.</p>}{flow.bitacoras.map(log=><article key={log.id_bitacora} className="border rounded-lg p-3 space-y-2"><p>{fmtDate(log.fecha)} · {log.horas_trabajadas} h</p><p>{log.descripcion_trabajo}</p><ImageList data={log.fotos_evidencia} /></article>)}
        {canWork&&approvedBudget&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,v=values(form);run(()=>tallerApi.bitacora({id_registro:orderId,descripcion_trabajo:v.descripcion,horas_trabajadas:Number(v.horas),fotos_evidencia:trabajoFoto||null}),'Avance guardado').then(ok=>{if(ok){form.reset();setTrabajoFoto('');}});}}><Field name="descripcion" label="Trabajo realizado y recomendaciones" required /><Field name="horas" label="Horas trabajadas" type="number" min={0} step={.25} required defaultValue={0} /><Foto label="Fotografía del trabajo" endpoint="/reparaciones/fotos?tipo=avance" value={trabajoFoto} onChange={setTrabajoFoto} disabled={busy} /><Button type="submit" loading={busy}>Guardar avance</Button></form>}
      </Card>
      <Card title="Daños adicionales">{flow.danos.map(d=><article key={d.id_dano} className="border rounded-lg p-3 space-y-2"><p>{d.descripcion} · {fmtMoney(d.costo_estimado)} · {d.estado}</p><ImageList data={d.fotos_evidencia} />{canAnswer&&d.estado==='PENDIENTE'&&!closed&&<div className="flex gap-2"><Button disabled={busy} onClick={()=>run(()=>tallerApi.decidirDano(d.id_dano,true),'Daño adicional aprobado')}>Aprobar</Button><Button variant="secondary" disabled={busy} onClick={()=>run(()=>tallerApi.decidirDano(d.id_dano,false),'Daño adicional rechazado')}>Rechazar</Button></div>}</article>)}{!flow.danos.length&&<p>No hay daños adicionales reportados.</p>}
        {canWork&&approvedBudget&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();const form=e.currentTarget,v=values(form);run(()=>tallerApi.dano({id_registro:orderId,descripcion:v.descripcion,costo_estimado:Number(v.costo),id_producto:v.producto?Number(v.producto):null,fotos_evidencia:danoFoto||null}),'Daño enviado para aprobación').then(ok=>{if(ok){form.reset();setDanoFoto('');}});}}><Field name="descripcion" label="Daño detectado" required /><Field name="costo" label="Costo adicional propuesto" type="number" min={0} step={.01} defaultValue={0} /><label>Repuesto sugerido<select name="producto" className="gm-input-d block w-full"><option value="">No aplica / externo</option>{productos.map(p=><option key={p.id_producto} value={p.id_producto}>{p.nombre}</option>)}</select></label><Foto label="Evidencia del daño" endpoint="/reparaciones/fotos?tipo=dano" value={danoFoto} onChange={setDanoFoto} disabled={busy} /><Button type="submit" loading={busy}>Reportar daño adicional</Button></form>}
      </Card>
    </div>}

    {tab==='calidad'&&<Card title="Control de calidad">{!flow.controles.length&&<p>No hay controles registrados.</p>}{flow.controles.map(c=><article key={c.id_control} className="border rounded-lg p-3"><p>{fmtDate(c.fecha)} · {c.paso_inspeccion?'Aprobado':'Devuelto a reparación'}</p><p>{c.observaciones||c.motivo_devolucion}</p></article>)}
      {canWork&&approvedBudget&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);run(()=>tallerApi.calidad({id_registro:orderId,paso_inspeccion:v.resultado==='si',observaciones:v.observaciones,motivo_devolucion:v.motivo||null,escaner_utilizado:v.escaner||null,codigos_dtc_detectados:v.dtc||'Sin códigos de falla'}),'Control de calidad registrado');}}><label>Resultado<select name="resultado" className="gm-input-d block w-full"><option value="si">Superó la inspección</option><option value="no">Requiere corrección sin costo adicional</option></select></label><Field name="observaciones" label="Pruebas realizadas y observaciones" required /><Field name="motivo" label="Motivo de devolución, si no supera la inspección" /><Field name="escaner" label="Escáner utilizado, si corresponde" /><Field name="dtc" label="Códigos detectados" /><Button type="submit" loading={busy}>Guardar control</Button><p className="text-sm opacity-60">La orden solo finaliza después de registrar los avances y los repuestos utilizados.</p></form>}
    </Card>}

    {tab==='cobro'&&<Card title="Costos y pagos"><p>Servicio: <strong>{fmtMoney(r.costo_total)}</strong> · Cobrado: {fmtMoney(r.monto_pagado??0)} · Pendiente: <strong>{fmtMoney(r.saldo_pendiente??r.costo_total)}</strong></p>{r.pagos?.map(p=><p key={p.id_pago}>{fmtDate(p.fecha)} · {p.metodo} · {fmtMoney(p.monto)}</p>)}
      {isAdmin&&!closed&&r.estado===2&&<><form className="space-y-3" onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);run(()=>tallerApi.prepararCobro({id_registro:orderId,tarifa_hora_mecanico:Number(v.tarifa)}),'Liquidación preparada').then(ok=>{if(ok)setPrepared(true);});}}><Field name="tarifa" label="Tarifa interna del mecánico por hora" type="number" min={0} step={.01} defaultValue={10} /><Button loading={busy} type="submit">Preparar liquidación y comprobante</Button></form>
        <form className="space-y-3 border-t pt-4" onChange={()=>{paymentKey.current=crypto.randomUUID();}} onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);run(()=>registrosApi.pagar(orderId,Number(v.monto),v.metodo,v.referencia||undefined,paymentKey.current),'Pago registrado').then(ok=>{if(ok){paymentKey.current=crypto.randomUUID();setPrepared(false);}});}}><p>{prepared?'Liquidación lista.':'Prepara primero la liquidación para verificar el total del servicio.'}</p><Field name="monto" label="Importe recibido" type="number" min={.01} step={.01} defaultValue={r.saldo_pendiente??r.costo_total} required /><label>Método<select name="metodo" className="gm-input-d block w-full"><option>EFECTIVO</option><option>TRANSFERENCIA</option><option>TARJETA</option></select></label><Field name="referencia" label="Referencia del pago" /><Button type="submit" loading={busy} disabled={!prepared||(r.saldo_pendiente??r.costo_total)<=0}>Registrar pago o abono</Button></form>
      </>}
    </Card>}

    {tab==='entrega'&&<Card title="Entrega del carro">{flow.entrega?<><p>Entregado a {flow.entrega.persona_recibe} · {fmtDate(flow.entrega.fecha_entrega)}</p><ImageList data={flow.entrega.firma_cliente_entrega} /><Link to={`/invoice/${orderId}`}>Consultar comprobante</Link></>:<><p>La entrega requiere trabajo finalizado, saldo pagado y firma de conformidad.</p>{isAdmin&&r.estado===2&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);run(()=>tallerApi.entregar({id_registro:orderId,persona_recibe:v.persona,cedula_recibe:v.cedula||null,kilometraje_salida:Number(v.kilometraje),firma_cliente_entrega:firmaEntrega,observaciones:v.observaciones}),'Carro entregado');}}><Field name="persona" label="Nombre de quien recibe" required /><Field name="cedula" label="Identificación de quien recibe" /><Field name="kilometraje" label="Kilometraje de salida" type="number" min={r.kilometraje??0} defaultValue={r.kilometraje??0} required /><Field name="observaciones" label="Recomendaciones y observaciones de entrega" /><Firma value={firmaEntrega} onChange={setFirmaEntrega} disabled={busy} /><Button type="submit" loading={busy} disabled={!firmaEntrega||((r.saldo_pendiente??r.costo_total)>0)}>Confirmar entrega</Button></form>}</>}
    </Card>}
  </div>;
}
