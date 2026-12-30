import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { matchesSearch } from '../src/lib/search.ts';
import { extractCedula, extractPhone } from '../src/lib/utils.ts';

const readSrc = (relPath) => readFileSync(resolve(process.cwd(), relPath), 'utf8');

test('ClientesPage: filtra roles activos, restringe nombre_usuario a admin, protege sugerirUsuario y actualiza regs al renombrar', () => {
  const src = readSrc('src/pages/clientes/ClientesPage.tsx');

  // getRolName debe considerar estado === 1 || estado === undefined
  const getRolBlock = src.slice(src.indexOf('function getRolName'), src.indexOf('/* ═══ COMPONENTES PEQUEÑOS'));
  assert.match(getRolBlock, /role\.estado === 1 \|\| role\.estado === undefined/);

  // useEffect de sugerirUsuario usa flag cancelled para evitar carreras
  const sugStart = src.indexOf('authApi.sugerirUsuario');
  const sugBlock = src.slice(sugStart - 400, sugStart + 420);
  assert.match(sugBlock, /let cancelled = false;/);
  assert.match(sugBlock, /if \(!cancelled && data\?\.nombre_usuario\)/);
  assert.match(sugBlock, /cancelled = true;/);

  // regsOf agrupa por id_cliente con fallback a nombre_cliente
  assert.match(src, /r\.id_cliente != null\s*\?\s*r\.id_cliente === client\.id_usuario\s*:\s*r\.nombre_cliente === client\.nombre_completo/);

  // En handleSaveClient: nombre_usuario solo dentro de if (isAdmin) y sincroniza regs si cambia nombre_completo
  const saveStart = src.indexOf('const handleSaveClient');
  const saveEnd = src.indexOf('const handleCreateClient');
  const saveBlock = src.slice(saveStart, saveEnd);
  assert.doesNotMatch(
    saveBlock,
    /const payload:\s*Record<string,\s*unknown>\s*=\s*\{[^}]*nombre_usuario:/s,
    'nombre_usuario no debe enviarse incondicionalmente en el payload base',
  );
  assert.match(saveBlock, /if\s*\(isAdmin\)\s*\{[\s\S]*payload\.nombre_usuario\s*=\s*editForm\.nombre_usuario\.trim\(\)/);
  assert.match(saveBlock, /if \(selected\.nombre_completo !== updated\.nombre_completo\)[\s\S]*setRegs\(/);

  // Input de nombre_usuario deshabilitado para no-admin
  assert.match(src, /label=\{isAdmin \? 'Usuario único \*' : 'Usuario único \(solo administrador\)'\}/);
  assert.match(src, /value=\{editForm\.nombre_usuario\}[\s\S]{0,120}disabled=\{!isAdmin\}/);

  // Modales con dismissible durante guardado
  assert.match(src, /dismissible=\{!ofertaLoading\}/);
  assert.match(src, /dismissible=\{!editSaving\}/);
  assert.match(src, /dismissible=\{!createSaving\}/);

  // Botones internos del modal ofertaOpen con type="button"
  const ofertaStart = src.indexOf('open={ofertaOpen}');
  const ofertaEnd = src.indexOf('open={editOpen}');
  const ofertaBlock = src.slice(ofertaStart, ofertaEnd);
  const rawButtons = ofertaBlock.match(/<button\b[^>]*>/g) ?? [];
  assert.ok(rawButtons.length >= 3, 'Debe haber al menos 3 botones de filtro en el modal de ofertas');
  for (const tag of rawButtons) {
    assert.match(tag, /type="button"/, `Botón sin type="button" en modal de ofertas: ${tag}`);
  }
});

test('CombustiblePage: solo admin edita precios con draft, valida addLog y usa matchesSearch con buen contraste', () => {
  const src = readSrc('src/pages/combustible/CombustiblePage.tsx');

  // Solo extra y super en panel de precios editables con borrador separado (preciosDraft)
  assert.match(src, /COMBUSTIBLES_EDITABLES\s*=\s*COMBUSTIBLES\.filter\([^)]*'extra'[^)]*'super'/);
  assert.match(src, /const \[preciosDraft,\s*setPreciosDraft\] = useState/);
  assert.match(src, /\{isAdmin && \(\s*<div className="mt-3">\s*<button[\s\S]*?Modificar precios/);
  assert.match(src, /\{COMBUSTIBLES_EDITABLES\.map\(/);
  assert.match(src, /onChange=\{e => setPreciosDraft\(/);

  // addLog tiene guard saving, valida galones > 0 y costoFinal >= 0, y nunca envía km_actual: 0 cuando queda vacío
  const addLogBlock = src.slice(src.indexOf('const addLog = async'), src.indexOf('/* ── Datos filtrados ── */'));
  assert.match(addLogBlock, /if \(saving\) return;/);
  assert.match(addLogBlock, /if \(!Number\.isFinite\(galones\) \|\| galones <= 0\)/);
  assert.match(addLogBlock, /if \(!Number\.isFinite\(costoFinal\) \|\| costoFinal < 0\)/);
  assert.doesNotMatch(addLogBlock, /km_actual:\s*kmActual\s*\?\?\s*0/);
  assert.match(addLogBlock, /const kmActualPayload\s*=\s*kmActualIngresado\s*\?\?\s*kmAnterior/);
  assert.match(addLogBlock, /km_actual:\s*kmActualPayload/);

  // Modal registrar carga protegido durante saving
  assert.match(src, /dismissible=\{!saving\}/);

  // Búsqueda con matchesSearch + botón limpiar + texto corregido
  assert.match(src, /import \{[^}]*\bmatchesSearch\b[^}]*\} from '\.\.\/\.\.\/lib\/search'/);
  assert.match(src, /matchesSearch\(adminSearch,\s*\[r\.owner\.nombre,\s*r\.owner\.correo,\s*r\.placa\]\)/);
  assert.match(src, /onClick=\{\(\) => setAdminSearch\(''\)\}/);
  assert.doesNotMatch(src, /Todas los carros/);
  assert.match(src, /<option value="">Todos los carros<\/option>/);

  // Botones eliminar con type="button" y aria-label
  const removeButtons = src.match(/<button\b[^\n]*removeLog\([^)]+\)[^\n]*>/g) ?? [];
  assert.equal(removeButtons.length, 2, 'Deben existir 2 botones de eliminar carga (tabla admin y tabla general)');
  for (const tag of removeButtons) {
    assert.match(tag, /type="button"/);
    assert.match(tag, /aria-label="Eliminar carga"/);
  }

  // Contraste claro/oscuro en celdas numéricas
  assert.doesNotMatch(src, /className="text-right text-(?:blue|emerald|yellow)-400 font-bold"/);

  // Verificación funcional de matchesSearch para combustible (tildes, placas sin guion y correo)
  assert.equal(matchesSearch('pba1234', ['María José', 'maria@demo.ec', 'PBA-1234']), true);
  assert.equal(matchesSearch('maria jose', ['María José', 'maria@demo.ec', 'PBA-1234']), true);
  assert.equal(matchesSearch('otro@demo.ec', ['María José', 'maria@demo.ec', 'PBA-1234']), false);
});

test('ProfilesPage: prioridad de roles, sugerirUsuario cancelable, modales dismissible, detalle y limpiar filtros', () => {
  const src = readSrc('src/pages/profiles/ProfilesPage.tsx');

  // getRolName prioriza ADMIN > MECANICO > CLIENTE sobre roles activos
  const rolBlock = src.slice(src.indexOf('function getRolName'), src.indexOf('/* ── Módulos configurables'));
  assert.match(rolBlock, /if \(activeNames\.includes\("ADMIN"\)\) return "ADMIN";/);
  assert.match(rolBlock, /if \(activeNames\.includes\("MECANICO"\)\) return "MECANICO";/);
  assert.match(rolBlock, /if \(activeNames\.includes\("CLIENTE"\)\) return "CLIENTE";/);

  // useEffect de sugerirUsuario con flag cancelled
  const sugStart = src.indexOf('authApi.sugerirUsuario');
  const sugBlock = src.slice(sugStart - 400, sugStart + 420);
  assert.match(sugBlock, /let cancelled = false;/);
  assert.match(sugBlock, /if \(!cancelled && data\?\.nombre_usuario\)/);
  assert.match(sugBlock, /cancelled = true;/);

  // Modales con dismissible durante operaciones en curso
  assert.match(src, /open=\{!!roleModal\}[\s\S]{0,160}dismissible=\{!saving\}/);
  assert.match(src, /open=\{addModal\}[\s\S]{0,180}dismissible=\{!saving\}/);
  assert.match(src, /open=\{!!editUserTarget\}[\s\S]{0,160}dismissible=\{!editUserSaving\}/);
  assert.match(src, /open=\{!!deleteTarget\}[\s\S]{0,160}dismissible=\{!deleting\}/);
  assert.match(src, /open=\{!!resetTarget\}[\s\S]{0,180}dismissible=\{!resetting\}/);

  // Detalle del usuario (viewClient) lee primero cedula y telefono directos con fallback a extractCedula/extractPhone
  const viewStart = src.indexOf('{viewClient && (() => {');
  const viewBlock = src.slice(viewStart, viewStart + 400);
  assert.match(viewBlock, /viewClient\.cedula\s*\|\|\s*extractCedula\(viewClient\.descripcion\)/);
  assert.match(viewBlock, /viewClient\.telefono\s*\|\|\s*extractPhone\(viewClient\.descripcion\)/);

  // Verificación funcional de extractCedula y extractPhone como fallback
  assert.equal(extractCedula('CEDULA: 0102030405 | TELEFONO: 0991234567'), '0102030405');
  assert.equal(extractPhone('CEDULA: 0102030405 | TELEFONO: 0991234567'), '0991234567');

  // hasActiveFilters cubre search, searchEmail y estadoFiltro !== "TODOS" (y hasEffectiveFilters exige mínimo 3 chars para "Sin coincidencias")
  assert.match(src, /const hasActiveFilters = Boolean\(search\.trim\(\) \|\| searchEmail\.trim\(\) \|\| estadoFiltro !== "TODOS"\)/);
  assert.match(src, /const hasEffectiveFilters = Boolean\(hasMinSearch\(search\) \|\| hasMinSearch\(searchEmail\) \|\| estadoFiltro !== "TODOS"\)/);
  assert.match(src, /onClick=\{\(\) => \{ setSearch\(""\); setSearchEmail\(""\); setEstadoFiltro\("TODOS"\); \}\}/);
  assert.match(src, /\{hasEffectiveFilters \? "Sin coincidencias"/);

  // onAddUser reinicia addUserManualUsername
  const onAddStart = src.indexOf('const onAddUser = async');
  const onAddEnd = src.indexOf('const activeTab_');
  const onAddBlock = src.slice(onAddStart, onAddEnd);
  assert.match(onAddBlock, /setAddUserManualUsername\(false\)/);
});

test('PersonalPage: horario vía API, asistencia sin horas en FALTA/PERMISO/DESCANSO, select value="", modales y contraste', () => {
  const src = readSrc('src/pages/personal/PersonalPage.tsx');

  const editorStart = src.indexOf('const abrirEditorHorario = async');
  const editorEnd = src.indexOf('const guardarHorario = async');
  const editorBlock = src.slice(editorStart, editorEnd);
  assert.match(editorBlock, /await personalApi\.horarios\(idUsuario\)/);

  // guardarAsistencia solo envía hora_entrada/hora_salida/minutos_descanso cuando es PRESENTE o TARDANZA
  const asistStart = src.indexOf('const guardarAsistencia = async');
  const asistEnd = src.indexOf('const exportarDesempenoExcel');
  const asistBlock = src.slice(asistStart, asistEnd);
  assert.match(asistBlock, /const requiereHorario = asistForm\.estado === 'PRESENTE' \|\| asistForm\.estado === 'TARDANZA';/);
  assert.match(asistBlock, /const horaEntradaPayload = requiereHorario \? asistForm\.hora_entrada : undefined;/);
  assert.match(asistBlock, /const horaSalidaPayload = requiereHorario \? asistForm\.hora_salida : undefined;/);
  assert.match(asistBlock, /const minutosDescansoPayload = requiereHorario \? Number\(asistForm\.minutos_descanso\) : 0;/);

  // Modales con dismissible
  assert.match(src, /dismissible=\{!savingHorario\}/);
  assert.match(src, /dismissible=\{!savingAsist\}/);

  // Contraste: no deben quedar clases -400 sin variante clara en KPIs/tablas
  assert.doesNotMatch(src, /text-2xl font-black text-(?:emerald|blue|amber|purple)-400"/);
  assert.doesNotMatch(src, /className="font-black text-emerald-400"/);

  // Opción vacía del select required en asistencia usa value="" y no value={0}
  const modalStart = src.indexOf('Registrar asistencia diaria');
  const modalBlock = src.slice(modalStart);
  assert.match(modalBlock, /<option value="">Seleccionar…<\/option>/);
  assert.doesNotMatch(modalBlock, /<option value=\{0\}>/);
});

test('CarrosPage y CarroPerfilPage: filtro de propietario preserva selección, anti-doble delete y inputs numéricos en string', () => {
  const carrosSrc = readSrc('src/pages/carros/CarrosPage.tsx');
  const perfilSrc = readSrc('src/pages/carros/CarroPerfilPage.tsx');

  for (const [path, src] of [
    ['src/pages/carros/CarrosPage.tsx', carrosSrc],
    ['src/pages/carros/CarroPerfilPage.tsx', perfilSrc],
  ]) {
    assert.match(src, /function esPropietarioElegible\(/, `${path} debe definir esPropietarioElegible`);
    assert.match(src, /if \(currentUserId != null && u\.id_usuario === currentUserId\) return false;/, `${path} debe excluir al usuario actual cuando !isAdmin`);
    assert.match(src, /activeRoleNames\.includes\('ADMIN'\) \|\| activeRoleNames\.includes\('MECANICO'\)/, `${path} debe excluir ADMIN y MECANICO activos`);
    assert.match(src, /return activeRoleNames\.includes\('CLIENTE'\);/, `${path} debe requerir rol activo CLIENTE`);
    assert.match(src, /if \(!esPropietarioElegible\(u, isAdmin, me\?\.id_usuario\)\) return false;/, `${path} debe aplicar esPropietarioElegible en el filtro del select`);
  }

  // CarrosPage: preserva watchedOwnerId en filtro y protege confirmDelete con deleting
  assert.match(carrosSrc, /const watchedOwnerId = Number\(watch\('id_usuario'\) \?\? 0\);/);
  assert.match(carrosSrc, /u\.id_usuario === watchedOwnerId \|\|/);
  assert.match(carrosSrc, /if \(!deleteTarget \|\| deleting\) return;/);
  assert.match(carrosSrc, /dismissible=\{!deleting\}/);
  assert.match(carrosSrc, /loading=\{deleting\}/);

  // CarroPerfilPage: preserva editForm.id_usuario, anio/kilometraje como string y useEffect cancelable con reset
  assert.match(perfilSrc, /u\.id_usuario === editForm\.id_usuario \|\|/);
  assert.match(perfilSrc, /anio: String\(new Date\(\)\.getFullYear\(\)\)/);
  assert.match(perfilSrc, /kilometraje: '0'/);
  assert.match(perfilSrc, /let cancelled = false;[\s\S]{0,180}setLoading\(true\);[\s\S]{0,80}setError\(''\);/);
  assert.match(perfilSrc, /return \(\) => \{ cancelled = true; \};/);
  assert.match(perfilSrc, /dismissible=\{!editSaving\}/);
});

test('EstadoMantenimiento y CarroPerfilPage: canEdit controla aceite y ModalRegistroAceite evita doble envío/cierre', () => {
  const estadoSrc = readSrc('src/components/mantenimiento/EstadoMantenimiento.tsx');
  const perfilSrc = readSrc('src/pages/carros/CarroPerfilPage.tsx');

  // ModalRegistroAceite con guard saving y dismissible
  assert.match(estadoSrc, /const handleSubmit = async \(e: React\.FormEvent\) => \{\s*e\.preventDefault\(\);\s*if \(saving\) return;/);
  assert.match(estadoSrc, /dismissible=\{!saving\}/);

  // EstadoCarroLive soporta prop opcional canEdit y mantiene retrocompatibilidad cuando se omite
  assert.match(estadoSrc, /canEdit\?: boolean;/);
  assert.match(estadoSrc, /const isStaff = isAdmin \|\| isMecanico;/);
  assert.match(estadoSrc, /const canService = isStaff && \(canEdit \?\? true\);/);
  assert.match(estadoSrc, /\) : isStaff \? \(/);

  // CarroPerfilPage pasa canEdit según rol y existencia de órdenes visibles/asignadas
  assert.match(perfilSrc, /<EstadoCarroLive[\s\S]*?canEdit=\{isAdmin \|\| \(isMecanico && servicios\.length > 0\)\}/);
});

test('PuntosPage: cliente no llama usuariosApi.list(), staff filtra clientes reales, hero adapta modo claro y protege no-negativos', () => {
  const src = readSrc('src/pages/puntos/PuntosPage.tsx');

  // Cliente no llama usuariosApi.list()
  assert.match(src, /isStaff \? usuariosApi\.list\(\) : Promise\.resolve\(\{ data: user \? \[user\] : \[\]/);

  // Staff filtra clientes reales
  assert.match(src, /function esUsuarioCliente\(/);
  assert.match(src, /const clienteUsers = isStaff\s*\?\s*users\.filter\(esUsuarioCliente\)/);

  // Protege disponibles y cashback con Math.max(0, ...)
  assert.match(src, /const disponibles = Math\.max\(0,\s*\(selected\?\.totales \?\? 0\) - \(selected\?\.canjeados \?\? 0\)\);/);
  assert.match(src, /const cashback\s*=\s*Math\.max\(0,\s*Math\.floor\(disponibles \/ 100\) \* 5\);/);

  // Contraste hero en modo claro con useTheme
  assert.match(src, /import \{ useTheme \} from '\.\.\/\.\.\/lib\/theme'/);
  assert.match(src, /background:\s*isDark\s*\?\s*`linear-gradient\(135deg, #17171E[\s\S]*?:\s*`linear-gradient\(135deg, #FFFFFF/);

  // Botones de selector de cliente y tabs con type="button"
  const selectorStart = src.indexOf('Selector de usuario');
  const tabsEnd = src.indexOf('Tab: Resumen');
  const controlsBlock = src.slice(selectorStart, tabsEnd);
  const buttons = controlsBlock.match(/<button\b[^>]*>/g) ?? [];
  assert.ok(buttons.length >= 5, 'Debe incluir botón del selector y los 4 tabs');
  for (const tag of buttons) {
    assert.match(tag, /type="button"/, `Botón sin type="button" en PuntosPage: ${tag}`);
  }
});

test('Regla global de mínimo 3 caracteres: SearchMinHint y hasMinSearch integrados en las barras de búsqueda y autocompletados', () => {
  const specs = [
    ['src/pages/records/RecordsPage.tsx', ['query={search}', 'query={plateQuery}', 'query={q}']],
    ['src/pages/alertas/AlertasPage.tsx', ['query={search}']],
    ['src/pages/carros/CarrosPage.tsx', ['query={search}', 'query={ownerQuery}']],
    ['src/pages/carros/CarroPerfilPage.tsx', ['query={ownerQuery}']],
    ['src/pages/clientes/ClientesPage.tsx', ['query={search}']],
    ['src/pages/combustible/CombustiblePage.tsx', ['query={adminSearch}']],
    ['src/pages/contabilidad/ContabilidadPage.tsx', ['query={form.empSearch}']],
    ['src/pages/diagnostico/DiagnosticoPage.tsx', ['query={busqueda}']],
    ['src/pages/herramientas/HerramientasPage.tsx', ['query={search}']],
    ['src/pages/pagos/PagosPage.tsx', ['query={search}']],
    ['src/pages/portal/PortalClientePage.tsx', ['query={filterPlaca}']],
    ['src/pages/profiles/ProfilesPage.tsx', ['query={search}', 'query={searchEmail}']],
    ['src/pages/proveedores/ProveedoresPage.tsx', ['query={search}', 'query={productSearch}']],
    ['src/components/registros/FacturaEditor.tsx', ['query={prodQuery}']],
  ];

  for (const [relPath, hints] of specs) {
    const src = readSrc(relPath);
    assert.match(src, /SearchMinHint/, `${relPath} debe importar y usar SearchMinHint`);
    assert.match(src, /hasMinSearch/, `${relPath} debe usar hasMinSearch`);
    for (const hint of hints) {
      assert.ok(src.includes(`<SearchMinHint ${hint}`), `${relPath} debe renderizar <SearchMinHint ${hint} />`);
    }
  }

  // RecordsPage: plateMatches y aviso "placa no encontrada" requieren hasMinSearch(plateQuery)
  const recordsSrc = readSrc('src/pages/records/RecordsPage.tsx');
  assert.match(recordsSrc, /const plateSearchActive = hasMinSearch\(plateQuery\);/);
  assert.match(recordsSrc, /const plateMatches = plateSearchActive\s*\?/);
  assert.match(recordsSrc, /\{plateSearchActive && \(/);
  assert.doesNotMatch(recordsSrc, /plateQuery\.trim\(\)\.length >= 2/);

  // DiagnosticoPage: autocompletado de vehículo requiere hasMinSearch(busqueda)
  const diagSrc = readSrc('src/pages/diagnostico/DiagnosticoPage.tsx');
  assert.match(diagSrc, /const busquedaActiva = hasMinSearch\(busqueda\);/);
  assert.match(diagSrc, /\{busquedaActiva && \(/);
  assert.doesNotMatch(diagSrc, /busqueda\.length >= 2/);

  // FacturaEditor: filtrado de repuestos exige hasMinSearch(prodQuery)
  const facSrc = readSrc('src/components/registros/FacturaEditor.tsx');
  assert.match(facSrc, /const searchActive = hasMinSearch\(prodQuery\);/);
});
