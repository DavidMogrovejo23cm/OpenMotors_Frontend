import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { herramientasApi, type Herramienta } from '../../lib/tallerApi';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg } from '../../lib/utils';
import { comprimirImagen, validarArchivoImagen } from '../../lib/fotos';
import { isNativeApp } from '../../lib/platform';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import Badge, { type BadgeVariant } from '../../components/ui/Badge';
import ArchivoPrivadoImg from '../../components/ui/ArchivoPrivadoImg';
import {
  AlertCircle,
  Camera,
  ImagePlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
  ZoomIn,
} from 'lucide-react';
import { hasMinSearch, matchesSearch } from '../../lib/search';
import SearchMinHint from '../../components/ui/SearchMinHint';
import { paginateItems } from '../../lib/pagination';
import Pagination from '../../components/ui/Pagination';

const CODIGO_REGEX = /^[A-Za-z0-9._-]+$/;

const estados: Record<string, string> = {
  OPERATIVA: 'Operativa',
  EN_MANTENIMIENTO: 'En mantenimiento',
  DANADA: 'Dañada',
  BAJA: 'De baja',
  DISPONIBLE: 'Disponible (legacy)',
  MANTENIMIENTO: 'En mantenimiento (legacy)',
  FUERA_SERVICIO: 'Fuera de servicio (legacy)',
};

const ESTADOS_SELECT = ['OPERATIVA', 'EN_MANTENIMIENTO', 'DANADA', 'BAJA'] as const;

const LEGACY_ESTADO_MAP: Record<string, string> = {
  DISPONIBLE: 'OPERATIVA',
  MANTENIMIENTO: 'EN_MANTENIMIENTO',
  FUERA_SERVICIO: 'FUERA_SERVICIO',
};

function getEstadoBadgeVariant(estado: string): BadgeVariant {
  switch (estado) {
    case 'OPERATIVA':
    case 'DISPONIBLE':
      return 'success';
    case 'EN_MANTENIMIENTO':
    case 'MANTENIMIENTO':
      return 'warning';
    case 'DANADA':
    case 'FUERA_SERVICIO':
      return 'danger';
    default:
      return 'default';
  }
}

function formatMarcaModelo(h: Herramienta): string {
  const parts = [h.marca?.trim(), h.modelo?.trim()].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}

function dataUrlAFile(dataUrl: string, nombreArchivo: string): File {
  const [meta, base64] = dataUrl.split(',');
  const mime = /data:([^;]+);/i.exec(meta ?? '')?.[1] || 'image/jpeg';
  const binario = atob(base64 ?? '');
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) {
    bytes[i] = binario.charCodeAt(i);
  }
  return new File([bytes], nombreArchivo, { type: mime });
}

interface FieldErrors {
  codigo?: string;
  nombre?: string;
  cantidad?: string;
}

export default function HerramientasPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const formId = useId();

  const [items, setItems] = useState<Herramienta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal de registro / edición
  const [edit, setEdit] = useState<Herramienta | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Campos controlados del formulario
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [categoria, setCategoria] = useState('GENERAL');
  const [cantidad, setCantidad] = useState('1');
  const [estadoForm, setEstadoForm] = useState<string>('OPERATIVA');
  const [observaciones, setObservaciones] = useState('');
  const [rutaImagen, setRutaImagen] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // Estado de subida de foto
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [fotoError, setFotoError] = useState('');
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const uploadTokenRef = useRef(0);

  // Visor ampliado de foto
  const [visorFoto, setVisorFoto] = useState<{ nombre: string; codigo: string; ruta: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems((await herramientasApi.list()).data);
    } catch (e) {
      setError(getErrorMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const abrirModal = (herramienta: Herramienta | null) => {
    uploadTokenRef.current += 1;
    setEdit(herramienta);
    setCodigo(herramienta?.codigo ?? '');
    setNombre(herramienta?.nombre ?? '');
    setMarca(herramienta?.marca ?? '');
    setModelo(herramienta?.modelo ?? '');
    setCategoria(herramienta?.categoria ?? 'GENERAL');
    setCantidad(String(herramienta?.cantidad ?? 1));
    setEstadoForm(
      herramienta?.estado
        ? (LEGACY_ESTADO_MAP[herramienta.estado] ?? herramienta.estado)
        : 'OPERATIVA',
    );
    setObservaciones(herramienta?.observaciones ?? '');
    setRutaImagen(herramienta?.ruta_imagen ?? '');
    setFieldErrors({});
    setFotoError('');
    setSubiendoFoto(false);
    setOpen(true);
  };

  const cerrarModal = () => {
    if (busy || subiendoFoto) return;
    uploadTokenRef.current += 1;
    setOpen(false);
  };

  const procesarYSubirFoto = async (file: File) => {
    setFotoError('');
    const errValidacion = validarArchivoImagen(file);
    if (errValidacion) {
      setFotoError(errValidacion);
      return;
    }

    const token = ++uploadTokenRef.current;
    setSubiendoFoto(true);
    try {
      const dataUrlComprimido = await comprimirImagen(file);
      const baseName = (file.name || 'herramienta').replace(/\.[^.]+$/, '') || 'herramienta';
      const archivoFinal = dataUrlAFile(dataUrlComprimido, `${baseName}.jpg`);
      const ruta = await herramientasApi.upload(archivoFinal);
      if (token !== uploadTokenRef.current) return;
      setRutaImagen(ruta);
    } catch (err) {
      if (token !== uploadTokenRef.current) return;
      setFotoError(getErrorMsg(err));
    } finally {
      if (token === uploadTokenRef.current) {
        setSubiendoFoto(false);
      }
    }
  };

  const handleFileInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await procesarYSubirFoto(file);
  };

  const handleTomarFoto = async () => {
    if (busy || subiendoFoto) return;
    setFotoError('');
    if (isNativeApp) {
      try {
        const { Camera: CapCamera, CameraResultType, CameraSource } = await import('@capacitor/camera');
        const perm = await CapCamera.checkPermissions();
        if (perm.camera !== 'granted') {
          const result = await CapCamera.requestPermissions({ permissions: ['camera', 'photos'] });
          if (result.camera !== 'granted') {
            setFotoError('Permiso de cámara denegado. Actívalo en Configuración para tomar fotos.');
            return;
          }
        }
        const foto = await CapCamera.getPhoto({
          quality: 70,
          width: 720,
          allowEditing: false,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Camera,
        });
        if (foto.dataUrl) {
          const file = dataUrlAFile(foto.dataUrl, `herramienta-${Date.now()}.jpg`);
          await procesarYSubirFoto(file);
        }
        return;
      } catch (err) {
        const msg = getErrorMsg(err).toLowerCase();
        if (msg.includes('cancel')) return;
        if (!msg.includes('not implemented') && !msg.includes('unavailable')) {
          setFotoError(getErrorMsg(err));
          return;
        }
      }
    }
    cameraInputRef.current?.click();
  };

  const validarFormulario = (): boolean => {
    const nextErrors: FieldErrors = {};
    const codLimpio = codigo.trim();
    const nomLimpio = nombre.trim();
    const cantNum = Number(cantidad);

    if (!codLimpio) {
      nextErrors.codigo = 'El código es obligatorio.';
    } else if (!CODIGO_REGEX.test(codLimpio)) {
      nextErrors.codigo = 'Usa solo letras, números, punto, guion o guion bajo (sin espacios).';
    }

    if (nomLimpio.length < 2) {
      nextErrors.nombre = 'El nombre es obligatorio (mínimo 2 caracteres).';
    }

    if (!cantidad.trim() || !Number.isInteger(cantNum) || cantNum < 1) {
      nextErrors.cantidad = 'Ingresa una cantidad entera mayor o igual a 1.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || subiendoFoto) return;
    if (!validarFormulario()) return;

    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        codigo: codigo.trim(),
        nombre: nombre.trim(),
        marca: marca.trim() || null,
        modelo: modelo.trim() || null,
        categoria: categoria.trim() || 'GENERAL',
        cantidad: Number(cantidad),
        estado: estadoForm,
        observaciones: observaciones.trim() || null,
        ruta_imagen: rutaImagen || null,
      };

      // Preservar campos legacy en BD al editar sin mostrarlos ni pedirlos en el modal
      if (edit) {
        if (edit.ubicacion !== undefined) payload.ubicacion = edit.ubicacion ?? null;
        if (edit.numero_serie !== undefined) payload.numero_serie = edit.numero_serie ?? null;
        if (edit.fecha_adquisicion !== undefined) payload.fecha_adquisicion = edit.fecha_adquisicion ?? null;
        await herramientasApi.update(edit.id_herramienta, payload);
      } else {
        await herramientasApi.create(payload);
      }

      setOpen(false);
      await load();
      toast.success('Herramienta guardada');
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const hasActiveFilters = Boolean(hasMinSearch(search) || estadoFiltro);
  const limpiarFiltros = () => {
    setSearch('');
    setEstadoFiltro('');
    setPage(1);
  };

  const filteredItems = items.filter(
    (h) =>
      (!estadoFiltro || h.estado === estadoFiltro) &&
      matchesSearch(search, [h.codigo, h.nombre, h.marca, h.modelo, h.categoria]),
  );
  const paginated = paginateItems(filteredItems, page, pageSize);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Herramientas</h1>
          <p className="text-sm opacity-60 mt-0.5">Registro y estado de las herramientas del taller.</p>
        </div>
        {isAdmin && (
          <Button
            onClick={() => abrirModal(null)}
            className="flex items-center gap-1.5"
          >
            <Plus size={16} />
            <span>Registrar herramienta</span>
          </Button>
        )}
      </div>

      {/* Barra de filtros */}
      <div className="flex flex-wrap items-start gap-4 bg-white/40 dark:bg-slate-900/40 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80">
        <div className="flex flex-col gap-1 w-full sm:w-80">
          <label htmlFor="herramientas-search" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Buscar
          </label>
          <div className="search-d w-full">
            <Search size={14} />
            <input
              id="herramientas-search"
              className="gm-input-d w-full"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Código, nombre, marca, modelo o categoría..."
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                aria-label="Limpiar búsqueda"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <SearchMinHint query={search} />
        </div>

        <label className="flex flex-col gap-1 w-full sm:w-auto text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Estado</span>
          <select
            className="gm-select-d w-full sm:w-48"
            value={estadoFiltro}
            onChange={(e) => {
              setEstadoFiltro(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {Object.entries(estados).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center justify-between gap-3">
          <p role="alert">{error}</p>
          <Button onClick={load}>Reintentar</Button>
        </div>
      )}

      {loading ? (
        <p role="status" className="text-center py-10 text-slate-400">
          Cargando herramientas…
        </p>
      ) : (
        <div className="space-y-4">
          {/* Vista móvil */}
          <div className="space-y-3 md:hidden">
            {!filteredItems.length ? (
              <div className="gm-card-d rounded-xl p-8 text-center text-slate-500 dark:text-slate-400 text-sm border border-slate-200/80 dark:border-slate-800 space-y-3">
                <p>
                  {hasActiveFilters
                    ? 'Sin coincidencias para los filtros actuales.'
                    : 'Todavía no hay herramientas registradas.'}
                </p>
                {hasActiveFilters && (
                  <Button type="button" variant="secondary" size="sm" onClick={limpiarFiltros}>
                    Limpiar filtros
                  </Button>
                )}
              </div>
            ) : (
              paginated.items.map((h) => (
                <article
                  key={h.id_herramienta}
                  className="gm-card-d rounded-xl p-4 space-y-3 border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="flex items-start gap-3">
                    {h.ruta_imagen ? (
                      <button
                        type="button"
                        onClick={() =>
                          setVisorFoto({ nombre: h.nombre, codigo: h.codigo, ruta: h.ruta_imagen! })
                        }
                        aria-label={`Ampliar foto de ${h.nombre}`}
                        className="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E2B]"
                      >
                        <ArchivoPrivadoImg
                          src={h.ruta_imagen}
                          alt={`Foto de ${h.nombre}`}
                          className="w-full h-full object-cover"
                          fallback={
                            <span className="w-full h-full flex items-center justify-center text-slate-400">
                              <Wrench size={18} aria-hidden="true" />
                            </span>
                          }
                        />
                      </button>
                    ) : (
                      <div className="w-14 h-14 rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-100 dark:bg-slate-800/70 flex items-center justify-center text-slate-400 shrink-0">
                        <Wrench size={18} aria-hidden="true" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {h.codigo}
                          </p>
                          <h3 className="font-bold text-sm text-slate-900 dark:text-white leading-snug break-words">
                            {h.nombre}
                          </h3>
                        </div>
                        <Badge variant={getEstadoBadgeVariant(h.estado)} dot className="shrink-0">
                          {estados[h.estado] ?? h.estado}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-slate-200/60 dark:border-white/[0.06] text-xs">
                    <div className="min-w-0">
                      <span className="block text-slate-500 dark:text-slate-400">Marca · Modelo</span>
                      <strong className="break-words">{formatMarcaModelo(h)}</strong>
                    </div>
                    <div className="min-w-0">
                      <span className="block text-slate-500 dark:text-slate-400">Categoría · Cant.</span>
                      <strong className="break-words">
                        {h.categoria || 'GENERAL'} · {h.cantidad ?? 1}
                      </strong>
                    </div>
                    {h.observaciones && (
                      <div className="col-span-2">
                        <span className="block text-slate-500 dark:text-slate-400">Observaciones</span>
                        <span className="line-clamp-2">{h.observaciones}</span>
                      </div>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="pt-1 flex justify-end">
                      <Button size="sm" className="w-full" onClick={() => abrirModal(h)}>
                        Editar
                      </Button>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>

          {/* Vista escritorio */}
          <div className="hidden md:block gm-card-d rounded-xl overflow-x-auto border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <table className="gm-table-d w-full">
              <thead>
                <tr>
                  <th className="w-16">Foto</th>
                  <th>Código</th>
                  <th>Nombre</th>
                  <th>Marca · Modelo</th>
                  <th>Categoría · Cant.</th>
                  <th>Estado</th>
                  {isAdmin && <th className="text-right">Acción</th>}
                </tr>
              </thead>
              <tbody>
                {paginated.items.map((h) => (
                  <tr key={h.id_herramienta}>
                    <td>
                      {h.ruta_imagen ? (
                        <button
                          type="button"
                          onClick={() =>
                            setVisorFoto({ nombre: h.nombre, codigo: h.codigo, ruta: h.ruta_imagen! })
                          }
                          aria-label={`Ampliar foto de ${h.nombre}`}
                          className="group relative w-11 h-11 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E2B]"
                        >
                          <ArchivoPrivadoImg
                            src={h.ruta_imagen}
                            alt={`Foto de ${h.nombre}`}
                            className="w-full h-full object-cover"
                            fallback={<Wrench size={16} className="text-slate-400" aria-hidden="true" />}
                          />
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white"
                          >
                            <ZoomIn size={14} />
                          </span>
                        </button>
                      ) : (
                        <div className="w-11 h-11 rounded-lg border border-slate-200/80 dark:border-white/10 bg-slate-100 dark:bg-slate-800/70 flex items-center justify-center text-slate-400">
                          <Wrench size={16} aria-hidden="true" />
                        </div>
                      )}
                    </td>
                    <td className="font-mono text-xs font-semibold whitespace-nowrap">{h.codigo}</td>
                    <td>
                      <span className="font-semibold block">{h.nombre}</span>
                      {h.observaciones && (
                        <small className="block text-xs text-slate-500 dark:text-slate-400 line-clamp-1 max-w-xs">
                          {h.observaciones}
                        </small>
                      )}
                    </td>
                    <td>{formatMarcaModelo(h)}</td>
                    <td>
                      <span>{h.categoria || 'GENERAL'}</span>
                      <small className="block text-xs text-slate-400">Cant.: {h.cantidad ?? 1}</small>
                    </td>
                    <td>
                      <Badge variant={getEstadoBadgeVariant(h.estado)} dot>
                        {estados[h.estado] ?? h.estado}
                      </Badge>
                    </td>
                    {isAdmin && (
                      <td className="text-right">
                        <Button size="sm" onClick={() => abrirModal(h)}>
                          Editar
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
                {!filteredItems.length && (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="text-center py-12 text-slate-400 text-sm">
                      <div className="space-y-2.5">
                        <p>
                          {hasActiveFilters
                            ? 'Sin coincidencias para los filtros actuales.'
                            : 'Todavía no hay herramientas registradas.'}
                        </p>
                        {hasActiveFilters && (
                          <Button type="button" variant="secondary" size="sm" onClick={limpiarFiltros}>
                            Limpiar filtros
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            total={filteredItems.length}
            page={paginated.page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 20, 50]}
            itemLabel="herramientas"
          />
        </div>
      )}

      {/* Modal de registro / edición */}
      <Modal
        open={open}
        onClose={cerrarModal}
        dismissible={!busy && !subiendoFoto}
        size="lg"
        title={edit ? 'Editar herramienta' : 'Registrar herramienta'}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || subiendoFoto}
              onClick={cerrarModal}
            >
              Cancelar
            </Button>
            <Button
              form={formId}
              type="submit"
              loading={busy}
              disabled={busy || subiendoFoto}
            >
              Guardar
            </Button>
          </>
        }
      >
        <form
          id={formId}
          noValidate
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          onSubmit={handleSubmit}
        >
          <div className="flex flex-col gap-1">
            <label htmlFor={`${formId}-codigo`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Código <span className="text-[#C81E2B]" aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-codigo`}
              name="codigo"
              type="text"
              required
              maxLength={60}
              disabled={busy}
              value={codigo}
              aria-invalid={fieldErrors.codigo ? true : undefined}
              aria-describedby={fieldErrors.codigo ? `${formId}-codigo-err` : undefined}
              onChange={(e) => {
                setCodigo(e.target.value);
                if (fieldErrors.codigo) setFieldErrors((prev) => ({ ...prev, codigo: undefined }));
              }}
              placeholder="Ej. HER-001"
              className="gm-input-d w-full min-h-[44px]"
            />
            {fieldErrors.codigo && (
              <p id={`${formId}-codigo-err`} role="alert" className="text-xs font-medium text-red-700 dark:text-red-400 flex items-start gap-1">
                <AlertCircle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{fieldErrors.codigo}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${formId}-nombre`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Nombre <span className="text-[#C81E2B]" aria-hidden="true">*</span>
            </label>
            <input
              id={`${formId}-nombre`}
              name="nombre"
              type="text"
              required
              maxLength={150}
              disabled={busy}
              value={nombre}
              aria-invalid={fieldErrors.nombre ? true : undefined}
              aria-describedby={fieldErrors.nombre ? `${formId}-nombre-err` : undefined}
              onChange={(e) => {
                setNombre(e.target.value);
                if (fieldErrors.nombre) setFieldErrors((prev) => ({ ...prev, nombre: undefined }));
              }}
              placeholder="Ej. Llave dinamométrica"
              className="gm-input-d w-full min-h-[44px]"
            />
            {fieldErrors.nombre && (
              <p id={`${formId}-nombre-err`} role="alert" className="text-xs font-medium text-red-700 dark:text-red-400 flex items-start gap-1">
                <AlertCircle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{fieldErrors.nombre}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${formId}-marca`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Marca
            </label>
            <input
              id={`${formId}-marca`}
              name="marca"
              type="text"
              maxLength={100}
              disabled={busy}
              value={marca}
              onChange={(e) => setMarca(e.target.value)}
              placeholder="Ej. Stanley"
              className="gm-input-d w-full min-h-[44px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${formId}-modelo`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Modelo
            </label>
            <input
              id={`${formId}-modelo`}
              name="modelo"
              type="text"
              maxLength={100}
              disabled={busy}
              value={modelo}
              onChange={(e) => setModelo(e.target.value)}
              placeholder="Ej. STMT74"
              className="gm-input-d w-full min-h-[44px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${formId}-categoria`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Categoría
            </label>
            <input
              id={`${formId}-categoria`}
              name="categoria"
              type="text"
              maxLength={80}
              disabled={busy}
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              placeholder="GENERAL"
              className="gm-input-d w-full min-h-[44px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor={`${formId}-cantidad`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Cantidad
            </label>
            <input
              id={`${formId}-cantidad`}
              name="cantidad"
              type="number"
              min={1}
              step={1}
              required
              disabled={busy}
              value={cantidad}
              aria-invalid={fieldErrors.cantidad ? true : undefined}
              aria-describedby={fieldErrors.cantidad ? `${formId}-cantidad-err` : undefined}
              onChange={(e) => {
                setCantidad(e.target.value);
                if (fieldErrors.cantidad) setFieldErrors((prev) => ({ ...prev, cantidad: undefined }));
              }}
              className="gm-input-d w-full min-h-[44px]"
            />
            {fieldErrors.cantidad && (
              <p id={`${formId}-cantidad-err`} role="alert" className="text-xs font-medium text-red-700 dark:text-red-400 flex items-start gap-1">
                <AlertCircle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{fieldErrors.cantidad}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor={`${formId}-estado`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Estado
            </label>
            <select
              id={`${formId}-estado`}
              name="estado"
              disabled={busy}
              value={estadoForm}
              onChange={(e) => setEstadoForm(e.target.value)}
              className="gm-select-d w-full min-h-[44px]"
            >
              {ESTADOS_SELECT.map((v) => (
                <option key={v} value={v}>
                  {estados[v]}
                </option>
              ))}
              {!ESTADOS_SELECT.includes(estadoForm as (typeof ESTADOS_SELECT)[number]) && estadoForm && (
                <option value={estadoForm}>
                  {estados[estadoForm] ?? estadoForm}
                </option>
              )}
            </select>
          </div>

          {/* Foto de la herramienta */}
          <div className="sm:col-span-2 rounded-xl border border-slate-200/80 dark:border-white/10 p-3 space-y-3 bg-slate-50/60 dark:bg-white/[0.02]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Foto (opcional)
              </span>
              {rutaImagen && !subiendoFoto && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm('¿Quitar la foto?')) return;
                    uploadTokenRef.current += 1;
                    setRutaImagen('');
                    setFotoError('');
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors disabled:opacity-50"
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Quitar foto</span>
                </button>
              )}
            </div>

            {rutaImagen && (
              <div className="flex items-center gap-3">
                <ArchivoPrivadoImg
                  src={rutaImagen}
                  alt={nombre.trim() ? `Foto de ${nombre.trim()}` : 'Vista previa de herramienta'}
                  className="h-28 w-36 rounded-lg object-cover border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900"
                  fallback={
                    <div className="h-28 w-36 rounded-lg border border-dashed border-slate-300 dark:border-white/15 flex items-center justify-center text-xs text-slate-400">
                      Vista previa no disponible
                    </div>
                  }
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || subiendoFoto}
                onClick={handleTomarFoto}
                className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold border border-[#C81E2B]/35 bg-[#C81E2B]/10 text-[#C81E2B] dark:text-red-300 hover:bg-[#C81E2B]/15 active:scale-[0.98] transition-all disabled:opacity-50"
              >
                {subiendoFoto ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Camera size={15} aria-hidden="true" />
                )}
                <span>Tomar foto</span>
              </button>
              <button
                type="button"
                disabled={busy || subiendoFoto}
                onClick={() => galleryInputRef.current?.click()}
                className="flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.05] text-slate-700 dark:text-white/85 hover:bg-slate-100 dark:hover:bg-white/10 active:scale-[0.98] transition-all disabled:opacity-50"
              >
                <ImagePlus size={15} aria-hidden="true" />
                <span>Galería</span>
              </button>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              disabled={busy || subiendoFoto}
              className="hidden"
              onChange={handleFileInputChange}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              disabled={busy || subiendoFoto}
              className="hidden"
              onChange={handleFileInputChange}
            />

            {subiendoFoto && (
              <p role="status" className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                <span>Subiendo foto...</span>
              </p>
            )}
            {fotoError && (
              <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400 flex items-start gap-1">
                <AlertCircle size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{fotoError}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor={`${formId}-obs`} className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Observaciones (opcional)
            </label>
            <textarea
              id={`${formId}-obs`}
              name="observaciones"
              rows={2}
              maxLength={1500}
              disabled={busy}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Notas breves sobre estado o accesorios..."
              className="gm-input-d w-full py-2 min-h-[68px]"
            />
          </div>
        </form>
      </Modal>

      {/* Visor ampliado de foto */}
      <Modal
        open={Boolean(visorFoto)}
        onClose={() => setVisorFoto(null)}
        title={visorFoto ? `${visorFoto.nombre} (${visorFoto.codigo})` : 'Foto de herramienta'}
        size="xl"
        footer={
          <Button variant="secondary" onClick={() => setVisorFoto(null)}>
            Cerrar
          </Button>
        }
      >
        <div className="flex items-center justify-center rounded-xl bg-slate-100/70 dark:bg-black/30 border border-slate-200 dark:border-white/10 p-3 min-h-[220px]">
          <ArchivoPrivadoImg
            src={visorFoto?.ruta}
            alt={visorFoto ? `Foto ampliada de ${visorFoto.nombre}` : 'Foto de herramienta'}
            className="max-h-[70vh] w-auto max-w-full rounded-lg object-contain"
            fallback={
              <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No se pudo cargar la imagen de la herramienta.
              </div>
            }
          />
        </div>
      </Modal>
    </div>
  );
}
