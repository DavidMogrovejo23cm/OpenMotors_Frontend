import { VEHICLE_TYPES } from '../../lib/constants';
/* ─────────────────────────────────────────────
   OpenMotors — Carros Page  (Redesign Premium)
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, Car, Gauge, User, Calendar, ClipboardList, ImageIcon, Camera, X } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { LecturaPlaca } from './LecturaPlaca';
import { carrosApi, usuariosApi } from '../../lib/api';
import { comprimirImagen, imagenCarro, validarArchivoImagen } from '../../lib/fotos';
import { ArchivoPrivadoImg } from '../../components/ui/ArchivoPrivadoImg';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { paginateItems } from '../../lib/pagination';
import Pagination from '../../components/ui/Pagination';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../contexts/AuthContext';
import { getErrorMsg } from '../../lib/utils';
import {
  filtrarPlaca,
  filtrarSoloLetras,
  validarColorVehiculo,
  validarPlacaVehiculo,
  validarVinVehiculo,
} from '../../lib/validaciones';
import type { Carro, Usuario } from '../../types';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Modal from '../../components/ui/Modal';
import Badge from '../../components/ui/Badge';
import { PageHeader, StateBlock } from '../../components/ui/WorkshopUI';

/* Tipos de carro disponibles en el taller. */
const TIPOS = VEHICLE_TYPES;

/* Marcas comunes en Ecuador (datalist, no restringe texto libre) */
const MARCAS_EC = ['Chevrolet', 'Toyota', 'Kia', 'Hyundai', 'Suzuki', 'Nissan', 'Ford', 'Renault', 'Mazda', 'Volkswagen', 'Honda'];

function esPropietarioElegible(u: Usuario, isAdmin: boolean, currentUserId?: number): boolean {
  if (isAdmin) return true;
  if (currentUserId != null && u.id_usuario === currentUserId) return false;
  const roles = (u.roles ?? []) as unknown[];
  const activeRoleNames = roles
    .filter((r) => {
      if (typeof r === 'string') return true;
      if (typeof r !== 'object' || r === null) return false;
      const role = r as { estado?: number };
      return role.estado === 1 || role.estado === undefined;
    })
    .map((r) => {
      const raw = typeof r === 'string'
        ? r
        : ((r as { rol?: { nombre?: string }; nombre?: string }).rol?.nombre
          ?? (r as { nombre?: string }).nombre ?? '');
      return raw.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    })
    .filter(Boolean);
  if (activeRoleNames.includes('ADMIN') || activeRoleNames.includes('MECANICO')) return false;
  return activeRoleNames.includes('CLIENTE');
}

function dataUrlToFile(dataUrl: string, filename = 'vehiculo.jpg'): File {
  const [header, b64] = dataUrl.split(',');
  const mime = header?.match(/data:([^;]+)/)?.[1] || 'image/jpeg';
  const bin = atob(b64 ?? '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mime });
}

const schema = z.object({
  placa: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .superRefine((val, ctx) => {
      const err = validarPlacaVehiculo(val);
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
  anio: z.coerce
    .number({ error: 'Ingresa un año válido' })
    .int('El año debe ser un número entero')
    .min(1950, 'El año mínimo permitido es 1950')
    .max(new Date().getFullYear() + 1, `El año máximo permitido es ${new Date().getFullYear() + 1}`),
  marca: z.string().trim().min(2, 'La marca debe tener al menos 2 caracteres'),
  modelo: z.string().trim().min(1, 'El modelo es obligatorio'),
  nombre_vehiculo: z.string().trim().optional(),
  tipo_vehiculo: z.string().min(1, 'Selecciona el tipo de vehículo'),
  kilometraje: z.coerce
    .number({ error: 'Ingresa un kilometraje válido' })
    .int('El kilometraje debe ser entero')
    .nonnegative('El kilometraje no puede ser negativo'),
  color: z
    .string()
    .trim()
    .max(60, 'Máximo 60 caracteres')
    .optional()
    .superRefine((val, ctx) => {
      const err = validarColorVehiculo(val ?? '');
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
  vin: z
    .string()
    .trim()
    .max(50, 'Máximo 50 caracteres')
    .optional()
    .superRefine((val, ctx) => {
      const err = validarVinVehiculo(val ?? '');
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
  id_usuario: z.coerce
    .number({ error: 'Selecciona un cliente propietario' })
    .int()
    .positive('Debes asociar el vehículo a un cliente propietario'),
  confirmar_retroceso_km: z.boolean().optional(),
  motivo_retroceso_km: z.string().trim().optional(),
  /* La foto NO va en el formulario: se maneja aparte (imageFile) para no
     arrastrar valores viejos/vacíos al PUT y dañar otros carros. */
});
type Form = z.infer<typeof schema>;


/* ─── Skeleton Card ─── */
function SkeletonCard() {
  return (
    <div className="carro-card-skeleton">
      <div className="carro-card-sk-header">
        <div className="sk-pill" />
        <div className="sk-actions" />
      </div>
      <div className="carro-card-sk-body">
        <div className="sk-title" />
        <div className="sk-sub" />
      </div>
      <div className="carro-card-sk-stats">
        {[1, 2, 3, 4].map((i) => <div key={i} className="sk-stat" />)}
      </div>
      <div className="carro-card-sk-footer" />
    </div>
  );
}

/* ─── Ficha limpia de vehículo ─── */
function CarroCard({
  carro, ownerName, onEdit, onDelete, canManage = false, canDelete = false,
}: {
  carro: Carro; ownerName: string; index?: number;
  onEdit: (m: Carro) => void; onDelete: (m: Carro) => void;
  canManage?: boolean; canDelete?: boolean;
}) {
  const navigate = useNavigate();
  const foto = imagenCarro(carro);
  const km = (carro.kilometraje ?? 0).toLocaleString('es-EC');

  return (
    <article
      className="carro-card flex flex-col cursor-pointer"
      onClick={() => navigate(`/carros/${carro.id_vehiculo}`)}
    >
      {/* Foto real del vehículo cuando existe; si no, cabecera compacta sin relleno */}
      {foto ? (
        <div className="relative h-36 w-full bg-slate-100 dark:bg-white/[0.04] border-b border-slate-200 dark:border-white/10">
          <ArchivoPrivadoImg
            src={foto}
            alt={`${carro.marca} ${carro.modelo} (${carro.placa})`}
            className="w-full h-full object-cover block"
            fallback={(
              <div className="w-full h-full flex items-center justify-center text-slate-400">
                <Car size={28} aria-hidden="true" />
              </div>
            )}
          />
          <div className="absolute top-2.5 left-2.5">
            <Badge variant="default" className="bg-white/95 dark:bg-[#161B24]/95">
              {carro.tipo_vehiculo || 'Vehículo'}
            </Badge>
          </div>
          {canManage && (
            <div className="absolute top-2.5 right-2.5 flex flex-col md:flex-row items-center gap-1.5 sm:gap-1">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onEdit(carro); }}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-8 sm:h-8 rounded-lg bg-white/95 dark:bg-[#161B24]/95 border border-slate-200 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-[#C81E2B]"
                aria-label={`Editar ${carro.placa}`}
                title="Editar vehículo"
              >
                <Pencil size={13} />
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onDelete(carro); }}
                  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-8 sm:h-8 rounded-lg bg-white/95 dark:bg-[#161B24]/95 border border-slate-200 dark:border-white/15 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-red-700"
                  aria-label={`Eliminar ${carro.placa}`}
                  title="Eliminar vehículo"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="px-4 pt-3.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-2">
          <Badge variant="default">{carro.tipo_vehiculo || 'Vehículo'}</Badge>
          {canManage && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onEdit(carro); }}
                className="icon-btn"
                aria-label={`Editar ${carro.placa}`}
                title="Editar vehículo"
              >
                <Pencil size={13} />
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onDelete(carro); }}
                  className="icon-btn danger"
                  aria-label={`Eliminar ${carro.placa}`}
                  title="Eliminar vehículo"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Identificación principal */}
      <div className="p-4 flex-1 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="plate-tag">{carro.placa}</span>
          {carro.color && (
            <span className="text-xs text-slate-500 dark:text-slate-400 truncate">{carro.color}</span>
          )}
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
            {carro.marca} <span className="font-semibold text-slate-600 dark:text-slate-300">{carro.modelo}</span>
          </h3>
          {carro.nombre_vehiculo && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">“{carro.nombre_vehiculo}”</p>
          )}
        </div>

        {/* Datos clave sin duplicados */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-white/10 text-xs">
          <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <Gauge size={14} className="text-slate-400 shrink-0" aria-hidden="true" />
            <span className="font-semibold tabular-nums">{km} km</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
            <Calendar size={14} className="text-slate-400 shrink-0" aria-hidden="true" />
            <span className="font-semibold tabular-nums">Año {carro.anio}</span>
          </div>
        </div>
      </div>

      {/* Pie: propietario + acceso directo a diagnóstico */}
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-white/[0.02] border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <User size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
            {ownerName}
          </span>
        </div>
        <Link
          to={`/diagnostico?carro_id=${carro.id_vehiculo}`}
          onClick={(e) => e.stopPropagation()}
          className="min-h-[44px] inline-flex items-center gap-1 px-1 text-xs font-semibold text-[#C81E2B] dark:text-red-400 hover:underline shrink-0"
        >
          <ClipboardList size={13} /> Diagnóstico
        </Link>
      </div>
    </article>
  );
}

/* ═══════════════ MAIN PAGE ═══════════════ */
export default function CarrosPage() {
  const pageRef = useRef<HTMLDivElement>(null);
  const imgInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user: me, isAdmin, isMecanico, isCliente } = useAuth();

  /** Admin y mecánico tienen acceso completo (crear/editar/eliminar, ver todo) */
  const canManage = isAdmin || (isMecanico && (me?.permisos?.includes("recepcion") ?? false));

  const [carros, setCarros] = useState<Carro[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filterTipo, setFilterTipo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Carro | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Carro | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [ownerQuery, setOwnerQuery] = useState('');

  const { register, handleSubmit, reset, watch, setError, setValue, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(schema) as Resolver<Form>,
  });
  const watchedKm = watch('kilometraje');
  const watchedOwnerId = Number(watch('id_usuario') ?? 0);
  const kmRetrocede = Boolean(editTarget && Number(watchedKm) < Number(editTarget.kilometraje ?? 0));

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      if (isCliente && !isMecanico && !canManage && me) {
        // Cliente: solo sus propios carros, sin llamar a la lista completa
        const { data } = await carrosApi.byUser(me.id_usuario);
        setCarros(data as Carro[]);
        setUsuarios([me as unknown as Usuario]);
      } else {
        // Admin / Mecánico: todas los carros y todos los propietarios
        const [m, u] = await Promise.allSettled([carrosApi.list(), usuariosApi.list()]);
        if (m.status === 'fulfilled') setCarros(m.value.data as Carro[]);
        if (u.status === 'fulfilled') setUsuarios(u.value.data as Usuario[]);
      }
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [isCliente, isMecanico, canManage, me]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openCreate = useCallback(() => {
    setEditTarget(null);
    setImageFile(null); setImagePreview(null);
    setOwnerQuery('');
    reset({
      placa: '',
      anio: new Date().getFullYear(),
      marca: '',
      modelo: '',
      nombre_vehiculo: '',
      tipo_vehiculo: '',
      kilometraje: 0,
      color: '',
      vin: '',
      id_usuario: canManage ? 0 : (me?.id_usuario ?? 0),
      confirmar_retroceso_km: false,
      motivo_retroceso_km: '',
    });
    setModalOpen(true);
  }, [canManage, me?.id_usuario, reset]);

  useEffect(() => {
    if (searchParams.get('nuevo') === '1' && canManage) {
      openCreate();
      const next = new URLSearchParams(searchParams);
      next.delete('nuevo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, canManage, openCreate]);

  const openEdit = (m: Carro) => {
    setEditTarget(m);
    setImageFile(null); setImagePreview(null);
    setOwnerQuery('');
    reset({
      placa: m.placa, anio: m.anio, marca: m.marca, modelo: m.modelo,
      nombre_vehiculo: m.nombre_vehiculo ?? '', tipo_vehiculo: m.tipo_vehiculo,
      kilometraje: m.kilometraje, color: m.color ?? '', vin: m.vin ?? '',
      id_usuario: m.id_usuario, confirmar_retroceso_km: false, motivo_retroceso_km: '',
    });
    setModalOpen(true);
  };

  const handleSelectImageFile = (f?: File | null) => {
    if (!f) return;
    const err = validarArchivoImagen(f);
    if (err) {
      toast.error(err, 'Foto inválida');
      return;
    }
    setImageFile(f);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(reader.result as string);
    reader.readAsDataURL(f);
  };

  const onSubmit = async (data: Form) => {
    if (editTarget && data.kilometraje < (editTarget.kilometraje ?? 0) && !data.confirmar_retroceso_km) {
      setError('kilometraje', {
        type: 'manual',
        message: `El kilometraje es menor al actual (${editTarget.kilometraje} km). Marca la confirmación de corrección abajo.`,
      });
      return;
    }
    setSaving(true);
    /* Capturamos el id del carro editado UNA sola vez: así una foto SIEMPRE
       se guarda en el carro correcta, sin importar re-renders o cambios de estado. */
    const carroIdEditada = editTarget?.id_vehiculo ?? null;
    try {
      let fotoUrl: string | null = null;
      if (imageFile) {
        let dataUrl: string;
        try {
          dataUrl = await comprimirImagen(imageFile);
        } catch (compErr) {
          toast.error(getErrorMsg(compErr) || 'No se pudo procesar la imagen seleccionada.', 'Foto');
          return;
        }
        setUploadMsg('Subiendo imagen...');
        try {
          const archivoComprimido = dataUrlToFile(dataUrl, imageFile.name || 'vehiculo.jpg');
          const form = new FormData();
          form.append('archivo', archivoComprimido);
          const res = await carrosApi.upload(form);
          const payload = res?.data as { url?: string; detail?: string; error?: string; message?: string } | undefined;
          if (!payload?.url || typeof payload.url !== 'string') {
            throw new Error(
              payload?.detail || payload?.error || payload?.message || 'No se pudo subir la foto del vehículo.',
            );
          }
          fotoUrl = payload.url;
        } catch (uploadErr) {
          toast.error(getErrorMsg(uploadErr) || 'No se pudo subir la foto del vehículo.', 'Foto');
          return;
        }
      }
      if (carroIdEditada != null) {
        await carrosApi.update(carroIdEditada, {
          ...data,
          ...(fotoUrl ? { ruta_imagen_vehiculo: fotoUrl } : {}),
        });
        toast.success('Vehículo y propietario actualizados correctamente');
      } else {
        const { data: nueva } = await carrosApi.create({
          ...data,
          ...(fotoUrl ? { ruta_imagen_vehiculo: fotoUrl } : {}),
        });
        const creada = nueva as Carro;
        if (fotoUrl && creada?.id_vehiculo && !creada.ruta_imagen_vehiculo) {
          try {
            await carrosApi.update(creada.id_vehiculo, { ruta_imagen_vehiculo: fotoUrl });
          } catch (updateErr) {
            toast.error(`Vehículo creado, pero la foto no se guardó: ${getErrorMsg(updateErr)}`);
          }
        }
        toast.success('Vehículo registrado y asociado al cliente');
      }
      setModalOpen(false);
      setImageFile(null); setImagePreview(null);
      fetchData();
    } catch (err) {
      const msg = getErrorMsg(err);
      const low = msg.toLowerCase();
      if (low.includes('placa')) setError('placa', { type: 'server', message: msg });
      if (low.includes('propietario') || low.includes('usuario')) setError('id_usuario', { type: 'server', message: msg });
      if (low.includes('kilometraje')) setError('kilometraje', { type: 'server', message: msg });
      toast.error(msg);
    }
    finally { setSaving(false); setUploadMsg(null); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await carrosApi.remove(deleteTarget.id_vehiculo);
      toast.success('Vehículo eliminado');
      setDeleteTarget(null);
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setDeleting(false); }
  };

  const ownerName = (id: number) =>
    usuarios.find((u) => u.id_usuario === id)?.nombre_completo ?? '—';

  const filtered = carros.filter((m) => {
    const matchQ = matchesSearch(search, [
      m.placa,
      m.marca,
      m.modelo,
      m.tipo_vehiculo,
      m.anio,
      ownerName(m.id_usuario),
    ]);
    const matchTipo = filterTipo === '' || m.tipo_vehiculo === filterTipo;
    return matchQ && matchTipo;
  });
  const paginated = paginateItems(filtered, page, pageSize);

  const hasActiveFilters = hasMinSearch(search) || Boolean(filterTipo);

  /* Stats summary */
  const tiposUnicos = [...new Set(carros.map((m) => m.tipo_vehiculo))];

  return (
    <div ref={pageRef} className="mp-root">
      {/* ─── Cabecera ─── */}
      <PageHeader
        section="Trabajo diario · Vehículos"
        title={canManage ? 'Vehículos registrados' : 'Mis vehículos'}
        description="Encuentra rápidamente placas, propietarios, kilometraje, historial de órdenes y diagnósticos."
        meta={<Badge variant="default">{carros.length} registrados</Badge>}
        actions={
          canManage ? (
            <Button icon={<Plus size={16} />} onClick={openCreate}>
              Registrar vehículo
            </Button>
          ) : undefined
        }
      />

      {/* ─── Buscador + filtros por tipo ─── */}
      <div className="om-surface p-3.5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="w-full sm:flex-1 sm:max-w-lg">
            <div className="search-d w-full">
              <Search size={15} />
              <input
                className="gm-input-d w-full"
                placeholder="Buscar por placa, marca, modelo o propietario..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
              {search && (
                <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Limpiar búsqueda">
                  <X size={14} />
                </button>
              )}
            </div>
            <SearchMinHint query={search} />
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums sm:pt-2.5">
            {filtered.length} de {carros.length} vehículo{carros.length === 1 ? '' : 's'} · {tiposUnicos.length} tipos
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`filter-chip ${filterTipo === '' ? 'active' : ''}`}
            onClick={() => { setFilterTipo(''); setPage(1); }}
          >
            Todos
          </button>
          {TIPOS.map((t) => (
            <button
              key={t}
              type="button"
              className={`filter-chip ${filterTipo === t ? 'active' : ''}`}
              onClick={() => { setFilterTipo(filterTipo === t ? '' : t); setPage(1); }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* ─── Grid de fichas ─── */}
      {loading ? (
        <div className="mp-grid">
          {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : filtered.length === 0 ? (
        <StateBlock
          kind="empty"
          icon={Car}
          title={hasActiveFilters ? 'No encontramos vehículos con ese filtro' : 'Aún no hay vehículos registrados'}
          description={
            hasActiveFilters
              ? 'Prueba buscando por otra placa o limpia los filtros activos.'
              : 'Registra el primer vehículo para crear órdenes y llevar su historial.'
          }
          actionLabel={hasActiveFilters ? 'Limpiar filtros' : canManage ? 'Registrar vehículo' : undefined}
          onAction={
            hasActiveFilters
              ? () => { setSearch(''); setFilterTipo(''); }
              : canManage
                ? openCreate
                : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="mp-grid">
            {paginated.items.map((m, i) => (
              <CarroCard
                key={m.id_vehiculo}
                carro={m}
                ownerName={ownerName(m.id_usuario)}
                onEdit={openEdit}
                onDelete={setDeleteTarget}
                index={i}
                canManage={canManage}
                canDelete={isAdmin}
              />
            ))}
          </div>
          <Pagination
            total={filtered.length}
            page={paginated.page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[9, 18, 36]}
            itemLabel="vehículos"
          />
        </div>
      )}

      {/* ─── Modal crear/editar ─── */}
      <Modal
        open={modalOpen}
        onClose={() => { if (!saving) setModalOpen(false); }}
        dismissible={!saving}
        title={editTarget ? 'Editar vehículo' : 'Registrar nuevo vehículo'}
        size="lg"
        footer={
          <>
            {uploadMsg && (
              <span style={{ fontSize: 12, color: '#3B82F6', fontWeight: 600, marginRight: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 12, height: 12, borderRadius: '50%', border: '2px solid rgba(59,130,246,0.3)', borderTopColor: '#3B82F6', animation: 'spin .7s linear infinite', display: 'inline-block' }} />
                {uploadMsg}
              </span>
            )}
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button form="carro-form" type="submit" loading={saving}>
              {editTarget ? 'Guardar cambios' : 'Registrar vehículo'}
            </Button>
          </>
        }
      >
        <form id="carro-form" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">

          {/* Aviso de privacidad legible en ambos temas */}
          {!editTarget && (
            <div className="flex gap-2.5 items-start rounded-lg p-3.5 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/25 border-l-4 border-l-blue-600 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <p className="m-0">
                <strong className="font-bold text-slate-900 dark:text-white">Aviso de privacidad:</strong>{' '}
                Los datos que ingreses (placa, marca, modelo, kilometraje y propietario) serán visibles para el
                personal autorizado del taller, conforme a la{' '}
                <a
                  href="/privacidad"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-700 dark:text-blue-400 font-semibold underline"
                >
                  política de privacidad
                </a>.
              </p>
            </div>
          )}

          {modalOpen && <LecturaPlaca key={editTarget?.placa ?? 'nuevo'} aplicar={placa => setValue('placa', placa, { shouldValidate: true, shouldDirty: true })} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Placa"
              required
              placeholder="Ej. ABC-1234"
              maxLength={10}
              error={errors.placa?.message}
              {...register('placa', {
                onChange: (e) => { e.target.value = filtrarPlaca(e.target.value); },
              })}
            />
            <Input label="Año" required type="number" placeholder={String(new Date().getFullYear())} error={errors.anio?.message} {...register('anio')} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Marca" required placeholder="Ej. Toyota" list="marcas-ec" error={errors.marca?.message} {...register('marca')} />
            <Input label="Modelo" required placeholder="Ej. Corolla" error={errors.modelo?.message} {...register('modelo')} />
          </div>
          <datalist id="marcas-ec">
            {MARCAS_EC.map((m) => <option key={m} value={m} />)}
          </datalist>
          <Input label="Apodo o referencia (opcional)" placeholder="Ej. Camioneta de reparto" {...register('nombre_vehiculo')} />

          {/* Foto del carro */}
          <div>
            <label className="text-[13px] font-semibold text-slate-800 dark:text-slate-200 block mb-1.5">
              Foto del vehículo <span className="text-slate-500 text-xs font-normal">(opcional)</span>
            </label>
            <div
              role="button"
              tabIndex={0}
              onClick={() => imgInput.current?.click()}
              onKeyDown={(e) => e.key === 'Enter' && imgInput.current?.click()}
              className="relative border-2 border-dashed border-slate-300 dark:border-white/15 rounded-xl overflow-hidden cursor-pointer bg-slate-50 dark:bg-white/[0.02] hover:border-slate-400 transition-colors"
            >
              {imagePreview || (editTarget && imagenCarro(editTarget)) ? (
                <div className="relative">
                  <ArchivoPrivadoImg
                    src={imagePreview ?? (editTarget ? imagenCarro(editTarget) ?? '' : '')}
                    alt="Vista previa del vehículo"
                    className="w-full h-40 object-cover block"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 hover:opacity-100 transition-opacity">
                    <p className="text-white text-xs font-bold uppercase tracking-wider">Cambiar foto</p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-7 gap-1.5">
                  <ImageIcon size={26} className="text-slate-400" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Toca para subir una foto</p>
                  <p className="text-[11px] text-slate-500">JPG, PNG o WebP · máx. 10 MB</p>
                </div>
              )}
              <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={e => {
                  handleSelectImageFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <input
                ref={imgInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => {
                  handleSelectImageFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2">
              <button
                type="button"
                onClick={() => cameraInput.current?.click()}
                className="flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border border-gm-red/35 bg-gm-red/10 text-gm-red hover:bg-gm-red/20 transition-all"
              >
                <Camera size={14} /> Tomar foto
              </button>
              <button
                type="button"
                onClick={() => imgInput.current?.click()}
                className="flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.04] text-slate-700 dark:text-white/80 hover:bg-slate-100 dark:hover:bg-white/10 transition-all"
              >
                <ImageIcon size={14} /> Galería
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Tipo de vehículo *</label>
              <select className="gm-input-d" {...register('tipo_vehiculo')}>
                <option value="">Seleccionar</option>
                {(editTarget && !TIPOS.includes(editTarget.tipo_vehiculo) ? [...TIPOS, editTarget.tipo_vehiculo] : TIPOS).map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {errors.tipo_vehiculo && <p className="text-xs text-gm-red mt-1">{errors.tipo_vehiculo.message}</p>}
            </div>
            <Input label="Kilometraje *" type="number" min={0} placeholder="0" error={errors.kilometraje?.message} {...register('kilometraje')} />
            <Input
              label="Color (opcional)"
              placeholder="Blanco / Negro"
              error={errors.color?.message}
              {...register('color', {
                onChange: (e) => { e.target.value = filtrarSoloLetras(e.target.value); },
              })}
            />
          </div>
          <Input label="VIN / Chasis (opcional)" placeholder="Número de chasis o VIN" error={errors.vin?.message} {...register('vin')} />

          {kmRetrocede && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" {...register('confirmar_retroceso_km')} />
                Confirmo la corrección de kilometraje menor al actual ({editTarget?.kilometraje.toLocaleString('es-EC')} km)
              </label>
              <Input
                label="Motivo de la corrección"
                placeholder="Ej. Error de digitación anterior"
                {...register('motivo_retroceso_km')}
              />
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block">
              Propietario (cliente asociado) *
            </label>
            {canManage ? (
              /* Admin / Recepción — busca y asocia el vehículo a cualquier cliente activo */
              <>
                <div>
                  <div className="search-d w-full">
                    <Search size={14} />
                    <input
                      type="text"
                      className="gm-input-d w-full text-xs"
                      placeholder="Filtrar cliente por nombre, cédula, teléfono o correo..."
                      value={ownerQuery}
                      onChange={e => setOwnerQuery(e.target.value)}
                    />
                    {ownerQuery && (
                      <button type="button" onClick={() => setOwnerQuery('')} aria-label="Limpiar filtro de cliente">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <SearchMinHint query={ownerQuery} />
                </div>
                <select className="gm-input-d w-full" {...register('id_usuario')}>
                  <option value="0">Seleccionar propietario</option>
                  {[...usuarios]
                    .filter(u => {
                      if (!esPropietarioElegible(u, isAdmin, me?.id_usuario)) return false;
                      if (u.activo === false && u.id_usuario !== editTarget?.id_usuario && u.id_usuario !== watchedOwnerId) return false;
                      if (!hasMinSearch(ownerQuery)) return true;
                      return (
                        u.id_usuario === editTarget?.id_usuario ||
                        u.id_usuario === watchedOwnerId ||
                        matchesSearch(ownerQuery, [u.nombre_completo, u.correo, u.nombre_usuario, u.cedula, u.telefono])
                      );
                    })
                    .sort((a, b) => {
                      const aAdmin = a.correo === 'OpenMotors2026@gmail.com';
                      const bAdmin = b.correo === 'OpenMotors2026@gmail.com';
                      if (aAdmin && !bAdmin) return 1;
                      if (!aAdmin && bAdmin) return -1;
                      return (a.nombre_completo ?? '').localeCompare(b.nombre_completo ?? '');
                    })
                    .map((u) => (
                      <option key={u.id_usuario} value={u.id_usuario}>
                        {u.nombre_completo}{u.cedula ? ` · C.I. ${u.cedula}` : ''} — {u.correo}
                      </option>
                    ))}
                </select>
                {errors.id_usuario && <p className="text-xs text-gm-red mt-1">{errors.id_usuario.message}</p>}
              </>
            ) : (
              /* Cliente — siempre es él mismo */
              <>
                <input type="hidden" value={me?.id_usuario ?? 0} {...register('id_usuario')} />
                <div className="gm-input-d flex items-center gap-2 dark:text-white/50 text-slate-900/50 cursor-not-allowed select-none"
                  style={{ opacity: 0.7 }}>
                  <User size={13} />
                  <span>{me?.nombre_completo} (tu cuenta)</span>
                </div>
              </>
            )}
          </div>
        </form>
      </Modal>

      {/* ─── Modal confirmar eliminar ─── */}
      <Modal
        open={!!deleteTarget}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        dismissible={!deleting}
        title="Eliminar vehículo"
        size="sm"
        footer={
          <>
            <Button variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancelar</Button>
            <Button variant="danger" loading={deleting} onClick={confirmDelete}>Eliminar</Button>
          </>
        }
      >
        <p className="text-sm dark:text-white/60 text-slate-900/60">
          ¿Eliminar el vehículo{' '}
          <span className="plate-tag">{deleteTarget?.placa}</span>
          {' '}·{' '}<strong className="dark:text-white/85 text-slate-900/85">{deleteTarget?.marca} {deleteTarget?.modelo}</strong>?
          <br />
          <span className="dark:text-white/35 text-slate-900/35 text-xs mt-2 block">Se perderán todos sus registros de servicio.</span>
        </p>
      </Modal>
    </div>
  );
}
