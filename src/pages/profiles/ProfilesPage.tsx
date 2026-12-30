/* ─────────────────────────────────────────────
   OpenMotors — Panel de Administración v2
   Design premium · framer-motion · multi-rol
   ───────────────────────────────────────────── */

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence, type Variants } from "framer-motion";
import {
  Search, Shield, Users, Mail, MapPin, UserPlus,
  ChevronRight, Wrench, Crown, User, X,
  Lock, Zap, Star, Activity, Trash2, Ban, CheckCircle, KeyRound, Pencil, Save, MoreVertical, Eye,
} from "lucide-react";
import { usuariosApi, rolesApi, carrosApi, authApi } from "../../lib/api";
import { useTheme } from "../../lib/theme";
import { useToast } from "../../components/ui/Toast";
import { useAuth } from "../../contexts/AuthContext";
import { ArchivoPrivadoImg } from "../../components/ui/ArchivoPrivadoImg";
import { initials, extractCedula, extractPhone, getErrorMsg } from "../../lib/utils";
import { hasMinSearch, matchesSearch } from "../../lib/search";
import SearchMinHint from "../../components/ui/SearchMinHint";
import {
  evaluarContrasenaFuerte,
  filtrarCelularEc,
  prepararDocumentoIdentidad,
  filtrarSoloLetras,
  prepararNombrePersona,
  generarUsuarioDesdeNombre,
  validarCedulaRuc,
  validarCelular,
  validarCiudad,
  validarCorreo,
  validarNombreYApellido,
  validarUsuario,
} from "../../lib/validaciones";
import type { Usuario, Rol, Carro } from "../../types";
import { useNavigate } from "react-router-dom";
import { Car, Gauge } from "lucide-react";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";
import Input from "../../components/ui/Input";
import Pagination from "../../components/ui/Pagination";
import PasswordStrengthMeter from "../../components/ui/PasswordStrengthMeter";
import { paginateItems } from "../../lib/pagination";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

/* ── Helpers ── */
function getRolName(roles: unknown[]): string {
  if (!roles || roles.length === 0) return "";
  const activeNames = roles
    .filter(r => {
      if (typeof r === 'string') return true;
      if (typeof r !== 'object' || r === null) return false;
      const role = r as { estado?: number };
      return role.estado === 1 || role.estado === undefined;
    })
    .map(r => {
      const raw = typeof r === "string"
        ? r
        : ((r as { rol?: { nombre?: string }; nombre?: string })?.rol?.nombre
            ?? (r as { nombre?: string })?.nombre ?? "");
      return raw.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    })
    .filter(Boolean);
  if (activeNames.length === 0) return "";
  if (activeNames.includes("ADMIN")) return "ADMIN";
  if (activeNames.includes("MECANICO")) return "MECANICO";
  if (activeNames.includes("CLIENTE")) return "CLIENTE";
  return activeNames[0];
}

/* ── Módulos configurables para mecánicos ── */
const MECANICO_MODULES = [
  { key: 'recepcion', label: 'Recepción', desc: 'Registrar clientes y carros' },
  { key: 'inventario_entradas', label: 'Productos y entradas', desc: 'Gestionar inventario y proveedores' },
  { key: 'inventario_consumos', label: 'Consumo de repuestos', desc: 'Solo en sus órdenes asignadas' },
];

/* ── Constantes de roles ── */
const TABS = [
  { key: "ADMIN",    label: "Admins",     icon: Crown,  color: "#E11428", variant: "gold",    bg: "rgba(225,20,40,0.06)"    },
  { key: "MECANICO", label: "Mecánicos",  icon: Wrench, color: "#3B82F6", variant: "info",    bg: "rgba(59,130,246,0.06)"   },
  { key: "CLIENTE",  label: "Clientes",   icon: User,   color: "#10B981", variant: "success", bg: "rgba(16,185,129,0.06)"   },
];

const regSchema = z.object({
  nombre_completo: z.string().trim().superRefine((val, ctx) => {
    const err = validarNombreYApellido(val);
    if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
  }),
  cedula: z.string().trim().superRefine((val, ctx) => {
    const err = validarCedulaRuc(val, true);
    if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
  }),
  nombre_usuario: z.string().trim().superRefine((val, ctx) => {
    const err = validarUsuario(val);
    if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
  }),
  contrasena: z.string().superRefine((val, ctx) => {
    const res = evaluarContrasenaFuerte(val);
    if (!res.valida) ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.mensajeError || "Contraseña débil" });
  }),
  correo: z.string().trim().superRefine((val, ctx) => {
    const err = validarCorreo(val);
    if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
  }),
  telefono: z.string().trim().superRefine((val, ctx) => {
    const err = validarCelular(val, true);
    if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
  }),
  direccion: z.string().trim().min(3, "Ingresa una dirección válida").max(300),
  rol: z.string().min(1, "Selecciona un rol"),
});

/* ── Framer variants ── */
const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.055 } } };
const cardV: Variants = {
  hidden: { opacity: 0, y: 22, scale: 0.97 },
  show:   { opacity: 1, y: 0,  scale: 1,
            transition: { type: "spring", stiffness: 280, damping: 22 } },
  exit:   { opacity: 0, y: -10, scale: 0.97, transition: { duration: 0.15 } },
};
const statV: Variants = {
  hidden: { opacity: 0, y: 14 },
  show:   { opacity: 1, y: 0, transition: { type: "spring", stiffness: 320, damping: 26 } },
};

/* ── Avatar colorizado ── */
function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const palette = [
    ["#E11428","#9E0E1B"], ["#3B82F6","#1D4ED8"], ["#8B5CF6","#6D28D9"],
    ["#10B981","#047857"], ["#F59E0B","#B45309"], ["#06B6D4","#0E7490"],
  ];
  const [bg, bd] = palette[name.charCodeAt(0) % palette.length];
  const sz = { sm: "w-8 h-8 text-xs", md: "w-11 h-11 text-sm", lg: "w-14 h-14 text-base" }[size];
  return (
    <div
      className={`${sz} rounded-2xl flex items-center justify-center font-black shrink-0`}
      style={{ background: `${bg}20`, border: `2px solid ${bd}40`, color: bg }}
    >
      {initials(name)}
    </div>
  );
}

/* ── Tarjeta de usuario premium ── */
function UserCard({ u, roleName, onAssign, onView, onOpenMenu, hasMenuActions = false, menuOpen = false, carrosCount = 0 }: {
  u: Usuario; roleName: string; onAssign: (u: Usuario) => void;
  onView?: (u: Usuario) => void;
  onOpenMenu?: (u: Usuario, btn: HTMLButtonElement) => void;
  hasMenuActions?: boolean;
  menuOpen?: boolean;
  carrosCount?: number;
}) {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  const isActivo = u.activo !== false;
  const tab    = TABS.find(t => t.key === roleName);
  const color  = tab?.color ?? "#8B8FA8";
  const cedula = u.cedula || extractCedula(u.descripcion);
  const phone  = u.telefono || extractPhone(u.descripcion);

  return (
    <motion.div variants={cardV}>
      <div
        className="group relative rounded-2xl overflow-hidden flex flex-col h-full cursor-default"
        style={{
          background: isDark ? "linear-gradient(160deg, #18181F 0%, #131318 100%)" : "#FFFFFF",
          border: isDark ? "1px solid rgba(255,255,255,0.07)" : "1px solid #E4E7EC",
          transition: "border-color 220ms ease, box-shadow 220ms ease, transform 220ms ease",
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLElement).style.borderColor = `${color}35`;
          (e.currentTarget as HTMLElement).style.boxShadow  = isDark
            ? `0 16px 48px rgba(0,0,0,0.5), 0 0 0 1px ${color}18`
            : `0 16px 48px rgba(0,0,0,0.12), 0 0 0 1px ${color}18`;
          (e.currentTarget as HTMLElement).style.transform  = "translateY(-3px)";
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLElement).style.borderColor = isDark ? "rgba(255,255,255,0.07)" : "#E4E7EC";
          (e.currentTarget as HTMLElement).style.boxShadow  = "";
          (e.currentTarget as HTMLElement).style.transform  = "";
        }}
      >
        {/* Borde superior de color */}
        <div style={{ height: 2, background: `linear-gradient(90deg,${color}70,transparent)` }} />

        {/* Glow ambiental */}
        <div
          className="absolute top-0 right-0 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{
            width: 120, height: 120, borderRadius: "50%",
            background: `radial-gradient(circle, ${color}12 0%, transparent 70%)`,
          }}
        />

        {/* Contenido */}
        <div className="p-5 flex flex-col gap-3 flex-1 relative">

          {/* Header */}
          <div className="flex items-start gap-3">
            <Avatar name={u.nombre_completo} />
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-black dark:text-white/92 text-slate-900/92 truncate leading-tight">
                {u.nombre_completo}
              </p>
              <p className="text-[11px] dark:text-white/28 text-slate-900/28 mt-0.5">@{u.nombre_usuario}</p>
              {tab && (
                <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                  <tab.icon size={9} style={{ color }} />
                  <span className="text-[10px] font-black tracking-wider uppercase" style={{ color }}>
                    {tab.label.replace(/s$/, "")}
                  </span>
                  {!isActivo && (
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30">
                      Suspendida
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Info */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[12px] dark:text-white/38 text-slate-900/38">
              <Mail size={10} className="dark:text-white/20 text-slate-900/20 shrink-0" />
              <span className="truncate">{u.correo}</span>
            </div>
            {u.ciudad && (
              <div className="flex items-center gap-2 text-[12px] dark:text-white/38 text-slate-900/38">
                <MapPin size={10} className="dark:text-white/20 text-slate-900/20 shrink-0" />
                <span>{u.ciudad}</span>
              </div>
            )}
            {cedula && (
              <div className="flex items-center gap-2 text-[12px] dark:text-white/38 text-slate-900/38">
                <Shield size={10} className="dark:text-white/20 text-slate-900/20 shrink-0" />
                <span className="font-mono tracking-wider">C.I. {cedula}</span>
              </div>
            )}
            {phone && phone !== "N/A" && (
              <div className="flex items-center gap-2 text-[12px] dark:text-white/38 text-slate-900/38">
                <Star size={10} className="dark:text-white/20 text-slate-900/20 shrink-0" />
                <span>{phone}</span>
              </div>
            )}
            {carrosCount > 0 && (
              <div className="flex items-center gap-2 text-[12px]" style={{ color }}>
                <Car size={10} className="shrink-0" style={{ opacity: 0.7 }} />
                <span className="font-bold">{carrosCount} vehículo{carrosCount !== 1 ? "s" : ""} registrado{carrosCount !== 1 ? "s" : ""}</span>
              </div>
            )}
          </div>

          {/* Footer acciones */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-white/[0.06] mt-auto">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <button
                type="button"
                onClick={() => onAssign(u)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                <Lock size={12} /> Cambiar rol
              </button>
              {roleName === "MECANICO" ? (
                <Link
                  to={`/perfiles/${u.id_usuario}`}
                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-bold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors"
                >
                  Ver ficha <ChevronRight size={12} />
                </Link>
              ) : onView ? (
                <button
                  type="button"
                  onClick={() => onView(u)}
                  className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  Ver detalle <ChevronRight size={12} />
                </button>
              ) : null}
            </div>
            {hasMenuActions && onOpenMenu && (
              <button
                type="button"
                onClick={(e) => onOpenMenu(u, e.currentTarget)}
                className="icon-btn !w-11 !h-11 !min-w-[44px] !min-h-[44px] shrink-0"
                aria-label={`Más acciones para ${u.nombre_completo}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                title="Más acciones"
              >
                <MoreVertical size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

/* ── Skeleton card ── */
function SkeletonCard() {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className="rounded-2xl p-5 space-y-3 overflow-hidden"
         style={{ background: isDark ? "linear-gradient(160deg,#18181F,#131318)" : "#FFFFFF", border: isDark ? "1px solid rgba(255,255,255,0.06)" : "1px solid #E4E7EC" }}>
      <div className="flex gap-3">
        <div className="skeleton-d w-11 h-11 rounded-2xl shrink-0" />
        <div className="flex-1 space-y-1.5">
          <div className="skeleton-d h-3.5 w-32" />
          <div className="skeleton-d h-3 w-20" />
          <div className="skeleton-d h-4 w-14 rounded-full mt-1" />
        </div>
      </div>
      <div className="skeleton-d h-3 w-44" />
      <div className="skeleton-d h-3 w-28" />
    </div>
  );
}

/* ══════════════════════════════════════════════
   PÁGINA PRINCIPAL
   ══════════════════════════════════════════════ */
export default function ProfilesPage() {
  const [theme] = useTheme();
  const isDark = theme === 'dark';
  const toast = useToast();
  const { user: me, isAdmin } = useAuth();

  const navigate = useNavigate();
  const [usuarios,   setUsuarios]   = useState<Usuario[]>([]);
  const [carros,      setCarros]      = useState<Carro[]>([]);
  const [roles,      setRoles]      = useState<Rol[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [search,      setSearch]      = useState("");
  const [searchEmail, setSearchEmail] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState<"TODOS" | "ACTIVOS" | "SUSPENDIDOS">("TODOS");
  const [activeTab,  setActiveTab]  = useState("ADMIN");
  const [page,       setPage]       = useState(1);
  const [pageSize,   setPageSize]   = useState(12);
  const [roleModal,      setRoleModal]      = useState<{ user: Usuario } | null>(null);
  const [selectedRol,    setSelectedRol]    = useState(0);
  const [selectedModulos, setSelectedModulos] = useState<string[]>([]);
  const [saving,         setSaving]         = useState(false);
  const [addModal,     setAddModal]     = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Usuario | null>(null);
  const [deleting,     setDeleting]     = useState(false);
  const [viewClient,   setViewClient]   = useState<Usuario | null>(null);
  const [resetTarget,  setResetTarget]  = useState<Usuario | null>(null);
  const [resetPwd,     setResetPwd]     = useState("");
  const [resetTempResult, setResetTempResult] = useState<string | null>(null);
  const [resetting,    setResetting]    = useState(false);

  /* Edición completa de cuenta (Admin) */
  const [editUserTarget, setEditUserTarget] = useState<Usuario | null>(null);
  const [editUserSaving, setEditUserSaving] = useState(false);
  const [editUserForm, setEditUserForm] = useState({
    nombre_completo: "",
    nombre_usuario: "",
    correo: "",
    cedula: "",
    telefono: "",
    ciudad: "",
    direccion: "",
  });
  const [editUserErrors, setEditUserErrors] = useState<Record<string, string>>({});
  const [addUserManualUsername, setAddUserManualUsername] = useState(false);
  const [cardMenu, setCardMenu] = useState<{ user: Usuario; roleName: string; top: number; right: number; openUp: boolean } | null>(null);
  const cardMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!cardMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (cardMenuRef.current && !cardMenuRef.current.contains(e.target as Node)) {
        setCardMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCardMenu(null);
    };
    const onScroll = () => setCardMenu(null);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [cardMenu]);

  const openCardMenu = (u: Usuario, roleName: string, btn: HTMLButtonElement) => {
    if (cardMenu?.user.id_usuario === u.id_usuario) {
      setCardMenu(null);
      return;
    }
    const rect = btn.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 240;
    setCardMenu({
      user: u,
      roleName,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUp,
    });
  };

  /* Carros agrupadas por id de propietario */
  const carrosByUser = useMemo(() => {
    const map = new Map<number, Carro[]>();
    carros.forEach(m => {
      const arr = map.get(m.id_usuario) ?? [];
      arr.push(m);
      map.set(m.id_usuario, arr);
    });
    return map;
  }, [carros]);

  const { register, handleSubmit, reset, watch, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(regSchema),
  });

  const watchedAddNombre = watch("nombre_completo") ?? "";
  const watchedAddPwd = watch("contrasena") ?? "";

  useEffect(() => {
    if (!addModal || addUserManualUsername) return;
    let cancelled = false;
    const base = generarUsuarioDesdeNombre(watchedAddNombre);
    if (!base) {
      setValue("nombre_usuario", "", { shouldValidate: false });
      return;
    }
    setValue("nombre_usuario", base, { shouldValidate: false });
    const timer = window.setTimeout(async () => {
      try {
        const { data } = await authApi.sugerirUsuario(watchedAddNombre);
        if (!cancelled && data?.nombre_usuario) {
          setValue("nombre_usuario", data.nombre_usuario, { shouldValidate: true });
        }
      } catch {
        /* conservar propuesta local */
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [watchedAddNombre, addModal, addUserManualUsername, setValue]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, rRes, mRes] = await Promise.allSettled([usuariosApi.list(), rolesApi.list(), carrosApi.list()]);
      if (uRes.status === "fulfilled") setUsuarios(uRes.value.data);
      if (mRes.status === "fulfilled") setCarros(mRes.value.data as Carro[]);
      const def = [{ id_rol: 1, nombre: "ADMIN" }, { id_rol: 2, nombre: "MECANICO" }, { id_rol: 3, nombre: "CLIENTE" }];
      if (rRes.status === "fulfilled" && rRes.value.data?.length > 0) setRoles(rRes.value.data);
      else setRoles(def);
    } catch { toast.error("Error al cargar usuarios"); }
    finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const countFor = useCallback((key: string) =>
    usuarios.filter(u => getRolName((u.roles ?? []) as unknown[]) === key).length, [usuarios]);

  const filtered = useMemo(() => {
    return usuarios.filter(u => {
      const rn = getRolName((u.roles ?? []) as unknown[]);
      if (rn !== activeTab) return false;
      const isActivo = u.activo !== false;
      if (estadoFiltro === "ACTIVOS" && !isActivo) return false;
      if (estadoFiltro === "SUSPENDIDOS" && isActivo) return false;
      if (hasMinSearch(searchEmail) && !matchesSearch(searchEmail, [u.correo])) return false;
      if (!hasMinSearch(search)) return true;
      const placas = (carrosByUser.get(u.id_usuario) ?? []).map(m => m.placa);
      return matchesSearch(search, [
        u.nombre_completo,
        u.nombre_usuario,
        u.correo,
        u.cedula,
        extractCedula(u.descripcion),
        u.telefono,
        extractPhone(u.descripcion),
        ...placas,
      ]);
    });
  }, [usuarios, activeTab, estadoFiltro, search, searchEmail, carrosByUser]);

  const paginated = useMemo(() => paginateItems(filtered, page, pageSize), [filtered, page, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, estadoFiltro, search, searchEmail]);

  const openRoleModal = (u: Usuario) => {
    const currentPerms = u.permisos ?? [];
    setSelectedModulos(currentPerms);
    const currentRolNombre = getRolName((u.roles ?? []) as unknown[]);
    const currentRol = roles.find(r => r.nombre?.toUpperCase() === currentRolNombre?.toUpperCase());
    setSelectedRol(currentRol?.id_rol ?? 0);
    setRoleModal({ user: u });
  };

  const assignRole = async () => {
    if (!roleModal || !selectedRol || !me) return;
    /* El admin no puede cambiar su PROPIO rol (el backend lo rechaza con 400 para
       evitar que se quede sin acceso). Avisamos con un mensaje claro. */
    if (roleModal.user.id_usuario === me.id_usuario) {
      toast.error('No puedes cambiar tu propio rol. Pídele a otro administrador que lo haga.', 'Acción no permitida');
      return;
    }
    setSaving(true);
    try {
      /* cambiarCategoria reemplaza el rol actual — evita duplicados */
      const currentRole = roleModal.user.roles?.find(rol => rol.estado === 1)?.idRol;
      if (currentRole && currentRole !== selectedRol) {
        await rolesApi.cambiarCategoria(roleModal.user.id_usuario, currentRole, selectedRol);
      } else if (!currentRole) {
        await rolesApi.assign(roleModal.user.id_usuario, selectedRol);
      }

      const rolNombre = roles.find(r => r.id_rol === selectedRol)?.nombre?.toUpperCase() ?? '';
      await usuariosApi.guardarPermisos(roleModal.user.id_usuario, rolNombre === 'MECANICO' ? selectedModulos : []);
      toast.success('Rol y autorizaciones guardados');
      setRoleModal(null);
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteTarget.correo === 'OpenMotors2026@gmail.com') return;
    setDeleting(true);
    try {
      await usuariosApi.remove(deleteTarget.id_usuario);
      toast.success("Cuenta eliminada correctamente");
      setDeleteTarget(null);
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setDeleting(false); }
  };

  const handleToggleActivo = async (u: Usuario) => {
    const siguiente = u.activo === false;
    try {
      await usuariosApi.cambiarEstado(u.id_usuario, siguiente);
      toast.success(siguiente ? `Cuenta de ${u.nombre_completo} reactivada` : `Cuenta de ${u.nombre_completo} suspendida`);
      fetchData();
    } catch (err) {
      toast.error(getErrorMsg(err));
    }
  };

  const openEditUser = (u: Usuario) => {
    setEditUserTarget(u);
    setEditUserForm({
      nombre_completo: u.nombre_completo ?? "",
      nombre_usuario: u.nombre_usuario ?? "",
      correo: u.correo ?? "",
      cedula: u.cedula ?? extractCedula(u.descripcion) ?? "",
      telefono: u.telefono ?? extractPhone(u.descripcion) ?? "",
      ciudad: u.ciudad ?? "",
      direccion: u.direccion ?? "",
    });
    setEditUserErrors({});
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUserTarget || editUserSaving) return;
    const errs: Record<string, string> = {};
    const errNom = validarNombreYApellido(editUserForm.nombre_completo);
    if (errNom) errs.nombre_completo = errNom;
    const errUsr = validarUsuario(editUserForm.nombre_usuario);
    if (errUsr) errs.nombre_usuario = errUsr;
    const errMail = validarCorreo(editUserForm.correo);
    if (errMail) errs.correo = errMail;
    const errCed = validarCedulaRuc(editUserForm.cedula, false);
    if (errCed) errs.cedula = errCed;
    const errTel = validarCelular(editUserForm.telefono, false);
    if (errTel) errs.telefono = errTel;
    const errCiudad = validarCiudad(editUserForm.ciudad, false);
    if (errCiudad) errs.ciudad = errCiudad;

    setEditUserErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error("Revisa los errores marcados en el formulario");
      return;
    }

    setEditUserSaving(true);
    try {
      await usuariosApi.update(editUserTarget.id_usuario, {
        nombre_completo: editUserForm.nombre_completo.trim(),
        nombre_usuario: editUserForm.nombre_usuario.trim(),
        correo: editUserForm.correo.trim().toLowerCase(),
        cedula: editUserForm.cedula.trim() || null,
        telefono: editUserForm.telefono.trim() || null,
        ciudad: editUserForm.ciudad.trim() || null,
        direccion: editUserForm.direccion.trim() || null,
      });
      toast.success("Datos de la cuenta actualizados correctamente");
      setEditUserTarget(null);
      fetchData();
    } catch (err) {
      const msg = getErrorMsg(err);
      const low = msg.toLowerCase();
      const srv: Record<string, string> = {};
      if (low.includes("usuario")) srv.nombre_usuario = msg;
      if (low.includes("correo")) srv.correo = msg;
      if (low.includes("cédula") || low.includes("cedula")) srv.cedula = msg;
      if (low.includes("celular") || low.includes("teléfono") || low.includes("telefono")) srv.telefono = msg;
      if (Object.keys(srv).length) setEditUserErrors(srv);
      toast.error(msg);
    } finally {
      setEditUserSaving(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetting) return;
    if (resetPwd.trim()) {
      const ev = evaluarContrasenaFuerte(resetPwd.trim());
      if (!ev.valida) {
        toast.error(ev.mensajeError || "La contraseña debe ser fuerte (mín. 8 caracteres, mayúscula, minúscula y número)");
        return;
      }
    }
    setResetting(true);
    try {
      const { data } = await usuariosApi.restablecerClave(resetTarget.id_usuario, resetPwd.trim() || undefined);
      setResetTempResult(data.contrasenaTemporal);
      toast.success("Contraseña restablecida e historial de sesiones cerrado");
    } catch (err) {
      toast.error(getErrorMsg(err));
    } finally {
      setResetting(false);
    }
  };

  const onAddUser = async (data: Record<string, string>) => {
    setSaving(true);
    try {
      const correo = data.correo?.trim() || `${data.nombre_usuario}@openmotors.com`;

      const { data: { usuario: newUser } } = await usuariosApi.createClient({
        nombre_completo: data.nombre_completo,
        nombre_usuario:  data.nombre_usuario,
        correo,
        contrasena: data.contrasena,
        cedula: data.cedula,
        telefono: data.telefono,
        direccion: data.direccion.trim(),
        ciudad: "Quito",
      });

      // Aplicar el rol seleccionado si es distinto a CLIENTE (que es el rol por defecto)
      if (me && data.rol && data.rol !== "CLIENTE") {
        const roleObj = roles.find(r => r.nombre === data.rol);
        if (roleObj) {
          if (newUser?.id_usuario) {
            // cambiarCategoria reemplaza el rol actual (CLIENTE → rol seleccionado)
            const clientRole = newUser.roles?.find(rol => rol.estado === 1)?.idRol;
            if (clientRole && clientRole !== roleObj.id_rol) {
              await rolesApi.cambiarCategoria(newUser.id_usuario, clientRole, roleObj.id_rol);
            } else if (!clientRole) {
              await rolesApi.assign(newUser.id_usuario, roleObj.id_rol);
            }
          }
        }
      }

      toast.success("Usuario registrado correctamente");
      setAddModal(false);
      setAddUserManualUsername(false);
      reset();
      fetchData();
    } catch (err) { toast.error(getErrorMsg(err)); }
    finally { setSaving(false); }
  };

  const activeTab_ = TABS.find(t => t.key === activeTab)!;
  const hasActiveFilters = Boolean(search.trim() || searchEmail.trim() || estadoFiltro !== "TODOS");
  const hasEffectiveFilters = Boolean(hasMinSearch(search) || hasMinSearch(searchEmail) || estadoFiltro !== "TODOS");

  return (
    <div className="space-y-7 pb-10">

      {/* ── Header ── */}
      <motion.div
        initial={{ opacity: 0, y: -14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2"
      >
        <div>
          <p className="text-[10px] tracking-[0.38em] uppercase dark:text-white/20 text-slate-900/20 font-black mb-2 flex items-center gap-2">
            <Activity size={10} className="text-gm-red" />
            Sistema · Gestión de personal
          </p>
          <h1 className="text-[2rem] font-black dark:text-white text-slate-900 leading-tight tracking-tight">
            Usuarios del <span className="text-gradient-red">sistema</span>
          </h1>
          <p className="dark:text-white/28 text-slate-900/28 text-sm mt-1">
            {usuarios.length} cuenta{usuarios.length !== 1 ? "s" : ""} registrada{usuarios.length !== 1 ? "s" : ""}
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => setAddModal(true)} icon={<UserPlus size={14} />}>
            Nuevo usuario
          </Button>
        )}
      </motion.div>

      {/* ── Stats KPI ── */}
      <motion.div
        variants={stagger}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 sm:grid-cols-4 gap-3"
      >
        {[
          { label: "Total usuarios",    value: usuarios.length,      color: isDark ? "#fff" : "#15151B",     icon: Users,  bg: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)" },
          { label: "Administradores",   value: countFor("ADMIN"),    color: "#E11428",  icon: Crown,  bg: "rgba(225,20,40,0.06)"   },
          { label: "Mecánicos",         value: countFor("MECANICO"), color: "#3B82F6",  icon: Wrench, bg: "rgba(59,130,246,0.06)"  },
          { label: "Clientes",          value: countFor("CLIENTE"),  color: "#10B981",  icon: User,   bg: "rgba(16,185,129,0.06)"  },
        ].map(({ label, value, color, icon: Icon, bg }) => (
          <motion.div
            key={label}
            variants={statV}
            className="rounded-2xl p-4 flex items-center gap-3"
            style={{ background: bg, border: `1px solid ${color}18` }}
          >
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                 style={{ background: `${color}15`, border: `1px solid ${color}22` }}>
              <Icon size={15} style={{ color }} />
            </div>
            <div>
              <p className="text-xl font-black leading-none" style={{ color }}>{value}</p>
              <p className="text-[11px] dark:text-white/32 text-slate-900/32 font-medium mt-0.5 leading-tight">{label}</p>
            </div>
          </motion.div>
        ))}
      </motion.div>

      {/* ── Tabs ── */}
      <div className="flex gap-2 flex-wrap">
        {TABS.map(({ key, label, icon: Icon, color, bg }) => {
          const count    = countFor(key);
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => { setActiveTab(key); setSearch(""); setSearchEmail(""); }}
              className="relative flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl text-[13px] font-bold transition-all duration-200 border overflow-hidden"
              style={isActive
                ? { background: bg, borderColor: `${color}40`, color, boxShadow: `0 0 20px ${color}18` }
                : { background: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)", borderColor: isDark ? "rgba(255,255,255,0.07)" : "#E4E7EC", color: isDark ? "rgba(255,255,255,0.38)" : "rgba(21,21,27,0.6)" }
              }
            >
              <Icon size={13} />
              {label}
              <span
                className="min-w-[20px] h-5 rounded-full flex items-center justify-center text-[10px] font-black px-1.5"
                style={isActive
                  ? { background: `${color}25`, color }
                  : { background: isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.03)", color: isDark ? "rgba(255,255,255,0.38)" : "rgba(21,21,27,0.6)" }
                }
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Búsqueda ── */}
      <div className="flex items-start gap-3 flex-wrap">
        {/* Nombre / usuario / cédula / placa */}
        <div className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px] sm:max-w-sm">
          <div className="search-d w-full">
            <Search size={14} />
            <input
              className="gm-input-d w-full"
              placeholder="Nombre, usuario, cédula o placa…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Limpiar búsqueda">
                <X size={14} />
              </button>
            )}
          </div>
          <SearchMinHint query={search} />
        </div>
        {/* Correo electrónico */}
        <div className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[200px] sm:max-w-xs">
          <div className="search-d w-full">
            <Search size={14} />
            <input
              className="gm-input-d w-full"
              placeholder="Filtrar por correo…"
              value={searchEmail}
              onChange={e => setSearchEmail(e.target.value)}
              type="text"
            />
            {searchEmail && (
              <button type="button" onClick={() => setSearchEmail("")} aria-label="Limpiar correo">
                <X size={14} />
              </button>
            )}
          </div>
          <SearchMinHint query={searchEmail} />
        </div>
        <select
          aria-label="Filtrar por estado"
          className="gm-select-d"
          value={estadoFiltro}
          onChange={e => setEstadoFiltro(e.target.value as "TODOS" | "ACTIVOS" | "SUSPENDIDOS")}
        >
          <option value="TODOS">Todos los estados</option>
          <option value="ACTIVOS">Solo activos</option>
          <option value="SUSPENDIDOS">Solo suspendidos</option>
        </select>
        <AnimatePresence>
          {hasActiveFilters && (
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.12 }}
              onClick={() => { setSearch(""); setSearchEmail(""); setEstadoFiltro("TODOS"); }}
              className="flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-2.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-semibold transition-colors"
            >
              <X size={12} /> Limpiar filtros
            </motion.button>
          )}
        </AnimatePresence>
        <span className="text-[11px] dark:text-white/20 text-slate-900/20 font-medium sm:pt-3">
          {filtered.length} resultado{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* ── Grid de usuarios ── */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : filtered.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="py-24 text-center flex flex-col items-center gap-4"
        >
          <div className="w-20 h-20 rounded-3xl flex items-center justify-center"
               style={{ background: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.03)", border: isDark ? "1px solid rgba(255,255,255,0.05)" : "1px solid #E4E7EC" }}>
            <Users size={30} className="dark:text-white/12 text-slate-900/12" />
          </div>
          <div>
            <p className="text-sm font-black dark:text-white/30 text-slate-900/30">
              {hasEffectiveFilters ? "Sin coincidencias" : `No hay ${activeTab_?.label.toLowerCase()}`}
            </p>
            {hasEffectiveFilters && <p className="text-xs dark:text-white/18 text-slate-900/18 mt-1">Intenta ajustando o limpiando los filtros</p>}
          </div>
        </motion.div>
      ) : (
        <div className="space-y-4">
          <motion.div
            key={`${activeTab}-${paginated.page}`}
            variants={stagger}
            initial="hidden"
            animate="show"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4"
          >
              {paginated.items.map(u => {
                const rn = getRolName((u.roles ?? []) as unknown[]);
                const hasMenuActions = isAdmin || rn === "MECANICO";
                return (
                  <UserCard
                    key={u.id_usuario}
                    u={u}
                    roleName={rn}
                    carrosCount={(carrosByUser.get(u.id_usuario) ?? []).length}
                    onAssign={(uu: Usuario) => openRoleModal(uu)}
                    onView={(uu: Usuario) => setViewClient(uu)}
                    hasMenuActions={hasMenuActions}
                    menuOpen={cardMenu?.user.id_usuario === u.id_usuario}
                    onOpenMenu={(uu, btn) => openCardMenu(uu, rn, btn)}
                  />
                );
              })}
          </motion.div>
          <Pagination
            total={filtered.length}
            page={paginated.page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[12, 24, 48]}
            itemLabel="usuarios"
          />
        </div>
      )}

      {/* ══ MODAL: Asignar rol ══ */}
      <Modal
        open={!!roleModal}
        onClose={() => { if (!saving) setRoleModal(null); }}
        dismissible={!saving}
        title="Gestión de acceso"
        size="md"
        footer={<>
          <Button variant="secondary" disabled={saving} onClick={() => setRoleModal(null)}>Cancelar</Button>
          <Button onClick={assignRole} loading={saving} disabled={!selectedRol}>
            <Shield size={14} /> Guardar cambios
          </Button>
        </>}
      >
        <div className="space-y-5">
          {roleModal && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl om-surface-alt">
              <Avatar name={roleModal.user.nombre_completo} size="sm" />
              <div>
                <p className="text-[13px] font-black dark:text-white/90 text-slate-900/90">{roleModal.user.nombre_completo}</p>
                <p className="text-[11px] dark:text-white/35 text-slate-900/35">{roleModal.user.correo}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Selector de rol */}
            <div>
              <p className="text-[10px] tracking-[0.25em] uppercase font-black dark:text-white/25 text-slate-900/25 mb-3">
                Rol del sistema
              </p>
              <div className="space-y-2">
                {[
                  { id: roles.find(r => r.nombre?.toUpperCase() === "ADMIN")?.id_rol,    label: "ADMIN",    color: "#E11428", desc: "Control total del sistema" },
                  { id: roles.find(r => r.nombre?.toUpperCase() === "MECANICO")?.id_rol, label: "MECÁNICO", color: "#3B82F6", desc: "Taller y registros" },
                  { id: roles.find(r => r.nombre?.toUpperCase() === "CLIENTE")?.id_rol,  label: "CLIENTE",  color: "#10B981", desc: "Solo su información" },
                ].filter(r => r.id != null).map(r => (
                  <label
                    key={r.id}
                    className="flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all duration-150"
                    style={selectedRol === r.id
                      ? { background: `${r.color}10`, borderColor: `${r.color}40` }
                      : { background: isDark ? "rgba(255,255,255,0.02)" : "#F8FAFC", borderColor: isDark ? "rgba(255,255,255,0.07)" : "#E2E8F0" }
                    }
                  >
                    <input
                      type="radio" name="rol" value={r.id}
                      checked={selectedRol === r.id}
                      onChange={() => setSelectedRol(r.id!)}
                      className="accent-gm-red shrink-0"
                    />
                    <div>
                      <p
                        className={`text-[12px] font-black ${selectedRol === r.id ? "" : "text-slate-700 dark:text-slate-200"}`}
                        style={selectedRol === r.id ? { color: r.color } : undefined}
                      >
                        {r.label}
                      </p>
                      <p className="text-[10px] dark:text-white/30 text-slate-900/30">{r.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Autorizaciones adicionales */}
            <div>
              <p className="text-[10px] tracking-[0.25em] uppercase font-black dark:text-white/25 text-slate-900/25 mb-3">
                Autorizaciones adicionales
              </p>
              {(() => {
                const rolNombre = roles.find(r => r.id_rol === selectedRol)?.nombre?.toUpperCase() ?? "";
                if (rolNombre === "MECANICO") {
                  return (
                    <div className="space-y-1 p-3 rounded-xl" style={{ background: isDark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.04)", border: isDark ? "1px solid rgba(255,255,255,0.05)" : "1px solid #E4E7EC" }}>
                      <p className="text-[10px] mb-2" style={{ color: isDark ? "rgba(96,165,250,0.7)" : "#2563EB" }}>El mecánico ya puede atender sus órdenes asignadas. Autoriza tareas adicionales:</p>
                      {MECANICO_MODULES.map(m => {
                        const checked = selectedModulos.includes(m.key);
                        return (
                          <label key={m.key} className="flex items-center gap-2.5 min-h-[44px] py-2 last:border-0 cursor-pointer group" style={{ borderBottom: isDark ? "1px solid rgba(255,255,255,0.04)" : "1px solid rgba(0,0,0,0.06)" }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setSelectedModulos(prev =>
                                checked ? prev.filter(x => x !== m.key) : [...prev, m.key]
                              )}
                              className="accent-blue-500 w-4 h-4 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <span className={`text-[12px] font-bold ${checked ? "text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-300"}`}>
                                {m.label}
                              </span>
                              <span className="text-[11px] ml-1.5 text-slate-500 dark:text-slate-400">{m.desc}</span>
                            </div>
                          </label>
                        );
                      })}
                      <div className="flex items-center gap-2 pt-2">
                        <button type="button" onClick={() => setSelectedModulos(MECANICO_MODULES.map(m => m.key))}
                          className="min-h-[44px] px-2.5 inline-flex items-center text-xs text-blue-700 dark:text-blue-300 hover:underline transition-colors font-bold">Todos</button>
                        <span className="text-slate-300 dark:text-white/20">·</span>
                        <button type="button" onClick={() => setSelectedModulos([])}
                          className="min-h-[44px] px-2.5 inline-flex items-center text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors font-bold">Ninguno</button>
                      </div>
                    </div>
                  );
                }
                if (rolNombre === "ADMIN") {
                  return (
                    <div className="p-3 rounded-xl" style={{ background: "rgba(225,20,40,0.05)", border: "1px solid rgba(225,20,40,0.15)" }}>
                      <p className="text-xs font-medium text-red-700 dark:text-red-300">Acceso completo a todos los módulos.</p>
                    </div>
                  );
                }
                return (
                  <div className="p-3 rounded-xl" style={{ background: "rgba(16,185,129,0.05)", border: "1px solid rgba(16,185,129,0.15)" }}>
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Acceso solo a sus vehículos y portal personal.</p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </Modal>

      {/* ══ MODAL: Agregar usuario ══ */}
      <Modal
        open={addModal}
        onClose={() => { if (!saving) { setAddModal(false); setAddUserManualUsername(false); reset(); } }}
        dismissible={!saving}
        title="Registrar nuevo usuario"
        size="md"
        footer={<>
          <Button variant="secondary" disabled={saving} onClick={() => { setAddModal(false); setAddUserManualUsername(false); reset(); }}>Cancelar</Button>
          <Button onClick={handleSubmit(onAddUser)} loading={saving}>
            <UserPlus size={14} /> Registrar
          </Button>
        </>}
      >
        <div className="space-y-4">
          {/* Aviso */}
          <div className="p-3.5 rounded-xl flex items-center gap-3"
               style={{ background: "rgba(59,130,246,0.06)", border: "1px solid rgba(59,130,246,0.2)" }}>
            <Zap size={16} className="text-blue-400 shrink-0" />
            <p className="text-[12px] dark:text-white/50 text-slate-900/50 leading-relaxed">
              El usuario se genera automáticamente desde nombre y apellido asegurando que sea único.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Nombre y apellido *"
              placeholder="Juan Pérez"
              error={errors.nombre_completo?.message}
              {...register("nombre_completo", {
                onChange: (e) => { e.target.value = prepararNombrePersona(e.target.value); },
              })}
            />
            <Input
              label="Cédula, RUC o pasaporte *"
              inputMode="text"
              maxLength={20}
              placeholder="Cédula, RUC o pasaporte"
              error={errors.cedula?.message}
              {...register("cedula", {
                onChange: (e) => { e.target.value = prepararDocumentoIdentidad(e.target.value); },
              })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              {(() => {
                const usrField = register("nombre_usuario");
                return (
                  <Input
                    label="Usuario único (automático) *"
                    placeholder="juan.perez"
                    error={errors.nombre_usuario?.message}
                    {...usrField}
                    onChange={(e) => {
                      setAddUserManualUsername(true);
                      usrField.onChange(e);
                    }}
                  />
                );
              })()}
              {addUserManualUsername && watchedAddNombre.trim() && (
                <button
                  type="button"
                  onClick={() => setAddUserManualUsername(false)}
                  className="text-[11px] font-semibold text-gm-red hover:underline mt-1"
                >
                  Regenerar automático
                </button>
              )}
            </div>
            <Input label="Contraseña fuerte *" type="password" placeholder="Mín. 8 chars, Mayús y #"
              error={errors.contrasena?.message} {...register("contrasena")} />
          </div>
          <PasswordStrengthMeter password={watchedAddPwd} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Correo electrónico *" type="email" placeholder="juan@gmail.com"
              error={errors.correo?.message} {...register("correo")} />
            <Input
              label="Celular *"
              type="tel"
              maxLength={13}
              placeholder="0987654321"
              error={errors.telefono?.message}
              {...register("telefono", {
                onChange: (e) => { e.target.value = filtrarCelularEc(e.target.value); },
              })}
            />
          </div>
          <div>
            <Input label="Dirección de casa *" placeholder="Av. Principal y Secundaria"
              error={errors.direccion?.message} {...register("direccion")} />
          </div>
          <div>
            <label className="text-sm font-medium dark:text-white/70 text-slate-900/70 block mb-1.5">Rol *</label>
            <select className="gm-select-d w-full" {...register("rol")}>
              <option value="">Seleccionar rol</option>
              {roles.map(r => <option key={r.id_rol} value={r.nombre}>{r.nombre}</option>)}
            </select>
            {errors.rol && <p className="text-xs text-gm-red mt-1">{errors.rol.message}</p>}
          </div>
        </div>
      </Modal>

      {/* ══ MODAL: Editar datos de cuenta ══ */}
      <Modal
        open={!!editUserTarget}
        onClose={() => { if (!editUserSaving) setEditUserTarget(null); }}
        dismissible={!editUserSaving}
        title="Editar datos de la cuenta"
        size="md"
      >
        <form onSubmit={handleSaveEditUser} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Nombre y apellido *"
              value={editUserForm.nombre_completo}
              onChange={(e) => { setEditUserForm(f => ({ ...f, nombre_completo: prepararNombrePersona(e.target.value) })); setEditUserErrors(p => ({ ...p, nombre_completo: "" })); }}
              error={editUserErrors.nombre_completo}
              required
            />
            <Input
              label="Usuario único *"
              value={editUserForm.nombre_usuario}
              onChange={(e) => { setEditUserForm(f => ({ ...f, nombre_usuario: e.target.value })); setEditUserErrors(p => ({ ...p, nombre_usuario: "" })); }}
              error={editUserErrors.nombre_usuario}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Correo electrónico *"
              type="email"
              value={editUserForm.correo}
              onChange={(e) => { setEditUserForm(f => ({ ...f, correo: e.target.value })); setEditUserErrors(p => ({ ...p, correo: "" })); }}
              error={editUserErrors.correo}
              required
            />
            <Input
              label="Celular"
              type="tel"
              maxLength={13}
              placeholder="0991234567"
              value={editUserForm.telefono}
              onChange={(e) => { setEditUserForm(f => ({ ...f, telefono: filtrarCelularEc(e.target.value) })); setEditUserErrors(p => ({ ...p, telefono: "" })); }}
              error={editUserErrors.telefono}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Cédula, RUC o pasaporte"
              inputMode="text"
              maxLength={20}
              placeholder="Cédula, RUC o pasaporte"
              value={editUserForm.cedula}
              onChange={(e) => { setEditUserForm(f => ({ ...f, cedula: prepararDocumentoIdentidad(e.target.value) })); setEditUserErrors(p => ({ ...p, cedula: "" })); }}
              error={editUserErrors.cedula}
            />
            <Input
              label="Ciudad"
              value={editUserForm.ciudad}
              onChange={(e) => { setEditUserForm(f => ({ ...f, ciudad: filtrarSoloLetras(e.target.value) })); setEditUserErrors(p => ({ ...p, ciudad: "" })); }}
              error={editUserErrors.ciudad}
            />
          </div>
          <Input
            label="Dirección"
            value={editUserForm.direccion}
            onChange={(e) => setEditUserForm(f => ({ ...f, direccion: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditUserTarget(null)} disabled={editUserSaving}>
              Cancelar
            </Button>
            <Button type="submit" loading={editUserSaving} icon={<Save size={14} />}>
              Guardar cambios
            </Button>
          </div>
        </form>
      </Modal>

      {/* ══ MODAL: Confirmar eliminación ══ */}
      <Modal
        open={!!deleteTarget}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        dismissible={!deleting}
        title="Eliminar cuenta"
        size="sm"
        footer={<>
          <Button variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancelar</Button>
          <Button variant="danger" onClick={confirmDelete} loading={deleting}>
            <Trash2 size={13} /> Eliminar
          </Button>
        </>}
      >
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl"
               style={{ background: "rgba(225,20,40,0.06)", border: "1px solid rgba(225,20,40,0.18)" }}>
            <p className="text-[12px] dark:text-white/50 text-slate-900/50 leading-relaxed">
              Vas a eliminar la cuenta de{' '}
              <strong className="dark:text-white/85 text-slate-900/85">{deleteTarget?.nombre_completo}</strong>
              {' '}({deleteTarget?.correo}).
              Esta acción no se puede deshacer.
            </p>
          </div>
          <p className="text-[11px] dark:text-white/30 text-slate-900/30">
            El usuario perderá acceso inmediatamente.
          </p>
        </div>
      </Modal>

      {/* ══ MODAL: Restablecer contraseña (Admin) ══ */}
      <Modal
        open={!!resetTarget}
        onClose={() => { if (!resetting) { setResetTarget(null); setResetPwd(""); setResetTempResult(null); } }}
        dismissible={!resetting}
        title="Restablecer contraseña"
        size="sm"
      >
        {resetTempResult ? (
          <div className="space-y-4">
            <p className="text-sm dark:text-white/80 text-slate-800">
              Nueva contraseña asignada para <strong>{resetTarget?.nombre_completo}</strong>:
            </p>
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-300 select-all">
              {resetTempResult}
            </div>
            <p className="text-xs opacity-60">
              Las sesiones anteriores de esta cuenta fueron cerradas automáticamente. Entrega esta clave al usuario.
            </p>
            <div className="flex justify-end">
              <Button onClick={() => { setResetTarget(null); setResetTempResult(null); }}>Listo</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            <p className="text-xs dark:text-white/60 text-slate-600">
              Cuenta: <strong>{resetTarget?.nombre_completo}</strong> (@{resetTarget?.nombre_usuario})
            </p>
            <Input
              label="Nueva contraseña (opcional)"
              type="text"
              placeholder="Déjalo vacío para generar una aleatoria segura"
              value={resetPwd}
              onChange={e => setResetPwd(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" disabled={resetting} onClick={() => setResetTarget(null)}>Cancelar</Button>
              <Button type="submit" loading={resetting}>
                <KeyRound size={14} /> Restablecer
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* ══ MODAL: Detalle de usuario + sus carros ══ */}
      <Modal
        open={!!viewClient}
        onClose={() => setViewClient(null)}
        title="Detalle del usuario"
        size="md"
      >
        {viewClient && (() => {
          const ced   = viewClient.cedula || extractCedula(viewClient.descripcion);
          const tel   = viewClient.telefono || extractPhone(viewClient.descripcion);
          const sus   = carrosByUser.get(viewClient.id_usuario) ?? [];
          const rn    = getRolName((viewClient.roles ?? []) as unknown[]);
          const tab   = TABS.find(t => t.key === rn);
          const color = tab?.color ?? "#8B8FA8";
          return (
            <div className="space-y-5">
              {/* Cabecera */}
              <div className="flex items-center gap-3 p-4 rounded-xl"
                   style={{ background: `${color}0D`, border: `1px solid ${color}25` }}>
                <Avatar name={viewClient.nombre_completo} />
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-black dark:text-white/92 text-slate-900/92">{viewClient.nombre_completo}</p>
                  <p className="text-[12px] dark:text-white/40 text-slate-900/40">@{viewClient.nombre_usuario}</p>
                  {tab && (
                    <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full"
                          style={{ color, background: `${color}18`, border: `1px solid ${color}30` }}>
                      <tab.icon size={9} /> {tab.label.replace(/s$/, "")}
                    </span>
                  )}
                </div>
              </div>

              {/* Datos de contacto */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { icon: Mail,       label: "Correo",   val: viewClient.correo },
                  { icon: Shield,     label: "Cédula",   val: ced ?? "No registrada" },
                  { icon: Star,       label: "Teléfono", val: tel && tel !== "N/A" ? tel : "No registrado" },
                  { icon: MapPin,     label: "Ciudad",   val: viewClient.ciudad ?? "—" },
                ].map(({ icon: Icon, label, val }) => (
                  <div key={label} className="p-3 rounded-xl om-surface-alt">
                    <p className="flex items-center gap-1.5 text-[10px] tracking-wider uppercase font-black text-slate-500 dark:text-slate-400 mb-1">
                      <Icon size={10} /> {label}
                    </p>
                    <p className="text-[12.5px] text-slate-800 dark:text-white/85 font-semibold truncate">{val}</p>
                  </div>
                ))}
              </div>

              {/* Carros del usuario */}
              <div>
                <p className="flex items-center gap-2 text-[10px] tracking-[0.2em] uppercase font-black text-slate-500 dark:text-slate-400 mb-3">
                  <Car size={11} /> Vehículos registrados ({sus.length})
                </p>
                {sus.length === 0 ? (
                  <div className="py-6 text-center rounded-xl om-surface-alt border-dashed">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Este usuario no tiene vehículos registrados</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sus.map(m => (
                      <button
                        key={m.id_vehiculo}
                        type="button"
                        onClick={() => { setViewClient(null); navigate(`/carros/${m.id_vehiculo}`); }}
                        className="w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all duration-150 om-surface-alt hover:border-blue-500/40 hover:bg-blue-500/5"
                      >
                        {m.ruta_imagen_vehiculo && m.ruta_imagen_vehiculo !== "Desconocido" ? (
                          <ArchivoPrivadoImg
                            src={m.ruta_imagen_vehiculo}
                            alt={m.placa}
                            className="w-11 h-11 rounded-lg object-cover shrink-0"
                            fallback={(
                              <div className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 om-surface-alt">
                                <Car size={18} className="text-slate-500 dark:text-slate-400" />
                              </div>
                            )}
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 om-surface-alt">
                            <Car size={18} className="text-slate-500 dark:text-slate-400" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-black text-slate-900 dark:text-white/90 truncate">{m.marca} {m.modelo}</p>
                          <p className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            <span className="plate-tag">{m.placa}</span>
                            <span className="flex items-center gap-1"><Gauge size={9} /> {m.kilometraje.toLocaleString("es-EC")} km</span>
                          </p>
                        </div>
                        <ChevronRight size={15} className="text-slate-400 dark:text-white/35 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ══ Menú contextual de tarjeta ══ */}
      {cardMenu && (() => {
        const u = cardMenu.user;
        const isProtected = u.correo === "OpenMotors2026@gmail.com";
        const isActivo = u.activo !== false;
        const canToggle = isAdmin && me?.id_usuario !== u.id_usuario && !isProtected;
        const canDelete = isAdmin && !isProtected;
        return (
          <div
            ref={cardMenuRef}
            role="menu"
            className="fixed z-50 w-56 rounded-xl bg-white dark:bg-[#161B24] border border-slate-200 dark:border-white/10 shadow-modal py-1.5"
            style={{
              top: cardMenu.top,
              right: cardMenu.right,
              transform: cardMenu.openUp ? "translateY(-100%)" : undefined,
            }}
          >
            {cardMenu.roleName === "MECANICO" && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCardMenu(null);
                  setViewClient(u);
                }}
                className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left"
              >
                <Eye size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Ver detalle</span>
              </button>
            )}
            {isAdmin && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCardMenu(null);
                    openEditUser(u);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left"
                >
                  <Pencil size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Editar datos</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCardMenu(null);
                    setResetTarget(u);
                    setResetPwd("");
                    setResetTempResult(null);
                  }}
                  className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors text-left"
                >
                  <KeyRound size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Restablecer clave</span>
                </button>
                {(canToggle || canDelete) && (
                  <div className="my-1 border-t border-slate-100 dark:border-white/10" />
                )}
                {canToggle && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCardMenu(null);
                      void handleToggleActivo(u);
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-xs font-semibold transition-colors text-left ${
                      isActivo
                        ? "text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10"
                        : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
                    }`}
                  >
                    {isActivo ? <Ban size={14} className="shrink-0" /> : <CheckCircle size={14} className="shrink-0" />}
                    <span>{isActivo ? "Suspender cuenta" : "Reactivar cuenta"}</span>
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCardMenu(null);
                      setDeleteTarget(u);
                    }}
                    className="w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors text-left"
                  >
                    <Trash2 size={14} className="shrink-0" />
                    <span>Eliminar cuenta</span>
                  </button>
                )}
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
}
