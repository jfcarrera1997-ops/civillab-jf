import React, { useState, useMemo } from 'react';
import { HistoryStorage, HistoryItem, FotoRegistro } from '../../core/storage/HistoryStorage';
import {
  History,
  Trash2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileDown,
  FileSpreadsheet,
  Camera,
  X,
  Eye,
  Pencil,
  AlertTriangle,
  Building,
  User,
  CheckCircle2,
  Search,
} from 'lucide-react';
import { formatearFechaHoraGuionDMY } from '../../core/utils/dateFormatter';
import { normalizarNombreConductor } from '../../core/utils/conductoresMixer';
import {
  GoogleAutocompleteInput,
  AutocompleteSuggestion,
  coincideTextoBusqueda,
  normalizarTextoBusqueda,
} from './GoogleAutocompleteInput';
import { clasificarFotosProbetas } from '../../core/export/CivilLabExporter';

interface HistorialCalculosCardProps<T> {
  moduloNombre: string;
  items: HistoryItem<T>[];
  onCargar?: (item: HistoryItem<T>) => void;
  onEliminar: (id: string) => void;
  onVaciar: () => void;
  onExportarPdf?: (item: HistoryItem<T>) => void | Promise<void>;
  onExportarCsv?: (item: HistoryItem<T>) => void;
  badgeColorClass?: string;
}

export function HistorialCalculosCard<T>({
  moduloNombre,
  items,
  onCargar,
  onEliminar,
  onVaciar,
  onExportarPdf,
  onExportarCsv,
  badgeColorClass = 'bg-emerald-100 text-emerald-800 border-emerald-200',
}: HistorialCalculosCardProps<T>) {
  const [expandido, setExpandido] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [itemParaEliminar, setItemParaEliminar] = useState<HistoryItem<T> | null>(null);
  const [itemParaObservar, setItemParaObservar] = useState<HistoryItem<T> | null>(null);
  const [mostrarModalVaciar, setMostrarModalVaciar] = useState(false);
  const [fotosModalItem, setFotosModalItem] = useState<HistoryItem<T> | null>(null);
  const [fotoEnZoom, setFotoEnZoom] = useState<FotoRegistro | null>(null);
  const [hidratandoAccionId, setHidratandoAccionId] = useState<string | null>(null);

  const sugerenciasHistorial = useMemo<AutocompleteSuggestion[]>(() => {
    const clientesMap = new Map<string, { label: string; count: number }>();
    const obrasMap = new Map<string, { label: string; count: number }>();
    const codigosList: AutocompleteSuggestion[] = [];
    const codigosVistos = new Set<string>();

    items.forEach((it) => {
      const de = (it.datosEntrada || {}) as Record<string, any>;
      const res = (it.resultado || {}) as Record<string, any>;

      const cliRaw =
        de.cliente || res.cliente || de.trazabilidadDosificacion?.cliente || '';
      const cli = typeof cliRaw === 'string' ? cliRaw.trim() : '';
      if (cli) {
        const norm = normalizarTextoBusqueda(cli);
        if (norm) {
          const prev = clientesMap.get(norm);
          if (!prev) {
            clientesMap.set(norm, { label: cli, count: 1 });
          } else {
            prev.count += 1;
            if (cli.includes('.') && !prev.label.includes('.')) prev.label = cli;
          }
        }
      }

      const obraRaw =
        de.elementosAFundir ||
        de.obra ||
        de.acopioProcedencia ||
        de.ubicacionObra ||
        res.elementosAFundir ||
        res.obra ||
        '';
      const obra = typeof obraRaw === 'string' ? obraRaw.trim() : '';
      if (obra) {
        const normO = normalizarTextoBusqueda(obra);
        if (normO) {
          const prevO = obrasMap.get(normO);
          if (!prevO) {
            obrasMap.set(normO, { label: obra, count: 1 });
          } else {
            prevO.count += 1;
          }
        }
      }

      const codRaw =
        de.codigoMuestra ||
        de.codigoEnsayo ||
        res.codigoMuestra ||
        (it.identificador ? it.identificador.split('•')[0].trim() : '');
      const cod = typeof codRaw === 'string' ? codRaw.trim() : '';
      const normCod = normalizarTextoBusqueda(cod);
      if (cod && normCod && !codigosVistos.has(normCod)) {
        codigosVistos.add(normCod);
        codigosList.push({
          id: `hcod_${it.id}`,
          value: cod,
          label: cod,
          tipo: 'Código',
          secondaryText: cli || obra || it.resumenPrincipal,
        });
      }
    });

    const clientesSug: AutocompleteSuggestion[] = Array.from(clientesMap.entries())
      .map(([k, v]) => ({
        id: `hcli_${k}`,
        value: v.label,
        label: v.label,
        tipo: 'Cliente',
        count: v.count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    const obrasSug: AutocompleteSuggestion[] = Array.from(obrasMap.entries())
      .map(([k, v]) => ({
        id: `hobra_${k}`,
        value: v.label,
        label: v.label,
        tipo: 'Obra',
        count: v.count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    return [...clientesSug, ...obrasSug, ...codigosList];
  }, [items]);

  const itemsFiltrados = useMemo(() => {
    if (!busqueda.trim()) return items;
    return items.filter((item) => {
      const de = (item.datosEntrada || {}) as Record<string, any>;
      const res = (item.resultado || {}) as Record<string, any>;
      const campos = [
        item.identificador,
        item.resumenPrincipal,
        item.resumenSecundario,
        item.fecha,
        de.cliente,
        res.cliente,
        de.trazabilidadDosificacion?.cliente,
        de.elementosAFundir,
        de.obra,
        de.ubicacionObra,
        de.acopioProcedencia,
        de.codigoMuestra,
        de.codigoEnsayo,
        de.tipoArido,
      ];
      return campos.some((c) => typeof c === 'string' && coincideTextoBusqueda(c, busqueda));
    });
  }, [items, busqueda]);

  const abrirFotoZoom = async (foto: FotoRegistro) => {
    if (!foto.dataUrl) {
      const full = await HistoryStorage.obtenerFotoCompleta(foto.id);
      if (full) {
        setFotoEnZoom({ ...foto, dataUrl: full });
        return;
      }
    }
    setFotoEnZoom(foto);
  };

  const ejecutarConFotosHidratadas = async (
    item: HistoryItem<T>,
    accion: (itemHidratado: HistoryItem<T>) => void | Promise<void>
  ) => {
    const tieneFotos = (item.fotos && item.fotos.length > 0) || (item.photoIds && item.photoIds.length > 0);
    if (!tieneFotos) {
      await accion(item);
      return;
    }
    setHidratandoAccionId(item.id);
    try {
      const hidratado = await HistoryStorage.hidratarItem(item);
      await accion(hidratado);
    } finally {
      setHidratandoAccionId(null);
    }
  };

  return (
    <div className="w-full mt-6 rounded-xl border border-slate-200/90 bg-white shadow-xs">
      {/* Encabezado */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 rounded-t-xl flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="p-1 rounded-md bg-slate-200 text-slate-700">
            <History className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Historial de Cálculos • {moduloNombre}
          </span>
          <span className="text-[11px] px-2 py-0.2 rounded-full bg-slate-200 text-slate-700 font-semibold font-mono">
            {busqueda.trim() ? `${itemsFiltrados.length}/${items.length}` : items.length}
          </span>
        </div>

        <div className="flex items-center space-x-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setMostrarModalVaciar(true)}
              className="text-[11px] text-slate-500 hover:text-rose-600 flex items-center space-x-1 p-1 hover:bg-rose-50 rounded transition-colors cursor-pointer"
              title="Vaciar todo el historial de este módulo con confirmación"
            >
              <Trash2 className="w-3 h-3 text-slate-400 group-hover:text-rose-600" />
              <span className="hidden sm:inline">Vaciar Historial</span>
            </button>
          )}

          <button
            onClick={() => setExpandido(!expandido)}
            className="p-1 text-slate-500 hover:text-slate-800 rounded hover:bg-slate-200 cursor-pointer"
          >
            {expandido ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Contenido expandible */}
      {expandido && (
        <div className="p-3 space-y-2.5">
          {items.length > 0 && (
            <GoogleAutocompleteInput
              value={busqueda}
              onChange={setBusqueda}
              onSelectSuggestion={(sug) => setBusqueda(sug.value)}
              onClear={() => setBusqueda('')}
              suggestions={sugerenciasHistorial}
              placeholder={`Buscar en historial de ${moduloNombre} (cliente, obra, código)...`}
              inputClassName="w-full pl-9 pr-9 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-slate-500 focus:bg-white font-semibold text-slate-800"
              accentHighlightClassName="bg-slate-100 text-slate-900"
              emptyMessage="No hay coincidencias en el historial de este módulo."
            />
          )}

          {items.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 space-y-1">
              <Clock className="w-5 h-5 mx-auto text-slate-300" />
              <p>No hay cálculos guardados en el historial todavía.</p>
              <p className="text-[10px]">
                Los cálculos realizados se guardarán automáticamente aquí con la fecha y hora en formato Día/Mes/Año.
              </p>
            </div>
          ) : itemsFiltrados.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 space-y-2">
              <Search className="w-5 h-5 mx-auto text-slate-300" />
              <p>
                No se encontraron registros que coincidan con &quot;{busqueda}&quot;.
              </p>
              <button
                type="button"
                onClick={() => setBusqueda('')}
                className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold rounded-lg cursor-pointer"
              >
                Mostrar todos ({items.length})
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {itemsFiltrados.map((item) => {
                const cantidadFotos = item.fotos?.length || item.photoIds?.length || 0;
                const tieneFotos = cantidadFotos > 0;
                const fechaCreacionFormateada = formatearFechaHoraGuionDMY(item.createdAt || item.fecha);
                const ultimaModIso =
                  item.modificaciones && item.modificaciones.length > 0
                    ? item.modificaciones[item.modificaciones.length - 1]
                    : item.updatedAt;
                const fechaModFormateada = ultimaModIso ? formatearFechaHoraGuionDMY(ultimaModIso) : null;
                const estaHidratando = hidratandoAccionId === item.id;

                return (
                  <div
                    key={item.id}
                    className="py-3 px-2 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/80 rounded-lg transition-colors group"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded font-mono">
                          {item.identificador || 'Sin ID'}
                        </span>
                        <span className="text-[10px] text-slate-600 font-mono flex items-center" title="Fecha y hora original del ensayo">
                          📅 Ensayo realizado: {fechaCreacionFormateada}
                        </span>

                        {/* Botón ver fotos o indicador sin fotos */}
                        {tieneFotos ? (
                          <button
                            type="button"
                            disabled={estaHidratando}
                            onClick={() =>
                              void ejecutarConFotosHidratadas(item, (hidratado) =>
                                setFotosModalItem(hidratado)
                              )
                            }
                            className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-100 hover:bg-teal-200 text-teal-900 border border-teal-300 flex items-center space-x-1 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                            title="Ver fotos adjuntas a este registro"
                          >
                            <Camera className="w-3 h-3 text-teal-700" />
                            <span>{estaHidratando ? 'Cargando...' : `Ver fotos (${cantidadFotos})`}</span>
                          </button>
                        ) : (
                          <span
                            className="px-2 py-0.5 rounded text-[10px] text-slate-400 bg-slate-100 border border-slate-200 flex items-center space-x-1 font-mono select-none"
                            title="No se registraron fotos para este cálculo"
                          >
                            <Camera className="w-3 h-3 text-slate-400" />
                            <span>Sin fotos</span>
                          </span>
                        )}
                      </div>
                      {fechaModFormateada && (
                        <div className="text-[10px] text-slate-400 font-mono">
                          ✏️ Modificado: {fechaModFormateada}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-600 font-mono">
                        {item.resumenSecundario}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 self-start md:self-center">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded border font-mono ${badgeColorClass}`}
                      >
                        {item.resumenPrincipal}
                      </span>

                      {/* 1. Icono de OJO para observar toda la información de la muestra */}
                      <button
                        type="button"
                        disabled={estaHidratando}
                        onClick={() =>
                          void ejecutarConFotosHidratadas(item, (hidratado) =>
                            setItemParaObservar(hidratado)
                          )
                        }
                        className="p-1.5 text-xs bg-white hover:bg-sky-50 text-sky-700 hover:text-sky-900 border border-slate-200 rounded flex items-center space-x-1 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                        title="Observar toda la información y datos técnicos de esta muestra"
                      >
                        <Eye className="w-3.5 h-3.5 text-sky-600" />
                        <span className="text-[10px] font-bold">Ver</span>
                      </button>

                      {/* 2. Icono de LÁPIZ para editar la información si hubo algún error */}
                      {onCargar && (
                        <button
                          type="button"
                          disabled={estaHidratando}
                          onClick={() =>
                            void ejecutarConFotosHidratadas(item, (hidratado) => onCargar(hidratado))
                          }
                          className="p-1.5 text-xs bg-white hover:bg-amber-50 text-amber-700 hover:text-amber-900 border border-slate-200 rounded flex items-center space-x-1 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                          title="Editar información de esta muestra (carga los datos en el formulario)"
                        >
                          <Pencil className="w-3.5 h-3.5 text-amber-600" />
                          <span className="text-[10px] font-bold">Editar</span>
                        </button>
                      )}

                      {/* Botón Exportar PDF directo desde historial */}
                      {onExportarPdf && (
                        <button
                          type="button"
                          disabled={estaHidratando}
                          onClick={() =>
                            void ejecutarConFotosHidratadas(item, (hidratado) =>
                              onExportarPdf(hidratado)
                            )
                          }
                          className="p-1.5 text-xs bg-white hover:bg-teal-50 text-teal-800 border border-slate-200 rounded flex items-center space-x-1 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                          title="Exportar PDF de este registro"
                        >
                          <FileDown className="w-3.5 h-3.5 text-teal-700" />
                          <span className="text-[10px] font-semibold hidden sm:inline">PDF</span>
                        </button>
                      )}

                      {/* Botón Exportar Excel/CSV directo desde historial */}
                      {onExportarCsv && (
                        <button
                          type="button"
                          onClick={() => onExportarCsv(item)}
                          className="p-1.5 text-xs bg-white hover:bg-emerald-50 text-emerald-800 border border-slate-200 rounded flex items-center space-x-1 shadow-2xs transition-colors cursor-pointer"
                          title="Descargar Excel/CSV de este registro"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="text-[10px] font-semibold hidden sm:inline">Excel</span>
                        </button>
                      )}

                      {/* Botón Eliminar con Confirmación */}
                      <button
                        type="button"
                        onClick={() => setItemParaEliminar(item)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Eliminar este cálculo del historial (solicita confirmación)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL OJO: OBSERVADOR COMPLETO DE INFORMACIÓN DE LA MUESTRA */}
      {/* ========================================================================= */}
      {itemParaObservar && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-300 flex flex-col max-h-[90vh]">
            {/* Cabecera del modal */}
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-600/30 border border-sky-400/40 flex items-center justify-center text-sky-300">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-white">
                    Detalle Completo de la Muestra
                  </h3>
                  <p className="text-xs text-slate-300 font-mono">
                    {itemParaObservar.identificador} • {moduloNombre}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setItemParaObservar(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Contenido detallado con scroll */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs bg-slate-50">
              {/* Bloque Empresa y Responsable (omitido en ensayos exclusivos de laboratorio como Absorción) */}
              {itemParaObservar.modulo !== 'absorcion' && (
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center space-x-2">
                    <Building className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Empresa Elaboradora:</span>
                      <span className="font-bold text-slate-900 text-sm">Hormiloja</span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <User className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase font-bold block">Responsable de Ensayo:</span>
                      <span className="font-bold text-slate-900 text-sm">
                        {String((itemParaObservar.datosEntrada as any)?.elaboradoPor || 'Ing. Juan F. Carrera')}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Bloque Datos Principales */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    Identificación del Registro
                  </span>
                  <span className="font-mono bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold">
                    {itemParaObservar.identificador}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
                  <div>
                    <span className="font-semibold text-slate-500 block">Ensayo realizado:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatearFechaHoraGuionDMY(itemParaObservar.createdAt || itemParaObservar.fecha)}
                    </span>
                    {((itemParaObservar.modificaciones && itemParaObservar.modificaciones.length > 0) || itemParaObservar.updatedAt) && (
                      <span className="block text-[10px] text-slate-500 font-mono mt-0.5">
                        ✏️ Modificado:{' '}
                        {formatearFechaHoraGuionDMY(
                          itemParaObservar.modificaciones?.[itemParaObservar.modificaciones.length - 1] ||
                            itemParaObservar.updatedAt
                        )}
                      </span>
                    )}
                  </div>

                  {(itemParaObservar.datosEntrada as any)?.cliente && (
                    <div>
                      <span className="font-semibold text-slate-500 block">Cliente:</span>
                      <span className="font-bold text-slate-900">
                        {String((itemParaObservar.datosEntrada as any).cliente)}
                      </span>
                    </div>
                  )}

                  {((itemParaObservar.datosEntrada as any)?.elementosAFundir || (itemParaObservar.datosEntrada as any)?.obra) && (
                    <div>
                      <span className="font-semibold text-slate-500 block">Elementos a fundir:</span>
                      <span className="font-bold text-slate-900">
                        {String((itemParaObservar.datosEntrada as any).elementosAFundir || (itemParaObservar.datosEntrada as any).obra)}
                      </span>
                    </div>
                  )}

                  {(itemParaObservar.datosEntrada as any)?.volumenRequeridoM3 && (
                    <div>
                      <span className="font-semibold text-slate-500 block">Volumen Requerido:</span>
                      <span className="font-bold text-emerald-700 font-mono">
                        {String((itemParaObservar.datosEntrada as any).volumenRequeridoM3)} m³
                      </span>
                    </div>
                  )}

                  {(itemParaObservar.datosEntrada as any)?.mixer && (
                    <div>
                      <span className="font-semibold text-slate-500 block">Camión Mixer / Conductor:</span>
                      <span className="font-bold text-slate-900">
                        {normalizarNombreConductor(String((itemParaObservar.datosEntrada as any).mixer))}
                      </span>
                    </div>
                  )}

                  {(itemParaObservar.datosEntrada as any)?.resistenciaDiseno && (
                    <div>
                      <span className="font-semibold text-slate-500 block">Resistencia de Diseño f&apos;c:</span>
                      <span className="font-bold text-orange-700 font-mono">
                        {String((itemParaObservar.datosEntrada as any).resistenciaDiseno)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Resultado Destacado */}
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 space-y-1">
                <span className="font-bold text-emerald-900 uppercase tracking-wide text-[11px] block">
                  Resultado del Cálculo
                </span>
                <p className="text-base font-bold text-emerald-800 font-mono">
                  {itemParaObservar.resumenPrincipal}
                </p>
                <p className="text-xs text-emerald-700">
                  {itemParaObservar.resumenSecundario}
                </p>
              </div>

              {/* Densidad en Fresco ASTM C138 si fue calculada */}
              {(() => {
                const dens =
                  (itemParaObservar.resultado as any)?.densidadFresco ||
                  (itemParaObservar.datosEntrada as any)?.densidadFresco;
                if (!dens?.habilitada) return null;
                return (
                  <div className="bg-sky-50 p-4 rounded-xl border border-sky-300 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sky-950 uppercase tracking-wider text-[11px]">
                        Densidad / Masa Unitaria en Fresco (ASTM C138)
                      </span>
                      <span className="font-mono font-bold text-[11px] bg-white px-2 py-0.5 rounded border border-sky-200 text-sky-900">
                        {dens.probetaId}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="bg-white p-2 rounded-lg border border-sky-200">
                        <span className="text-slate-500 block text-[10px]">Densidad (kg/m³)</span>
                        <strong className="text-sky-950 font-mono text-sm">
                          {Number(dens.densidadKgM3).toFixed(0)} kg/m³
                        </strong>
                      </div>
                      <div className="bg-white p-2 rounded-lg border border-sky-200">
                        <span className="text-slate-500 block text-[10px]">Densidad (g/cm³)</span>
                        <strong className="text-slate-900 font-mono text-sm">
                          {Number(dens.densidadGCm3).toFixed(2)} g/cm³
                        </strong>
                      </div>
                      <div className="bg-white p-2 rounded-lg border border-sky-200">
                        <span className="text-slate-500 block text-[10px]">Masa Neta Hormigón</span>
                        <strong className="text-slate-900 font-mono">
                          {Number(dens.pesoNetoHormigonG).toFixed(1)} g
                        </strong>
                      </div>
                      <div className="bg-white p-2 rounded-lg border border-sky-200">
                        <span className="text-slate-500 block text-[10px]">Volumen Nominal</span>
                        <strong className="text-slate-900 font-mono">
                          {Number(dens.volumenCm3).toFixed(2)} cm³
                        </strong>
                      </div>
                    </div>
                    <p className="text-[11px] text-sky-900 font-mono">
                      Método:{' '}
                      {dens.metodoPesaje === 'tara_y_muestra'
                        ? `Con peso del molde (Molde vacío: ${Number(dens.pesoMoldeVacioG ?? 0).toFixed(1)} g | Molde + Hormigón: ${Number(dens.pesoMoldeMasHormigonG ?? 0).toFixed(1)} g)`
                        : 'Balanza encerada / Tarada (Solo muestra)'}
                    </p>
                  </div>
                );
              })()}

              {/* Detalle por cilindro si es ensayo de Roturas (ASTM C39) */}
              {itemParaObservar.modulo === 'roturas' &&
                Array.isArray((itemParaObservar.resultado as any)?.probetas) &&
                (itemParaObservar.resultado as any).probetas.length > 0 && (
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
                    <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider block">
                      Resultados por Cilindro (ASTM C39):
                    </span>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px] font-mono border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                            <th className="py-1.5 px-2">Probeta</th>
                            <th className="py-1.5 px-2">Edad</th>
                            <th className="py-1.5 px-2">Carga</th>
                            <th className="py-1.5 px-2">Esfuerzo</th>
                            <th className="py-1.5 px-2">% f&apos;c</th>
                            <th className="py-1.5 px-2">Falla</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(itemParaObservar.resultado as any).probetas.map((p: any, idx: number) => (
                            <tr key={`${p.probetaId}_${idx}`}>
                              <td className="py-1.5 px-2 font-bold text-slate-900">{p.probetaId}</td>
                              <td className="py-1.5 px-2">{p.edadDias} d</td>
                              <td className="py-1.5 px-2">
                                {p.cargaKn ? `${Number(p.cargaKn).toFixed(1)} kN` : '-'}
                              </td>
                              <td className="py-1.5 px-2 font-bold text-rose-900">
                                {Number(p.resistenciaCalculadaKgCm2).toFixed(1)} kg/cm² ({Number(p.resistenciaCalculadaMpa).toFixed(1)} MPa)
                              </td>
                              <td className="py-1.5 px-2 font-bold">
                                {Number(p.porcentajeCumplimiento).toFixed(1)}%
                              </td>
                              <td className="py-1.5 px-2 text-slate-600">{p.tipoFalla || '-'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              {/* Detalle Matemático / Desglose si existe */}
              {(itemParaObservar.resultado as any)?.detalleCalculo && (
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider block">
                    Desglose Técnico y Fórmulas:
                  </span>
                  <pre className="bg-slate-900 text-slate-100 p-3 rounded-lg font-mono text-[11px] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {String((itemParaObservar.resultado as any).detalleCalculo)}
                  </pre>
                </div>
              )}

              {/* Fotos adjuntas */}
              {itemParaObservar.fotos && itemParaObservar.fotos.length > 0 && (() => {
                const esCompresion = itemParaObservar.modulo === 'compresion';
                if (!esCompresion) {
                  return (
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
                      <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider block">
                        Fotos de Evidencia ({itemParaObservar.fotos.length}):
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {itemParaObservar.fotos.map((foto) => (
                          <div
                            key={foto.id}
                            className="rounded-lg overflow-hidden border border-slate-200 aspect-4/3 relative cursor-pointer group bg-slate-100"
                            onClick={() => abrirFotoZoom(foto)}
                          >
                            <img
                              src={foto.dataUrl}
                              alt={foto.categoria}
                              className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-slate-950/75 p-1 text-[10px] text-white truncate">
                              {foto.categoria}{foto.descripcion ? ` • ${foto.descripcion}` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                }

                const { fotosMoldeo, fotosDensidad } = clasificarFotosProbetas(itemParaObservar.fotos);
                const densHabilitada = Boolean(
                  (itemParaObservar.resultado as any)?.densidadFresco?.habilitada ||
                  (itemParaObservar.datosEntrada as any)?.densidadFresco?.habilitada
                );

                return (
                  <div className="space-y-3">
                    {fotosMoldeo.length > 0 && (
                      <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2">
                        <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wider block">
                          Fotos de Moldeo de Probetas ({fotosMoldeo.length}):
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {fotosMoldeo.map((foto) => (
                            <div
                              key={foto.id}
                              className="rounded-lg overflow-hidden border border-slate-200 aspect-4/3 relative cursor-pointer group bg-slate-100"
                              onClick={() => abrirFotoZoom(foto)}
                            >
                              <img
                                src={foto.dataUrl}
                                alt={foto.categoria}
                                className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                              />
                              <div className="absolute inset-x-0 bottom-0 bg-slate-950/75 p-1 text-[10px] text-white truncate">
                                {foto.categoria}{foto.descripcion ? ` • ${foto.descripcion}` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {densHabilitada && fotosDensidad.length > 0 && (
                      <div className="bg-sky-50/60 p-3.5 rounded-xl border border-sky-200 space-y-2">
                        <span className="font-bold text-sky-950 text-[11px] uppercase tracking-wider block">
                          Fotos de Densidad en Balanza ({fotosDensidad.length}):
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {fotosDensidad.map((foto) => (
                            <div
                              key={foto.id}
                              className="rounded-lg overflow-hidden border border-sky-200 aspect-4/3 relative cursor-pointer group bg-white"
                              onClick={() => abrirFotoZoom(foto)}
                            >
                              <img
                                src={foto.dataUrl}
                                alt={foto.categoria}
                                className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                              />
                              <div className="absolute inset-x-0 bottom-0 bg-slate-950/75 p-1 text-[10px] text-white truncate">
                                {foto.categoria}{foto.descripcion ? ` • ${foto.descripcion}` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Acciones del modal */}
            <div className="p-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                {onCargar && (
                  <button
                    type="button"
                    onClick={() => {
                      onCargar(itemParaObservar);
                      setItemParaObservar(null);
                    }}
                    className="py-2 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Cargar en Formulario para Editar</span>
                  </button>
                )}

                {onExportarPdf && (
                  <button
                    type="button"
                    onClick={() => onExportarPdf(itemParaObservar)}
                    className="py-2 px-3 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs rounded-xl flex items-center space-x-1.5 transition-colors cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Exportar PDF</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setItemParaObservar(null)}
                className="py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Galería de Fotos del Historial */}
      {fotosModalItem && fotosModalItem.fotos && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-700 flex flex-col max-h-[90vh]">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Camera className="w-5 h-5 text-emerald-400" />
                <div>
                  <h4 className="font-bold text-sm text-white">
                    Fotos de: {fotosModalItem.identificador}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-mono">
                    Ensayo realizado: {formatearFechaHoraGuionDMY(fotosModalItem.createdAt || fotosModalItem.fecha)} • {fotosModalItem.fotos.length} fotos
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFotosModalItem(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto max-h-[70vh] bg-slate-50 space-y-4">
              {fotosModalItem.modulo === 'compresion' ? (() => {
                const { fotosMoldeo, fotosDensidad } = clasificarFotosProbetas(fotosModalItem.fotos);
                const densHabilitada = Boolean(
                  (fotosModalItem.resultado as any)?.densidadFresco?.habilitada ||
                  (fotosModalItem.datosEntrada as any)?.densidadFresco?.habilitada
                );
                return (
                  <div className="space-y-4">
                    {fotosMoldeo.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                          Moldeo de Probetas ({fotosMoldeo.length})
                        </h5>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {fotosMoldeo.map((foto) => (
                            <div
                              key={foto.id}
                              className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs group flex flex-col cursor-pointer"
                              onClick={() => abrirFotoZoom(foto)}
                            >
                              <div className="relative aspect-4/3 bg-slate-100 overflow-hidden flex items-center justify-center">
                                <img
                                  src={foto.dataUrl}
                                  alt={foto.categoria}
                                  className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                                />
                                <div className="absolute inset-0 bg-slate-950/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold space-x-1">
                                  <Eye className="w-4 h-4" />
                                  <span>Ampliar</span>
                                </div>
                              </div>

                              <div className="p-2 border-t border-slate-100">
                                <span className="block text-xs font-bold text-slate-800 truncate">
                                  {foto.categoria}
                                </span>
                                {foto.descripcion && (
                                  <span className="block text-[10px] text-slate-600 truncate">
                                    {foto.descripcion}
                                  </span>
                                )}
                                <span className="block text-[10px] text-slate-400 font-mono">
                                  {formatearFechaHoraGuionDMY(foto.fecha)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {densHabilitada && fotosDensidad.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-200">
                        <h5 className="text-[11px] font-bold uppercase tracking-wider text-sky-900">
                          Densidad en Balanza ASTM C138 ({fotosDensidad.length})
                        </h5>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                          {fotosDensidad.map((foto) => (
                            <div
                              key={foto.id}
                              className="rounded-xl overflow-hidden border border-sky-200 bg-white shadow-2xs group flex flex-col cursor-pointer"
                              onClick={() => abrirFotoZoom(foto)}
                            >
                              <div className="relative aspect-4/3 bg-slate-100 overflow-hidden flex items-center justify-center">
                                <img
                                  src={foto.dataUrl}
                                  alt={foto.categoria}
                                  className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                                />
                                <div className="absolute inset-0 bg-slate-950/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold space-x-1">
                                  <Eye className="w-4 h-4" />
                                  <span>Ampliar</span>
                                </div>
                              </div>

                              <div className="p-2 border-t border-sky-100">
                                <span className="block text-xs font-bold text-slate-800 truncate">
                                  {foto.categoria}
                                </span>
                                {foto.descripcion && (
                                  <span className="block text-[10px] text-slate-600 truncate">
                                    {foto.descripcion}
                                  </span>
                                )}
                                <span className="block text-[10px] text-slate-400 font-mono">
                                  {formatearFechaHoraGuionDMY(foto.fecha)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })() : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {fotosModalItem.fotos.map((foto) => (
                    <div
                      key={foto.id}
                      className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs group flex flex-col cursor-pointer"
                      onClick={() => abrirFotoZoom(foto)}
                    >
                      <div className="relative aspect-4/3 bg-slate-100 overflow-hidden flex items-center justify-center">
                        <img
                          src={foto.dataUrl}
                          alt={foto.categoria}
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                        />
                        <div className="absolute inset-0 bg-slate-950/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold space-x-1">
                          <Eye className="w-4 h-4" />
                          <span>Ampliar</span>
                        </div>
                      </div>

                      <div className="p-2 border-t border-slate-100">
                        <span className="block text-xs font-bold text-slate-800 truncate">
                          {foto.categoria}
                        </span>
                        {foto.descripcion && (
                          <span className="block text-[10px] text-slate-600 truncate">
                            {foto.descripcion}
                          </span>
                        )}
                        <span className="block text-[10px] text-slate-400 font-mono">
                          {formatearFechaHoraGuionDMY(foto.fecha)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3 bg-slate-100 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setFotosModalItem(null)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
              >
                Cerrar Galería
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Zoom Foto Individual */}
      {fotoEnZoom && (
        <div
          className="fixed inset-0 z-60 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setFotoEnZoom(null)}
        >
          <div
            className="max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-700 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 bg-slate-950 flex items-center justify-between text-white border-b border-slate-800">
              <div>
                <span className="text-xs font-bold block">{fotoEnZoom.categoria}</span>
                {fotoEnZoom.descripcion && (
                  <span className="text-[11px] text-slate-200 block">{fotoEnZoom.descripcion}</span>
                )}
                <span className="text-[10px] text-slate-400 font-mono">{formatearFechaHoraGuionDMY(fotoEnZoom.fecha)}</span>
              </div>
              <button
                type="button"
                onClick={() => setFotoEnZoom(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-2 flex items-center justify-center bg-black/60 max-h-[75vh] overflow-hidden">
              <img
                src={fotoEnZoom.dataUrl}
                alt={fotoEnZoom.categoria}
                className="max-h-[70vh] w-auto max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación para eliminar un cálculo individual */}
      {itemParaEliminar && (
        <div className="fixed inset-0 z-60 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-300">
            <div className="p-5 text-center sm:text-left flex flex-col sm:flex-row items-center sm:items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-2 flex-1">
                <h3 className="text-base font-bold text-slate-900">
                  ¿Eliminar este cálculo del historial?
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Estás a punto de borrar el registro{' '}
                  <strong className="text-slate-900 font-mono">
                    {itemParaEliminar.identificador}
                  </strong>{' '}
                  realizado el {formatearFechaHoraGuionDMY(itemParaEliminar.createdAt || itemParaEliminar.fecha)}. Esta acción no se puede deshacer.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => setItemParaEliminar(null)}
                className="w-full sm:w-auto px-4 py-2 bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onEliminar(itemParaEliminar.id);
                  setItemParaEliminar(null);
                }}
                className="w-full sm:w-auto px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sí, borrar cálculo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación para vaciar todo el historial */}
      {mostrarModalVaciar && (
        <div className="fixed inset-0 z-60 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-300">
            <div className="p-5 text-center sm:text-left flex flex-col sm:flex-row items-center sm:items-start gap-4">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-2 flex-1">
                <h3 className="text-base font-bold text-slate-900">
                  ¿Vaciar todo el historial de {moduloNombre}?
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Estás a punto de borrar definitivamente los <strong>{items.length}</strong> cálculos guardados en este módulo junto a todas sus fotos y reportes.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 px-4 py-3 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-end gap-2">
              <button
                type="button"
                onClick={() => setMostrarModalVaciar(false)}
                className="w-full sm:w-auto px-4 py-2 bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onVaciar();
                  setMostrarModalVaciar(false);
                }}
                className="w-full sm:w-auto px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sí, vaciar todo ({items.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
