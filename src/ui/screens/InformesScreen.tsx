import React, { useState, useEffect, useMemo } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import {
  ConsolidadorPdfEngine,
  TipoEnsayoInforme,
  EnsayoFiltrado,
} from '../../core/export/ConsolidadorPdfEngine';
import { formatearFechaDMY, formatearFechaHoraDMY } from '../../core/utils/dateFormatter';
import {
  GoogleAutocompleteInput,
  AutocompleteSuggestion,
} from '../components/GoogleAutocompleteInput';
import {
  FileText,
  FileDown,
  Calendar,
  Layers,
  CheckCircle2,
  FileSpreadsheet,
  AlertCircle,
  CheckSquare,
  Square,
  Droplets,
  BarChart3,
  Building2,
  Compass,
  BookOpen,
  Users,
  FlaskConical,
  Loader2,
} from 'lucide-react';

type QuickRangeId = 'hoy' | '7d' | '30d' | 'mes' | 'todo';

function calcularRangoPreset(preset: QuickRangeId): { inicio: string; fin: string } {
  const hoy = new Date();
  const hoyYMD = hoy.toISOString().split('T')[0];

  if (preset === 'todo') {
    return { inicio: '2020-01-01', fin: hoyYMD };
  }
  if (preset === 'mes') {
    const primerDiaMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    return { inicio: primerDiaMes.toISOString().split('T')[0], fin: hoyYMD };
  }
  const diasAtras = preset === 'hoy' ? 0 : preset === '7d' ? 7 : 30;
  const d = new Date(hoy);
  d.setDate(d.getDate() - diasAtras);
  return { inicio: d.toISOString().split('T')[0], fin: hoyYMD };
}

export const InformesScreen: React.FC = () => {
  // Selector de tipo de ensayo
  const [tipoEnsayo, setTipoEnsayo] = useDraftState<TipoEnsayoInforme>('informes:tipoEnsayo', 'todos');
  const [clienteFiltro, setClienteFiltro] = useDraftState<string>('informes:clienteFiltro', '');
  const [busquedaCliente, setBusquedaCliente] = useDraftState<string>('informes:busquedaCliente', '');
  const [clientesDisponibles, setClientesDisponibles] = useState<string[]>([]);

  // Rango de fechas: por defecto los últimos 30 días hasta hoy
  const hoyStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const hace30DiasStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  }, []);

  const [fechaInicio, setFechaInicio] = useDraftState<string>('informes:fechaInicio', hace30DiasStr);
  const [fechaFin, setFechaFin] = useDraftState<string>('informes:fechaFin', hoyStr);
  const [activeQuickRange, setActiveQuickRange] = useDraftState<QuickRangeId | null>(
    'informes:activeQuickRange',
    '30d'
  );

  // Lista de ensayos encontrados y estado de selección
  const [ensayos, setEnsayos] = useState<EnsayoFiltrado[]>([]);
  const [generandoPdf, setGenerandoPdf] = useState<boolean>(false);
  const [exportandoIndividualId, setExportandoIndividualId] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [mensajeError, setMensajeError] = useState<string | null>(null);

  // Normalizar drafts antiguos de 'compresion' / 'roturas' al filtro unificado 'probetas_cilindros'
  useEffect(() => {
    if (tipoEnsayo === 'compresion' || tipoEnsayo === 'roturas') {
      setTipoEnsayo('probetas_cilindros');
    }
  }, [tipoEnsayo]);

  const [sugerenciasPeriodo, setSugerenciasPeriodo] = useState<AutocompleteSuggestion[]>([]);

  // Cargar clientes, sugerencias y ensayos cuando cambian los filtros o el historial
  const actualizarEnsayos = () => {
    const clientes = ConsolidadorPdfEngine.obtenerClientesDisponibles();
    setClientesDisponibles(clientes);
    if (!fechaInicio || !fechaFin) return;

    const sugsPeriodo = ConsolidadorPdfEngine.obtenerSugerenciasAutocomplete(
      tipoEnsayo,
      fechaInicio,
      fechaFin
    );
    const clientesEnPeriodo = new Set(
      sugsPeriodo.filter((s) => s.tipo === 'Cliente').map((s) => s.id)
    );
    const clientesExtra: AutocompleteSuggestion[] = clientes
      .filter((cli) => !clientesEnPeriodo.has(`cli_${cli.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,;:]+/g, ' ').trim().toLowerCase().replace(/\s+/g, ' ')}`))
      .map((cli) => ({
        id: `cli_all_${cli}`,
        value: cli,
        label: cli,
        tipo: 'Cliente',
      }));

    setSugerenciasPeriodo([...sugsPeriodo, ...clientesExtra]);

    const items = ConsolidadorPdfEngine.obtenerEnsayosEnRango(
      tipoEnsayo,
      fechaInicio,
      fechaFin,
      clienteFiltro,
      busquedaCliente
    );
    setEnsayos(items);
  };

  useEffect(() => {
    actualizarEnsayos();
  }, [tipoEnsayo, fechaInicio, fechaFin, clienteFiltro, busquedaCliente]);

  useEffect(() => {
    const onHistoryChange = () => actualizarEnsayos();
    window.addEventListener('civillab_history_updated', onHistoryChange);
    window.addEventListener('storage', onHistoryChange);
    return () => {
      window.removeEventListener('civillab_history_updated', onHistoryChange);
      window.removeEventListener('storage', onHistoryChange);
    };
  }, [tipoEnsayo, fechaInicio, fechaFin, clienteFiltro, busquedaCliente]);

  const sugerenciasAutocomplete = useMemo<AutocompleteSuggestion[]>(() => {
    // Si el input está vacío, mostrar los clientes registrados reales (luego el usuario puede escribir para ver obras y códigos también)
    if (!busquedaCliente.trim()) {
      const clientes = sugerenciasPeriodo.filter((s) => s.tipo === 'Cliente');
      return clientes.length > 0
        ? clientes
        : clientesDisponibles.map((c) => ({
            id: `cli_${c}`,
            value: c,
            label: c,
            tipo: 'Cliente',
          }));
    }
    return sugerenciasPeriodo;
  }, [sugerenciasPeriodo, clientesDisponibles, busquedaCliente]);

  // Selección individual
  const toggleSeleccionEnsayo = (id: string) => {
    setEnsayos((prev) =>
      prev.map((e) => (e.id === id ? { ...e, incluirEnConsolidado: !e.incluirEnConsolidado } : e))
    );
  };

  // Seleccionar / Deseleccionar todos
  const toggleSeleccionarTodos = (valor: boolean) => {
    setEnsayos((prev) => prev.map((e) => ({ ...e, incluirEnConsolidado: valor })));
  };

  const ensayosSeleccionados = useMemo(() => {
    return ensayos.filter((e) => e.incluirEnConsolidado);
  }, [ensayos]);

  // Desactivar resaltado de rango rápido si las fechas manuales dejan de coincidir
  useEffect(() => {
    if (!activeQuickRange) return;
    const rango = calcularRangoPreset(activeQuickRange);
    if (fechaInicio !== rango.inicio || fechaFin !== rango.fin) {
      setActiveQuickRange(null);
    }
  }, [fechaInicio, fechaFin, activeQuickRange]);

  // Presets rápidos de fechas
  const aplicarPreset = (preset: QuickRangeId) => {
    const rango = calcularRangoPreset(preset);
    setFechaInicio(rango.inicio);
    setFechaFin(rango.fin);
    setActiveQuickRange(preset);
  };

  const handleFechaInicioManual = (val: string) => {
    setFechaInicio(val);
    if (activeQuickRange) {
      const rango = calcularRangoPreset(activeQuickRange);
      if (val !== rango.inicio || fechaFin !== rango.fin) {
        setActiveQuickRange(null);
      }
    }
  };

  const handleFechaFinManual = (val: string) => {
    setFechaFin(val);
    if (activeQuickRange) {
      const rango = calcularRangoPreset(activeQuickRange);
      if (fechaInicio !== rango.inicio || val !== rango.fin) {
        setActiveQuickRange(null);
      }
    }
  };

  // Generar y descargar PDF Consolidado
  const handleGenerarPdf = async () => {
    if (ensayosSeleccionados.length === 0) {
      setMensajeError('Debe tener al menos un ensayo seleccionado para generar el informe consolidado.');
      setTimeout(() => setMensajeError(null), 4500);
      return;
    }

    setMensajeError(null);
    setGenerandoPdf(true);
    try {
      await ConsolidadorPdfEngine.generarPdfConsolidado(
        ensayosSeleccionados,
        tipoEnsayo,
        fechaInicio,
        fechaFin,
        clienteFiltro
      );
      setMensajeExito(
        `¡Informe consolidado generado exitosamente con ${ensayosSeleccionados.length} registros!`
      );
      setTimeout(() => setMensajeExito(null), 4000);
    } catch (err) {
      console.error('Error al generar PDF consolidado:', err);
      setMensajeError('Hubo un error al generar el PDF. Por favor verifique los registros.');
      setTimeout(() => setMensajeError(null), 5000);
    } finally {
      setGenerandoPdf(false);
    }
  };

  const handleExportarCsv = () => {
    if (ensayosSeleccionados.length === 0) {
      setMensajeError('Debe tener al menos un ensayo seleccionado.');
      setTimeout(() => setMensajeError(null), 4500);
      return;
    }
    setMensajeError(null);
    ConsolidadorPdfEngine.exportarCsvConsolidado(
      ensayosSeleccionados,
      tipoEnsayo,
      fechaInicio,
      fechaFin,
      clienteFiltro
    );
  };

  const handleDescargarIndividual = async (e: React.MouseEvent, ensayo: EnsayoFiltrado) => {
    e.stopPropagation();
    if (exportandoIndividualId) return;
    setMensajeError(null);
    setExportandoIndividualId(ensayo.id);
    try {
      await ConsolidadorPdfEngine.exportarEnsayoIndividual(ensayo);
      setMensajeExito(`PDF individual de ${ensayo.codigoMuestra} generado.`);
      setTimeout(() => setMensajeExito(null), 3500);
    } catch (err) {
      console.error('Error exportando ensayo individual:', err);
      setMensajeError(`No se pudo exportar el ensayo ${ensayo.codigoMuestra}.`);
      setTimeout(() => setMensajeError(null), 4500);
    } finally {
      setExportandoIndividualId(null);
    }
  };

  const tiposOpciones: { id: TipoEnsayoInforme; label: string; norma: string; icon: any }[] = [
    { id: 'todos', label: 'Todos', norma: 'Dossier Integral', icon: BookOpen },
    { id: 'humedad', label: 'Humedad', norma: 'ASTM D2216', icon: Droplets },
    { id: 'dosificacion', label: 'Dosificación', norma: 'ACI 211.1', icon: Layers },
    { id: 'abrams', label: 'Cono de Abrams', norma: 'ASTM C143', icon: Compass },
    { id: 'probetas_cilindros', label: 'Probetas / Cilindros', norma: 'ASTM C31 / C39', icon: Building2 },
    { id: 'granulometria', label: 'Granulometría', norma: 'ASTM C136', icon: BarChart3 },
    { id: 'absorcion', label: 'Absorción', norma: 'ASTM C127 / C128', icon: FlaskConical },
  ];

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs">
            <FileText className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center space-x-2">
              <span>CivilLab JF: Dossier e Informes Consolidados</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-bold border border-emerald-200">
                Multi-Página Continuo
              </span>
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              CivilLab JF • Hormiloja • Ing. Juan F. Carrera • Trazabilidad cronológica por cliente
            </p>
          </div>
        </div>

      </div>

      {mensajeExito && (
        <div className="p-3.5 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
          <span>{mensajeExito}</span>
        </div>
      )}

      {mensajeError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center space-x-2 shadow-xs">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{mensajeError}</span>
        </div>
      )}

      {/* PANEL DE CONFIGURACIÓN DEL INFORME CONSOLIDADO */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        {/* 1. Selección de Tipo de Ensayo */}
        <div>
          <label className="block text-xs font-bold text-slate-800 mb-2 uppercase tracking-wider flex items-center space-x-1.5">
            <Layers className="w-4 h-4 text-orange-600" />
            <span>1. Seleccionar Tipo de Ensayo</span>
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {tiposOpciones.map((op) => {
              const Icon = op.icon;
              const isSelected = tipoEnsayo === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => setTipoEnsayo(op.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-emerald-500/50'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  <div className="flex items-center space-x-1.5 mb-1">
                    <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-emerald-400' : 'text-slate-500'}`} />
                    <span className="text-xs font-bold truncate">{op.label}</span>
                  </div>
                  <div className={`text-[10px] font-mono truncate ${isSelected ? 'text-emerald-300' : 'text-slate-400'}`}>
                    {op.norma}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Filtro unificado de Cliente / Obra / Código (Autocompletado estilo Google) */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-1.5">
            <Users className="w-4 h-4 text-orange-600" />
            <span>2. Filtrar por Cliente / Constructora ({clientesDisponibles.length} registrados)</span>
          </label>
          <GoogleAutocompleteInput
            value={busquedaCliente}
            onChange={(val) => {
              setBusquedaCliente(val);
              if (clienteFiltro && val !== clienteFiltro) {
                setClienteFiltro('');
              }
            }}
            onSelectSuggestion={(sug) => {
              if (sug.isDefaultAllOption) {
                setClienteFiltro('');
                setBusquedaCliente('');
              } else if (sug.tipo === 'Cliente') {
                setClienteFiltro(sug.value);
                setBusquedaCliente(sug.value);
              } else {
                setClienteFiltro('');
                setBusquedaCliente(sug.value);
              }
            }}
            onClear={() => {
              setClienteFiltro('');
              setBusquedaCliente('');
            }}
            allOption={{
              id: '__todos_los_clientes__',
              value: '',
              label: 'Todos los clientes',
              count: clientesDisponibles.length,
              countSuffix: clientesDisponibles.length === 1 ? 'registrado' : 'registrados',
              isDefaultAllOption: true,
            }}
            activeSelectedValue={clienteFiltro}
            suggestions={sugerenciasAutocomplete}
            placeholder="Todos los clientes — escribe para buscar cliente, obra o código..."
            inputClassName="w-full pl-9 pr-9 py-2.5 bg-slate-50 border-2 border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white shadow-2xs"
            accentHighlightClassName="bg-orange-50 text-orange-950"
            emptyMessage="No hay clientes, obras ni códigos que coincidan con la búsqueda."
          />
          {(clienteFiltro || busquedaCliente.trim()) && (
            <div className="flex items-center justify-between text-[11px] text-slate-600 bg-orange-50/70 border border-orange-200 rounded-lg px-3 py-1.5">
              <span>
                Filtro activo:{' '}
                <strong className="text-orange-900">
                  {clienteFiltro || `Búsqueda: "${busquedaCliente.trim()}"`}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setClienteFiltro('');
                  setBusquedaCliente('');
                }}
                className="text-orange-800 font-bold hover:underline cursor-pointer"
              >
                Limpiar filtro
              </button>
            </div>
          )}
        </div>

        {/* 3. Rango de Fechas */}
        <div className="pt-2 border-t border-slate-100">
          <label className="block text-xs font-bold text-slate-800 mb-2 uppercase tracking-wider flex items-center space-x-1.5">
            <Calendar className="w-4 h-4 text-orange-600" />
            <span>3. Rango de Fechas del Informe</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-2.5">
            <div>
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                Fecha Inicio (Día/Mes/Año) <span className="text-rose-500">*</span>
              </span>
              <input
                type="date"
                value={fechaInicio}
                onChange={(e) => handleFechaInicioManual(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border-2 border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white"
              />
              <span className="text-[11px] text-slate-500 font-mono mt-0.5 block">
                Seleccionado: <strong className="text-slate-800">{formatearFechaDMY(new Date(fechaInicio + 'T12:00:00'))}</strong>
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                Fecha Fin (Día/Mes/Año) <span className="text-rose-500">*</span>
              </span>
              <input
                type="date"
                value={fechaFin}
                onChange={(e) => handleFechaFinManual(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border-2 border-slate-300 rounded-lg text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white"
              />
              <span className="text-[11px] text-slate-500 font-mono mt-0.5 block">
                Seleccionado: <strong className="text-slate-800">{formatearFechaDMY(new Date(fechaFin + 'T12:00:00'))}</strong>
              </span>
            </div>
          </div>

          {/* Botones de presets rápidos */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 font-semibold mr-1">Rango rápido:</span>
            {(
              [
                { id: 'hoy', label: 'Hoy' },
                { id: '7d', label: 'Últimos 7 días' },
                { id: '30d', label: 'Últimos 30 días' },
                { id: 'mes', label: 'Este Mes' },
                { id: 'todo', label: 'Todo el Historial' },
              ] as const
            ).map((p) => {
              const isSelected = activeQuickRange === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => aplicarPreset(p.id)}
                  aria-pressed={isSelected}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all border cursor-pointer ${
                    isSelected
                      ? 'bg-orange-600 text-white border-orange-700 shadow-xs ring-2 ring-orange-500/30'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Resumen del Rango Seleccionado */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
            <span className="text-[10px] text-slate-500 font-semibold block uppercase">Ensayos en Rango</span>
            <span className="text-xl font-black text-slate-900">{ensayos.length}</span>
          </div>
          <div className="bg-emerald-50 p-2.5 rounded-lg border border-emerald-200">
            <span className="text-[10px] text-emerald-800 font-semibold block uppercase">Seleccionados</span>
            <span className="text-xl font-black text-emerald-700">{ensayosSeleccionados.length}</span>
          </div>
          <div className="bg-orange-50 p-2.5 rounded-lg border border-orange-200">
            <span className="text-[10px] text-orange-800 font-semibold block uppercase">Páginas Estimadas</span>
            <span className="text-xl font-black text-orange-700">
              {ensayosSeleccionados.length > 0 ? ensayosSeleccionados.length + 1 : 0} págs
            </span>
          </div>
          <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
            <span className="text-[10px] text-slate-500 font-semibold block uppercase">Formato</span>
            <span className="text-xs font-bold text-slate-800 block mt-1">PDF Vectorial A4</span>
          </div>
        </div>

        {/* BOTÓN PRINCIPAL DE GENERACIÓN DEL INFORME CONSOLIDADO */}
        <div className="pt-2">
          <button
            type="button"
            disabled={generandoPdf || ensayosSeleccionados.length === 0}
            onClick={handleGenerarPdf}
            className={`w-full py-4 px-6 rounded-xl font-black text-sm uppercase tracking-wider shadow-lg flex items-center justify-center space-x-3 transition-all ${
              ensayosSeleccionados.length === 0
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                : 'bg-gradient-to-r from-slate-900 via-orange-800 to-orange-700 hover:from-slate-800 hover:to-orange-600 text-white hover:scale-[1.01] active:scale-[0.99] ring-4 ring-orange-500/20'
            }`}
          >
            <FileDown className="w-5 h-5 text-orange-400" />
            <span>
              {generandoPdf
                ? 'GENERANDO PDF CONSOLIDADO...'
                : `GENERAR INFORME CONSOLIDADO (${ensayosSeleccionados.length} ENSAYOS EN UN SOLO PDF)`}
            </span>
          </button>
        </div>
      </div>

      {/* LISTA Y PREVISUALIZACIÓN DE REGISTROS INCLUIDOS EN EL CONSOLIDADO */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
          <div className="flex items-center space-x-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider">
              Registros Encontrados en el Período
            </h3>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold font-mono">
              {ensayos.length}
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => toggleSeleccionarTodos(true)}
              className="text-xs text-orange-700 font-bold hover:underline"
            >
              Seleccionar Todos
            </button>
            <span className="text-slate-300">•</span>
            <button
              type="button"
              onClick={() => toggleSeleccionarTodos(false)}
              className="text-xs text-slate-500 font-bold hover:underline"
            >
              Deseleccionar
            </button>
            <span className="text-slate-300">•</span>
            <button
              type="button"
              onClick={handleExportarCsv}
              className="text-xs text-emerald-700 font-bold hover:underline inline-flex items-center space-x-1"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar Excel / CSV</span>
            </button>
          </div>
        </div>

        {ensayos.length === 0 ? (
          <div className="text-center py-10 space-y-3">
            <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
            <h4 className="text-xs font-bold text-slate-700">
              No se encontraron registros de {tipoEnsayo} entre {formatearFechaDMY(new Date(fechaInicio + 'T12:00:00'))} y {formatearFechaDMY(new Date(fechaFin + 'T12:00:00'))}
            </h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Prueba cambiando el rango de fechas a &quot;Todo el Historial&quot; o registra nuevos ensayos en los módulos correspondientes.
            </p>
            <button
              type="button"
              onClick={() => aplicarPreset('todo')}
              className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-lg border border-slate-200"
            >
              Ver Todo el Historial
            </button>
          </div>
        ) : (
          <div className="max-h-[420px] overflow-y-auto pr-1 divide-y divide-slate-100">
            {ensayos.map((item) => {
              const ultimaMod = item.modificaciones?.length
                ? formatearFechaHoraDMY(item.modificaciones[item.modificaciones.length - 1])
                : null;
              const exportandoEste = exportandoIndividualId === item.id;
              const tipoAridoHum =
                item.modulo === 'humedad'
                  ? ((item.itemOriginal.datosEntrada?.tipoArido as string) ||
                      (item.resultadoPrincipal.includes('Grava') ? 'Grava' : 'Arena'))
                  : '';
              const tituloTipoEnsayo =
                item.modulo === 'humedad'
                  ? `Contenido de Humedad (${tipoAridoHum.toLowerCase().includes('grava') ? 'Grava' : 'Arena'})`
                  : item.nombreModulo;
              return (
                <div
                  key={item.id}
                  onClick={() => toggleSeleccionEnsayo(item.id)}
                  className={`py-3 px-2.5 rounded-lg flex items-start justify-between gap-2.5 cursor-pointer select-none transition-all ${
                    item.incluirEnConsolidado
                      ? 'bg-slate-50/70 hover:bg-slate-100/70'
                      : 'bg-white opacity-50 hover:opacity-80'
                  }`}
                >
                  <div className="flex items-start space-x-3 min-w-0 flex-1">
                    {/* Checkbox */}
                    <div className="shrink-0 text-orange-600 mt-0.5">
                      {item.incluirEnConsolidado ? (
                        <CheckSquare className="w-5 h-5 text-orange-700" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-300" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-black text-slate-900">
                          {tituloTipoEnsayo}
                        </span>
                        <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                          {item.codigoMuestra}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-bold font-mono">
                          {item.norma}
                        </span>
                      </div>

                      <div className="text-xs leading-snug break-words">
                        {item.cliente && (
                          <span className="text-orange-800 font-bold">
                            {item.cliente}
                            {item.obra ? ' • ' : ''}
                          </span>
                        )}
                        {item.obra && (
                          <span className="text-slate-700 font-medium">{item.obra}</span>
                        )}
                      </div>

                      <p className="text-xs text-slate-800 font-medium leading-snug break-words">
                        {item.resultadoPrincipal}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="text-[10px] text-slate-500 font-medium">
                          📅 Ensayo realizado: {item.fechaTexto}
                        </span>
                        {ultimaMod && (
                          <span className="text-[10px] text-amber-700 font-medium">
                            ✏️ Modificado: {ultimaMod}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center space-x-2 pt-0.5">
                    <button
                      type="button"
                      disabled={Boolean(exportandoIndividualId)}
                      onClick={(e) => void handleDescargarIndividual(e, item)}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-orange-700 text-white text-[11px] font-bold rounded-lg inline-flex items-center space-x-1 transition-colors shadow-2xs cursor-pointer disabled:opacity-50"
                      title="Descargar y compartir únicamente este ensayo en PDF"
                    >
                      {exportandoEste ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileDown className="w-3.5 h-3.5 text-orange-300" />
                      )}
                      <span className="hidden sm:inline">PDF</span>
                    </button>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        item.incluirEnConsolidado
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {item.incluirEnConsolidado ? 'Incluido' : 'Omitido'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Nota técnica de cumplimiento ASTM y formato continuo */}
      <div className="p-3 bg-slate-100 rounded-xl text-xs text-slate-600 flex items-start space-x-2">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <p>
          <strong>Consolidación Continua:</strong> El archivo PDF generado contiene una portada formal con
          matriz estadística de control de calidad, seguida inmediatamente por las actas individuales de cada
          ensayo con fórmulas determinísticas, resultados y fotografías en alta resolución.
        </p>
      </div>
    </div>
  );
};
