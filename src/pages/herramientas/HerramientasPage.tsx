import { useCallback, useEffect, useState } from 'react';
import { herramientasApi, type Herramienta } from '../../lib/tallerApi';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { getErrorMsg } from '../../lib/utils';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import { Plus, Search, X } from 'lucide-react';
import { matchesSearch } from '../../lib/search';
import { paginateItems } from '../../lib/pagination';
import Pagination from '../../components/ui/Pagination';

const estados: Record<string, string> = {
  OPERATIVA: 'Operativa',
  EN_MANTENIMIENTO: 'En mantenimiento',
  DANADA: 'Dañada',
  BAJA: 'De baja',
  DISPONIBLE: 'Disponible (legacy)',
  MANTENIMIENTO: 'En mantenimiento (legacy)',
  FUERA_SERVICIO: 'Fuera de servicio (legacy)',
};

export default function HerramientasPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<Herramienta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [estado, setEstado] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [edit, setEdit] = useState<Herramienta | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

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

  const filteredItems = items.filter(
    (h) =>
      (!estado || h.estado === estado) &&
      matchesSearch(search, [h.codigo, h.nombre, h.marca, h.numero_serie, h.categoria, h.ubicacion])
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
            onClick={() => {
              setEdit(null);
              setOpen(true);
            }}
            className="flex items-center gap-1.5"
          >
            <Plus size={16} />
            <span>Registrar herramienta</span>
          </Button>
        )}
      </div>

      {/* Barra de filtros centrada y alineada */}
      <div className="flex flex-wrap items-center gap-4 bg-white/40 dark:bg-slate-900/40 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80">
        <label className="flex flex-col gap-1 w-full sm:w-auto text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Buscar</span>
          <div className="search-d w-full sm:w-80">
            <Search size={14} />
            <input
              className="gm-input-d w-full"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Código, nombre, marca, serie o ubicación..."
            />
            {search && (
              <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Limpiar búsqueda">
                <X size={14} />
              </button>
            )}
          </div>
        </label>

        <label className="flex flex-col gap-1 w-full sm:w-auto text-xs font-semibold text-slate-700 dark:text-slate-300">
          <span>Estado</span>
          <select
            className="gm-select-d w-full sm:w-48"
            value={estado}
            onChange={(e) => { setEstado(e.target.value); setPage(1); }}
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
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 flex items-center justify-between">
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
          <div className="space-y-3 md:hidden">
            {!filteredItems.length ? (
              <div className="gm-card-d rounded-xl p-8 text-center text-slate-500 dark:text-slate-400 text-sm border border-slate-200/80 dark:border-slate-800">
                Todavía no hay herramientas registradas.
              </div>
            ) : paginated.items.map((h) => (
              <article key={h.id_herramienta} className="gm-card-d rounded-xl p-4 space-y-2.5 border border-slate-200/80 dark:border-slate-800">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">{h.codigo}</p>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white leading-snug">{h.nombre}</h3>
                  </div>
                  <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-slate-100 dark:bg-slate-800 shrink-0">
                    {estados[h.estado] ?? h.estado}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-xs">
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Categoría · Cant.</span>
                    <strong>{h.categoria || 'GENERAL'} · {h.cantidad ?? 1}</strong>
                  </div>
                  <div>
                    <span className="block text-slate-500 dark:text-slate-400">Serie / Marca</span>
                    <strong>{h.numero_serie || '—'}{h.marca ? ` · ${h.marca}` : ''}</strong>
                  </div>
                  <div className="col-span-2">
                    <span className="block text-slate-500 dark:text-slate-400">Ubicación</span>
                    <span>{h.ubicacion || '—'}</span>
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
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        setEdit(h);
                        setOpen(true);
                      }}
                    >
                      Editar
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>

          <div className="hidden md:block gm-card-d rounded-xl overflow-x-auto border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <table className="gm-table-d w-full">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Herramienta</th>
                  <th>Categoría / Cant.</th>
                  <th>Serie / marca</th>
                  <th>Estado</th>
                  <th>Ubicación</th>
                  <th>Observaciones</th>
                  {isAdmin && <th className="text-right">Acción</th>}
                </tr>
              </thead>
              <tbody>
                {paginated.items.map((h) => (
                  <tr key={h.id_herramienta}>
                    <td className="font-mono text-xs font-semibold">{h.codigo}</td>
                    <td className="font-semibold">{h.nombre}</td>
                    <td>
                      <span>{h.categoria || 'GENERAL'}</span>
                      <small className="block text-xs text-slate-400">Cant.: {h.cantidad ?? 1}</small>
                    </td>
                    <td>
                      {h.numero_serie || '—'}
                      <small className="block text-xs text-slate-400">{h.marca}</small>
                    </td>
                    <td>
                      <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-slate-100 dark:bg-slate-800">
                        {estados[h.estado] ?? h.estado}
                      </span>
                    </td>
                    <td>{h.ubicacion || '—'}</td>
                    <td>{h.observaciones || '—'}</td>
                    {isAdmin && (
                      <td className="text-right">
                        <Button
                          size="sm"
                          onClick={() => {
                            setEdit(h);
                            setOpen(true);
                          }}
                        >
                          Editar
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
                {!filteredItems.length && (
                  <tr>
                    <td colSpan={isAdmin ? 8 : 7} className="text-center py-12 text-slate-400 text-sm">
                      Todavía no hay herramientas registradas.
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

      {/* Modal */}
      <Modal
        open={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        title={edit ? 'Editar herramienta' : 'Registrar herramienta'}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => { if (!busy) setOpen(false); }}
            >
              Cancelar
            </Button>
            <Button form="herramienta-form" type="submit" loading={busy}>
              Guardar
            </Button>
          </>
        }
      >
        <form
          id="herramienta-form"
          key={edit?.id_herramienta ?? 'nueva'}
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = Object.fromEntries(new FormData(form));
            setBusy(true);
            try {
              const payload = { ...data, cantidad: Number(data.cantidad || 1), fecha_adquisicion: data.fecha_adquisicion || null };
              if (edit) await herramientasApi.update(edit.id_herramienta, payload);
              else await herramientasApi.create(payload);
              setOpen(false);
              await load();
              toast.success('Herramienta guardada');
            } catch (err) {
              toast.error(getErrorMsg(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          {[
            ['codigo', 'Código *', 60],
            ['nombre', 'Nombre *', 150],
            ['categoria', 'Categoría', 80],
            ['marca', 'Marca', 100],
            ['numero_serie', 'Número de serie', 100],
            ['ubicacion', 'Ubicación', 150],
          ].map(([key, label, max]) => (
            <label key={key} className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
              <span className="mb-1 block">{label}</span>
              <input
                name={String(key)}
                className="gm-input-d block w-full"
                required={key === 'codigo' || key === 'nombre'}
                maxLength={Number(max)}
                defaultValue={String(edit?.[key as keyof Herramienta] ?? (key === 'categoria' ? 'GENERAL' : ''))}
              />
            </label>
          ))}
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span className="mb-1 block">Cantidad</span>
            <input
              type="number"
              name="cantidad"
              min={1}
              step={1}
              required
              className="gm-input-d block w-full"
              defaultValue={edit?.cantidad ?? 1}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span className="mb-1 block">Estado</span>
            <select
              name="estado"
              className="gm-select-d block w-full"
              defaultValue={edit?.estado ?? 'OPERATIVA'}
            >
              {(['OPERATIVA', 'EN_MANTENIMIENTO', 'DANADA', 'BAJA'] as const).map((v) => (
                <option key={v} value={v}>
                  {estados[v]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span className="mb-1 block">Fecha de adquisición</span>
            <input
              type="date"
              name="fecha_adquisicion"
              className="gm-input-d block w-full"
              defaultValue={edit?.fecha_adquisicion ?? ''}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span className="mb-1 block">Observaciones</span>
            <textarea
              name="observaciones"
              maxLength={1500}
              className="gm-input-d block w-full h-20 py-2"
              defaultValue={edit?.observaciones ?? ''}
            />
          </label>
        </form>
      </Modal>
    </div>
  );
}
