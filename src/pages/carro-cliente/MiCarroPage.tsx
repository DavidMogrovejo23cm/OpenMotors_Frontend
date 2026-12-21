/* ─────────────────────────────────────────────
   OpenMotors — Mis vehículos (vista cliente)
   Permite al cliente registrar sus vehículos, actualizar odómetro/foto
   y gestionar sus datos personales con modales inmóviles y bien cuadrados.
   ───────────────────────────────────────────── */

import { useEffect, useRef, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Car, Camera, ChevronDown, Plus, User, Phone, CreditCard, MapPin,
  CheckCircle, Pencil, X, Save, Gauge, Activity, Image as ImageIcon, Loader2,
} from 'lucide-react';
import { VEHICLE_TYPES } from '../../lib/constants';
import { alertasApi, carrosApi, usuariosApi, type AlertaAceiteVehiculoAPI } from '../../lib/api';
import { usePolling } from '../../hooks/usePolling';
import { useArchivoPrivadoUrl } from '../../hooks/useArchivoPrivadoUrl';
import { comprimirImagen, imagenCarro } from '../../lib/fotos';
import { esNativo, tomarFotoNativa } from '../../lib/camara';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg } from '../../lib/utils';
import {
  filtrarCelularEc,
  filtrarPlaca,
  prepararDocumentoIdentidad,
  prepararNombrePersona,
  validarCedulaRuc,
  validarCelular,
  validarNombreYApellido,
  validarPlacaVehiculo,
} from '../../lib/validaciones';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import { PageHeader, StateBlock } from '../../components/ui/WorkshopUI';
import type { Carro } from '../../types';
import { EstadoCarroLive } from '../../components/mantenimiento/EstadoMantenimiento';

const TIPOS = VEHICLE_TYPES;
const CURRENT_YEAR = new Date().getFullYear();
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

function validarArchivoFoto(file: File): string | null {
  if (!file.type.startsWith('image/')) {
    return 'Selecciona una imagen válida (JPG, PNG o WebP).';
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return 'La imagen no debe superar los 10 MB.';
  }
  return null;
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

async function subirFotoVehiculo(source: File | string): Promise<string> {
  const dataUrl = typeof source === 'string' ? source : await comprimirImagen(source);
  const archivoComprimido = dataUrlToFile(dataUrl, 'vehiculo.jpg');
  const form = new FormData();
  form.append('archivo', archivoComprimido);
  const res = await carrosApi.upload(form);
  const payload = res?.data as { url?: string; detail?: string; error?: string; message?: string } | undefined;
  if (!payload?.url || typeof payload.url !== 'string') {
    throw new Error(
      payload?.detail || payload?.error || payload?.message || 'No se pudo subir la foto del vehículo.',
    );
  }
  return payload.url;
}

function VehiculoFoto({
  ruta,
  alt,
  className,
}: {
  ruta?: string | null;
  alt: string;
  className: string;
}) {
  const clean = ruta && ruta !== 'Desconocido' && ruta.trim() !== '' ? ruta.trim() : null;
  const { urlFirmada, loading } = useArchivoPrivadoUrl(clean);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [clean]);

  if (!clean) {
    return (
      <div
        className={`${className} bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 dark:text-slate-300`}
      >
        <Car size={24} aria-hidden="true" />
      </div>
    );
  }

  if (loading) {
    return <div className={`${className} skeleton-d`} aria-hidden="true" />;
  }

  if (!urlFirmada || imgError) {
    return (
      <div
        className={`${className} bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 dark:text-slate-300`}
      >
        <Car size={24} aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={urlFirmada}
      alt={alt}
      className={`${className} object-cover border border-slate-200 dark:border-white/10 block`}
      onError={() => setImgError(true)}
    />
  );
}

/* ─── Schema formulario vehículo ─── */
const carroSchema = z.object({
  placa: z
    .string()
    .trim()
    .transform(v => filtrarPlaca(v))
    .superRefine((val, ctx) => {
      const err = validarPlacaVehiculo(val);
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
  anio: z.coerce
    .number()
    .int('Ingresa un año entero')
    .min(1980, 'Año desde 1980')
    .max(CURRENT_YEAR + 1, `Año máximo ${CURRENT_YEAR + 1}`),
  marca: z.string().trim().min(2, 'Ingresa la marca').max(100),
  modelo: z.string().trim().min(1, 'Ingresa el modelo').max(100),
  nombre_vehiculo: z.string().trim().max(150).optional().or(z.literal('')),
  tipo_vehiculo: z.string().trim().min(1, 'Selecciona el tipo de vehículo'),
  kilometraje: z.coerce.number().int('Ingresa un número entero').min(0, 'No puede ser negativo').max(5_000_000, 'Kilometraje fuera de rango'),
  color: z.string().trim().max(60).optional().or(z.literal('')),
});
type CarroForm = z.infer<typeof carroSchema>;

/* ─── Schema perfil personal ─── */
const perfilSchema = z.object({
  nombre_completo: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      const err = validarNombreYApellido(val);
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
  cedula: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      const err = validarCedulaRuc(val, true);
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
  telefono: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      const err = validarCelular(val, true);
      if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }),
  direccion: z.string().trim().max(300).optional().or(z.literal('')),
});
type PerfilForm = z.infer<typeof perfilSchema>;

export default function MiCarroPage() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [carros, setCarros] = useState<Carro[]>([]);
  const [loadingCarros, setLoadingCarros] = useState(true);
  const [addingCarro, setAddingCarro] = useState(false);
  const [savingCarro, setSavingCarro] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [savingPhotoId, setSavingPhotoId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photoInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const [editingPerfil, setEditingPerfil] = useState(false);
  const [savingPerfil, setSavingPerfil] = useState(false);
  const [perfilLocal, setPerfilLocal] = useState<{ cedula: string; telefono: string; direccion: string } | null>(null);

  const [kmCarro, setKmCarro] = useState<Record<number, string>>({});
  const [savingKm, setSavingKm] = useState<number | null>(null);
  const [aceiteMap, setAceiteMap] = useState<Record<number, AlertaAceiteVehiculoAPI>>({});

  const desc = user?.descripcion ?? '';
  const parsedCedula = user?.cedula || desc.match(/CEDULA:\s*([^\s|]+)/)?.[1]?.replace('N/A', '') || '';
  const parsedTelefono = user?.telefono || desc.match(/TELEFONO:\s*([^\s|]+)/)?.[1]?.replace('N/A', '') || '';
  const parsedDireccion = user?.direccion || '';
  const nombreCompleto = user?.nombre_completo || '';

  const cedula = (perfilLocal?.cedula ?? parsedCedula) || null;
  const telefono = (perfilLocal?.telefono ?? parsedTelefono) || null;
  const direccion = (perfilLocal?.direccion ?? parsedDireccion) || null;
  const perfilOk = !!cedula && !!telefono && !!nombreCompleto;
  const [perfilAbierto, setPerfilAbierto] = useState(!perfilOk);

  useEffect(() => {
    if (!perfilOk) setPerfilAbierto(true);
  }, [perfilOk]);

  const {
    register: regCarro,
    handleSubmit: handleCarro,
    reset: resetCarro,
    setValue: setCarroValue,
    formState: { errors: errCarro },
  } = useForm<CarroForm>({
    resolver: zodResolver(carroSchema) as Resolver<CarroForm>,
    defaultValues: {
      placa: '',
      marca: '',
      modelo: '',
      anio: CURRENT_YEAR,
      kilometraje: 0,
      tipo_vehiculo: 'Sedán',
      nombre_vehiculo: '',
      color: '',
    },
  });

  const {
    register: regPerfil,
    handleSubmit: handlePerfil,
    reset: resetPerfil,
    setValue: setPerfilValue,
    formState: { errors: errPerfil },
  } = useForm<PerfilForm>({
    resolver: zodResolver(perfilSchema),
    defaultValues: {
      nombre_completo: nombreCompleto,
      cedula: cedula || '',
      telefono: telefono || '',
      direccion: direccion || '',
    },
  });

  const openAddModal = useCallback(() => {
    resetCarro({
      placa: '',
      marca: '',
      modelo: '',
      anio: CURRENT_YEAR,
      kilometraje: 0,
      tipo_vehiculo: 'Sedán',
      nombre_vehiculo: '',
      color: '',
    });
    setPhotoFile(null);
    setPhotoDataUrl(null);
    setPhotoPreview(null);
    setAddingCarro(true);
  }, [resetCarro]);

  const openPerfilModal = useCallback(() => {
    resetPerfil({
      nombre_completo: nombreCompleto,
      cedula: cedula || '',
      telefono: telefono || '',
      direccion: direccion || '',
    });
    setEditingPerfil(true);
  }, [resetPerfil, nombreCompleto, cedula, telefono, direccion]);

  useEffect(() => {
    if (searchParams.get('nuevo') === '1') {
      openAddModal();
      const next = new URLSearchParams(searchParams);
      next.delete('nuevo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, openAddModal]);

  const cargarCarros = useCallback(async (silent = false) => {
    if (!user?.id_usuario) return;
    if (!silent) setLoadingCarros(true);
    try {
      const { data } = await carrosApi.byUser(user.id_usuario);
      const lista = Array.isArray(data) ? (data as Carro[]) : [];
      setCarros(lista);
      setKmCarro(prev => {
        const next = { ...prev };
        lista.forEach(m => {
          if (next[m.id_vehiculo] === undefined) next[m.id_vehiculo] = String(m.kilometraje);
        });
        return next;
      });
      const { data: alertasData } = await alertasApi
        .aceite()
        .catch(() => ({ data: [] as AlertaAceiteVehiculoAPI[] }));
      const map: Record<number, AlertaAceiteVehiculoAPI> = {};
      (Array.isArray(alertasData) ? alertasData : []).forEach((a) => {
        map[a.id_vehiculo] = a;
      });
      setAceiteMap(map);
    } catch {
      if (!silent) setCarros([]);
    } finally {
      if (!silent) setLoadingCarros(false);
    }
  }, [user?.id_usuario]);

  useEffect(() => {
    cargarCarros(false);
  }, [cargarCarros]);
  usePolling(() => cargarCarros(true), { intervalMs: 30_000 });

  const actualizarKm = async (carro: Carro) => {
    const km = parseInt(kmCarro[carro.id_vehiculo] ?? '', 10);
    if (Number.isNaN(km) || km < 0) {
      toast.error('Ingresa un kilometraje válido', 'Error');
      return;
    }
    setSavingKm(carro.id_vehiculo);
    try {
      await carrosApi.update(carro.id_vehiculo, { kilometraje: km });
      setCarros(prev => prev.map(m => (m.id_vehiculo === carro.id_vehiculo ? { ...m, kilometraje: km } : m)));
      toast.success('Kilometraje actualizado · Control de aceite recalculado', 'Mis vehículos');
      void cargarCarros(true);
    } catch (err) {
      toast.error(getErrorMsg(err), 'Error');
    } finally {
      setSavingKm(null);
    }
  };

  const onSelectPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const errMsg = validarArchivoFoto(file);
    if (errMsg) {
      toast.error(errMsg, 'Foto');
      return;
    }
    if (photoPreview && photoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoFile(file);
    setPhotoDataUrl(null);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const onPickPhotoNative = async () => {
    try {
      const dataUrl = await tomarFotoNativa('preguntar');
      setPhotoDataUrl(dataUrl);
      setPhotoFile(null);
      setPhotoPreview(dataUrl);
    } catch (err) {
      const msg = getErrorMsg(err);
      if (!/cancel/i.test(msg)) toast.error('No se pudo abrir la cámara. Revisa los permisos.', 'Foto');
    }
  };

  const cambiarFotoCarro = async (carro: Carro, file: File) => {
    const errMsg = validarArchivoFoto(file);
    if (errMsg) {
      toast.error(errMsg, 'Foto');
      return;
    }
    setSavingPhotoId(carro.id_vehiculo);
    try {
      const urlPrivada = await subirFotoVehiculo(file);
      await carrosApi.update(carro.id_vehiculo, { ruta_imagen_vehiculo: urlPrivada });
      setCarros(prev => prev.map(m => (m.id_vehiculo === carro.id_vehiculo ? { ...m, ruta_imagen_vehiculo: urlPrivada } : m)));
      toast.success('Foto actualizada', 'Mis vehículos');
    } catch (err) {
      toast.error(getErrorMsg(err) || 'No se pudo guardar la foto.', 'Foto');
    } finally {
      setSavingPhotoId(null);
    }
  };

  const handleCambiarFotoClick = async (carro: Carro) => {
    if (savingPhotoId === carro.id_vehiculo) return;
    if (esNativo()) {
      setSavingPhotoId(carro.id_vehiculo);
      try {
        const dataUrl = await tomarFotoNativa('preguntar');
        const urlPrivada = await subirFotoVehiculo(dataUrl);
        await carrosApi.update(carro.id_vehiculo, { ruta_imagen_vehiculo: urlPrivada });
        setCarros(prev => prev.map(m => (m.id_vehiculo === carro.id_vehiculo ? { ...m, ruta_imagen_vehiculo: urlPrivada } : m)));
        toast.success('Foto actualizada', 'Mis vehículos');
      } catch (err) {
        const msg = getErrorMsg(err);
        if (!/cancel/i.test(msg)) toast.error(msg || 'No se pudo guardar la foto.', 'Foto');
      } finally {
        setSavingPhotoId(null);
      }
      return;
    }
    photoInputRefs.current[carro.id_vehiculo]?.click();
  };

  const handleCancelCarro = () => {
    if (savingCarro) return;
    setAddingCarro(false);
    resetCarro();
    if (photoPreview && photoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoFile(null);
    setPhotoDataUrl(null);
    setPhotoPreview(null);
  };

  const onSaveCarro = async (data: CarroForm) => {
    if (!user?.id_usuario) return;
    setSavingCarro(true);
    try {
      let fotoUrl: string | null = null;
      if (photoDataUrl || photoFile) {
        try {
          fotoUrl = await subirFotoVehiculo(photoDataUrl ?? photoFile!);
        } catch (photoErr) {
          toast.error(getErrorMsg(photoErr) || 'No se pudo subir la foto del vehículo.', 'Foto');
          return;
        }
      }
      const { data: nuevoCarro } = await carrosApi.create({
        placa: data.placa,
        marca: data.marca,
        modelo: data.modelo,
        anio: data.anio,
        tipo_vehiculo: data.tipo_vehiculo,
        kilometraje: data.kilometraje,
        nombre_vehiculo: data.nombre_vehiculo || undefined,
        color: data.color || undefined,
        id_usuario: user.id_usuario,
        ...(fotoUrl ? { ruta_imagen_vehiculo: fotoUrl } : {}),
      });
      const creada = nuevoCarro as Carro;
      if (fotoUrl && creada?.id_vehiculo && !creada.ruta_imagen_vehiculo) {
        try {
          await carrosApi.update(creada.id_vehiculo, { ruta_imagen_vehiculo: fotoUrl });
          creada.ruta_imagen_vehiculo = fotoUrl;
        } catch (updateErr) {
          toast.error(
            `El vehículo se registró, pero la foto no se pudo guardar: ${getErrorMsg(updateErr)}`,
            'Foto',
          );
        }
      }
      setCarros(prev => [...prev, creada]);
      setKmCarro(prev => ({ ...prev, [creada.id_vehiculo]: String(creada.kilometraje ?? data.kilometraje) }));
      if (photoPreview && photoPreview.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreview);
      }
      resetCarro();
      setAddingCarro(false);
      setPhotoFile(null);
      setPhotoDataUrl(null);
      setPhotoPreview(null);
      toast.success('Vehículo registrado correctamente', 'Mis vehículos');
      void cargarCarros(true);
    } catch (err) {
      toast.error(getErrorMsg(err), 'Error al guardar');
    } finally {
      setSavingCarro(false);
    }
  };

  const onSavePerfil = async (data: PerfilForm) => {
    if (!user?.id_usuario) return;
    setSavingPerfil(true);
    try {
      const payload: Record<string, string> = {
        nombre_completo: data.nombre_completo.trim(),
        cedula: data.cedula.trim(),
        telefono: data.telefono.trim(),
        descripcion: `CEDULA: ${data.cedula.trim()} | TELEFONO: ${data.telefono.trim()}`,
      };
      if (data.direccion && data.direccion.trim()) {
        payload.direccion = data.direccion.trim();
      }
      await usuariosApi.update(user.id_usuario, payload);
      const descStr = `CEDULA: ${data.cedula.trim()} | TELEFONO: ${data.telefono.trim()}`;
      toast.success('Datos personales guardados', 'Perfil');
      setEditingPerfil(false);
      setPerfilLocal({
        cedula: data.cedula.trim(),
        telefono: data.telefono.trim(),
        direccion: data.direccion?.trim() ?? '',
      });
      updateUser({
        nombre_completo: data.nombre_completo.trim(),
        cedula: data.cedula.trim(),
        telefono: data.telefono.trim(),
        direccion: data.direccion?.trim() || user.direccion,
        descripcion: descStr,
      });
      const storedUser = JSON.parse(localStorage.getItem('gm_user') ?? '{}');
      storedUser.descripcion = descStr;
      storedUser.nombre_completo = data.nombre_completo.trim();
      storedUser.cedula = data.cedula.trim();
      storedUser.telefono = data.telefono.trim();
      if (data.direccion && data.direccion.trim()) storedUser.direccion = data.direccion.trim();
      localStorage.setItem('gm_user', JSON.stringify(storedUser));
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        toast.error('Sesión inválida o usuario eliminado. Inicia sesión nuevamente.', 'Error de sesión');
        localStorage.removeItem('gm_token');
        localStorage.removeItem('gm_user');
        window.dispatchEvent(new Event('gm:unauthorized'));
      } else {
        toast.error(getErrorMsg(err), 'Error al actualizar');
      }
    } finally {
      setSavingPerfil(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-8">
      <PageHeader
        section="Mi cuenta"
        title="Mis vehículos"
        description="Registra tus vehículos, mantén el kilometraje al día y revisa tu control de aceite."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={openAddModal}>
            Registrar vehículo
          </Button>
        }
      />

      {/* Datos personales (colapsable cuando el perfil ya está completo) */}
      <section className="om-surface overflow-hidden" aria-label="Datos personales">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <button
            type="button"
            aria-expanded={perfilAbierto}
            onClick={() => setPerfilAbierto(v => !v)}
            className="flex-1 min-w-0 flex items-center gap-2 min-h-[44px] text-left"
          >
            <User size={16} className={perfilOk ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'text-amber-600 dark:text-amber-400 shrink-0'} />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Datos personales</h2>
            <Badge variant={perfilOk ? 'success' : 'warning'}>
              {perfilOk ? 'Completo' : 'Incompleto'}
            </Badge>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={`ml-auto text-slate-400 transition-transform duration-200 shrink-0 ${perfilAbierto ? 'rotate-180' : ''}`}
            />
          </button>
          <Button variant="secondary" size="sm" icon={<Pencil size={13} />} onClick={openPerfilModal} className="min-h-[44px] sm:min-h-[34px]">
            Editar
          </Button>
        </div>

        {perfilAbierto && (
          <div className="px-4 pb-4 sm:px-5 sm:pb-5 pt-3 border-t border-slate-200 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <User size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Nombre:</span>
              <span className={`font-semibold truncate ${nombreCompleto ? 'text-slate-900 dark:text-white' : 'text-amber-700 dark:text-amber-300'}`}>
                {nombreCompleto || 'No registrado'}
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <CreditCard size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Cédula:</span>
              <span className={`font-semibold truncate font-mono ${cedula ? 'text-slate-900 dark:text-white' : 'text-amber-700 dark:text-amber-300'}`}>
                {cedula ?? 'No registrada'}
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <Phone size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Teléfono:</span>
              <span className={`font-semibold truncate tabular-nums ${telefono ? 'text-slate-900 dark:text-white' : 'text-amber-700 dark:text-amber-300'}`}>
                {telefono ?? 'No registrado'}
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <MapPin size={13} className="text-slate-400 shrink-0" aria-hidden="true" />
              <span className="text-slate-500 dark:text-slate-400 shrink-0">Dirección:</span>
              <span className={`font-semibold truncate ${direccion ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>
                {direccion ?? 'Opcional'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Listado de vehículos */}
      {loadingCarros ? (
        <StateBlock kind="loading" title="Cargando tus vehículos…" />
      ) : carros.length === 0 ? (
        <StateBlock
          kind="empty"
          icon={Car}
          title="Aún no tienes vehículos registrados"
          description="Registra tu vehículo para consultar tu historial de taller y recibir recordatorios de mantenimiento."
          actionLabel="Registrar vehículo"
          onAction={openAddModal}
        />
      ) : (
        <div className="space-y-4">
          {carros.map(carro => {
            const aceiteSt = aceiteMap[carro.id_vehiculo];
            const hasVenc = aceiteSt?.registrado && aceiteSt.estado === 'VENCIDO';
            const hasPrx = aceiteSt?.registrado && aceiteSt.estado === 'PROXIMO';
            const hasReg = Boolean(aceiteSt?.registrado);
            const foto = imagenCarro(carro);

            return (
              <article key={carro.id_vehiculo} className="om-surface p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      disabled={savingPhotoId === carro.id_vehiculo}
                      onClick={() => void handleCambiarFotoClick(carro)}
                      aria-label={`Cambiar foto de ${carro.marca} ${carro.modelo}`}
                      title="Cambiar foto de tu vehículo"
                      className="relative shrink-0 cursor-pointer block w-16 h-16 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C81E2B]/50 disabled:opacity-70"
                    >
                      <VehiculoFoto
                        ruta={foto}
                        alt={`${carro.marca} ${carro.modelo}`}
                        className="w-16 h-16 rounded-xl"
                      />
                      <span className="absolute -right-1 -bottom-1 w-6 h-6 rounded-full bg-[#C81E2B] text-white flex items-center justify-center border-2 border-white dark:border-[#161B24] shadow-sm">
                        {savingPhotoId === carro.id_vehiculo ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <Camera size={11} />
                        )}
                      </span>
                    </button>

                    <input
                      ref={el => {
                        photoInputRefs.current[carro.id_vehiculo] = el;
                      }}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={savingPhotoId === carro.id_vehiculo}
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) void cambiarFotoCarro(carro, f);
                        e.target.value = '';
                      }}
                    />

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="plate-tag">{carro.placa}</span>
                        <Badge variant="default">{carro.tipo_vehiculo || 'Vehículo'}</Badge>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                        {carro.marca} {carro.modelo}
                        {carro.nombre_vehiculo && carro.nombre_vehiculo !== `${carro.marca} ${carro.modelo}` && (
                          <span className="font-normal text-sm text-slate-500 dark:text-slate-400">
                            {' '}— {carro.nombre_vehiculo}
                          </span>
                        )}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Año <strong className="text-slate-800 dark:text-slate-200">{carro.anio}</strong>
                        {carro.color ? ` · ${carro.color}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={savingPhotoId === carro.id_vehiculo}
                      onClick={() => void handleCambiarFotoClick(carro)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D] disabled:opacity-60 transition-colors"
                    >
                      {savingPhotoId === carro.id_vehiculo ? (
                        <>
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                          <span>Subiendo foto...</span>
                        </>
                      ) : (
                        <>
                          <Camera size={14} aria-hidden="true" />
                          <span>Cambiar foto</span>
                        </>
                      )}
                    </button>
                    {hasVenc && <Badge variant="danger">Aceite vencido</Badge>}
                    {!hasVenc && hasPrx && <Badge variant="warning">Cambio próximo</Badge>}
                    {!hasVenc && !hasPrx && hasReg && (
                      <Badge variant="success" icon={<CheckCircle size={11} />}>
                        Aceite al día
                      </Badge>
                    )}
                    {!hasReg && <Badge variant="default">Sin registro de aceite</Badge>}
                  </div>
                </div>

                {/* Odómetro */}
                <div className="rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Gauge size={15} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                    <label htmlFor={`km-${carro.id_vehiculo}`} className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                      Odómetro:
                    </label>
                    <input
                      id={`km-${carro.id_vehiculo}`}
                      type="number"
                      min={0}
                      value={kmCarro[carro.id_vehiculo] ?? ''}
                      onChange={e => setKmCarro(prev => ({ ...prev, [carro.id_vehiculo]: e.target.value }))}
                      className="gm-input-d flex-1 min-w-0 !min-h-[44px] sm:!h-9 sm:!min-h-[36px]"
                    />
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">km</span>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    loading={savingKm === carro.id_vehiculo}
                    icon={<Save size={14} />}
                    onClick={() => void actualizarKm(carro)}
                    className="w-full sm:w-auto shrink-0"
                  >
                    Actualizar odómetro
                  </Button>
                </div>

                {/* Cambio de aceite */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <Activity size={13} aria-hidden="true" />
                    <span>Cambio de aceite de motor</span>
                  </div>
                  <EstadoCarroLive carro={carro} onUpdated={() => void cargarCarros(true)} />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ══════ MODAL REGISTRAR VEHÍCULO ══════ */}
      <Modal
        open={addingCarro}
        onClose={handleCancelCarro}
        title="Registrar vehículo"
        description="Completa los datos de tu vehículo para vincularlo a tu cuenta."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={handleCancelCarro} disabled={savingCarro}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="form-registrar-vehiculo"
              loading={savingCarro}
              icon={<Save size={15} />}
            >
              Guardar vehículo
            </Button>
          </>
        }
      >
        <form id="form-registrar-vehiculo" onSubmit={handleCarro(onSaveCarro)} className="space-y-4">
          {!perfilOk && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              <p className="leading-relaxed">
                Tus datos personales (cédula o teléfono) están incompletos. Puedes registrar tu vehículo ahora y completarlos después.
              </p>
              <button
                type="button"
                onClick={() => {
                  setAddingCarro(false);
                  openPerfilModal();
                }}
                className="min-h-[44px] inline-flex items-center px-1.5 font-bold underline shrink-0"
              >
                Completar
              </button>
            </div>
          )}

          {/* Foto opcional */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Foto del vehículo <span className="font-normal text-slate-500 dark:text-slate-400">(opcional)</span>
            </span>

            {photoPreview ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/[0.03]">
                <img
                  src={photoPreview}
                  alt="Vista previa del vehículo"
                  className="w-full h-44 object-cover block"
                />
                <button
                  type="button"
                  onClick={() => {
                    setPhotoFile(null);
                    setPhotoDataUrl(null);
                    setPhotoPreview(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                    if (cameraInputRef.current) cameraInputRef.current.value = '';
                  }}
                  className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900/80 text-white hover:bg-slate-900"
                >
                  <X size={13} /> Quitar foto
                </button>
              </div>
            ) : esNativo() ? (
              <button
                type="button"
                onClick={() => void onPickPhotoNative()}
                className="w-full py-5 px-4 rounded-xl border border-dashed border-slate-300 dark:border-white/20 bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.06] flex flex-col items-center justify-center gap-1.5 text-slate-600 dark:text-slate-300 transition-colors"
              >
                <Camera size={20} />
                <span className="text-xs font-semibold">Toca para tomar o elegir una foto</span>
              </button>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D] transition-colors"
                >
                  <Camera size={15} /> Tomar foto
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1C2330] text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#242D3D] transition-colors"
                >
                  <ImageIcon size={15} /> Elegir de galería
                </button>
              </div>
            )}

            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onSelectPhoto} />
            <input ref={fileInputRef} id="carro-photo-input" type="file" accept="image/*" className="hidden" onChange={onSelectPhoto} />
          </div>

          {/* Placa + Tipo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Placa *"
              type="text"
              placeholder="Ej. ABC-1234"
              className="font-mono uppercase"
              error={errCarro.placa?.message}
              {...regCarro('placa', {
                onChange: e => setCarroValue('placa', filtrarPlaca(e.target.value), { shouldValidate: false }),
              })}
            />
            <div className="w-full min-w-0">
              <label htmlFor="cli-tipo-vehiculo" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Tipo de vehículo *
              </label>
              <select
                id="cli-tipo-vehiculo"
                className="gm-select-d w-full"
                aria-invalid={errCarro.tipo_vehiculo ? 'true' : undefined}
                {...regCarro('tipo_vehiculo')}
              >
                <option value="">Selecciona…</option>
                {TIPOS.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              {errCarro.tipo_vehiculo && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{errCarro.tipo_vehiculo.message}</p>
              )}
            </div>
          </div>

          {/* Marca + Modelo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Marca *"
              type="text"
              placeholder="Ej. Toyota, Chevrolet"
              error={errCarro.marca?.message}
              {...regCarro('marca')}
            />
            <Input
              label="Modelo *"
              type="text"
              placeholder="Ej. Corolla, Onix"
              error={errCarro.modelo?.message}
              {...regCarro('modelo')}
            />
          </div>

          {/* Año + Kilometraje */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Año *"
              type="number"
              min={1980}
              max={CURRENT_YEAR + 1}
              placeholder={String(CURRENT_YEAR)}
              error={errCarro.anio?.message}
              {...regCarro('anio')}
            />
            <Input
              label="Kilometraje actual *"
              type="number"
              min={0}
              placeholder="Ej. 45000"
              error={errCarro.kilometraje?.message}
              {...regCarro('kilometraje')}
            />
          </div>

          {/* Color + Nombre/Apodo opcionales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Color (opcional)"
              type="text"
              placeholder="Ej. Blanco, Gris"
              error={errCarro.color?.message}
              {...regCarro('color')}
            />
            <Input
              label="Referencia o apodo (opcional)"
              type="text"
              placeholder="Ej. Auto familiar"
              error={errCarro.nombre_vehiculo?.message}
              {...regCarro('nombre_vehiculo')}
            />
          </div>
        </form>
      </Modal>

      {/* ══════ MODAL EDITAR DATOS PERSONALES ══════ */}
      <Modal
        open={editingPerfil}
        onClose={() => { if (!savingPerfil) setEditingPerfil(false); }}
        title="Datos personales"
        description="Mantén tu contacto actualizado para avisos del taller."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingPerfil(false)} disabled={savingPerfil}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="form-editar-perfil-cliente"
              loading={savingPerfil}
              icon={<Save size={15} />}
            >
              Guardar cambios
            </Button>
          </>
        }
      >
        <form id="form-editar-perfil-cliente" onSubmit={handlePerfil(onSavePerfil)} className="space-y-3.5">
          <Input
            label="Nombres y apellidos *"
            type="text"
            placeholder="Juan Pérez"
            prefix={<User size={14} />}
            error={errPerfil.nombre_completo?.message}
            {...regPerfil('nombre_completo', {
              onChange: e => setPerfilValue('nombre_completo', prepararNombrePersona(e.target.value), { shouldValidate: false }),
            })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Cédula, RUC o pasaporte *"
              type="text"
              placeholder="1234567890"
              prefix={<CreditCard size={14} />}
              error={errPerfil.cedula?.message}
              {...regPerfil('cedula', {
                onChange: e => setPerfilValue('cedula', prepararDocumentoIdentidad(e.target.value), { shouldValidate: false }),
              })}
            />
            <Input
              label="Teléfono / WhatsApp *"
              type="tel"
              maxLength={13}
              placeholder="0991234567"
              prefix={<Phone size={14} />}
              error={errPerfil.telefono?.message}
              {...regPerfil('telefono', {
                onChange: e => setPerfilValue('telefono', filtrarCelularEc(e.target.value), { shouldValidate: false }),
              })}
            />
          </div>
          <Input
            label="Dirección (opcional)"
            type="text"
            placeholder="Av. Principal y Secundaria"
            prefix={<MapPin size={14} />}
            error={errPerfil.direccion?.message}
            {...regPerfil('direccion')}
          />
        </form>
      </Modal>
    </div>
  );
}
