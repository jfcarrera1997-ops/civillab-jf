import React, { useState, useEffect, useMemo } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import {
  RoturasStorage,
  MuestraProbetaCurado,
} from '../../core/storage/RoturasStorage';
import {
  Search,
  Clock,
  CheckCircle2,
  RefreshCw,
  Check,
  ArrowDownUp,
  Trash2,
  Hourglass,
  Layers,
  Box,
  FlaskConical,
  ShieldCheck,
} from 'lucide-react';
import {
  GoogleAutocompleteInput,
  AutocompleteSuggestion,
  coincideTextoBusqueda,
  normalizarTextoBusqueda,
} from '../components/GoogleAutocompleteInput';

function obtenerBadgeTiempoTranscurrido(dias: number): {
  titulo: string;
  subetiqueta?: string;
  className: string;
} {
  if (dias === 0) {
    return {
      titulo: 'HOY (0 DÍAS)',
      subetiqueta: 'Moldeada hoy',
      className: 'bg-sky-600 text-white border-sky-700 shadow-xs',
    };
  }
  if (dias === 1) {
    return {
      titulo: '1 DÍA TRANSCURRIDO',
      subetiqueta: 'Desmolde',
      className: 'bg-emerald-600 text-white border-emerald-700 shadow-xs',
    };
  }
  if (dias === 7) {
    return {
      titulo: '7 DÍAS TRANSCURRIDOS',
      subetiqueta: 'Edad clave rotura',
      className: 'bg-rose-600 text-white border-rose-700 ring-2 ring-rose-400/40 shadow-sm',
    };
  }
  if (dias === 14) {
    return {
      titulo: '14 DÍAS TRANSCURRIDOS',
      subetiqueta: 'Edad clave rotura',
      className: 'bg-amber-500 text-slate-950 border-amber-600 ring-2 ring-amber-400/40 shadow-sm',
    };
  }
  if (dias === 21) {
    return {
      titulo: '21 DÍAS TRANSCURRIDOS',
      subetiqueta: 'Edad clave rotura',
      className: 'bg-orange-600 text-white border-orange-700 ring-2 ring-orange-400/40 shadow-sm',
    };
  }
  if (dias === 28) {
    return {
      titulo: '28 DÍAS TRANSCURRIDOS',
      subetiqueta: 'Edad normativa 100%',
      className: 'bg-purple-700 text-white border-purple-800 ring-2 ring-purple-400/40 shadow-sm',
    };
  }

  // Cercanía (1 a 2 días antes de 7, 14, 21 o 28 días)
  const edadesClave = [7, 14, 21, 28];
  const proximaClave = edadesClave.find((edad) => edad - dias >= 1 && edad - dias <= 2);
  if (proximaClave !== undefined) {
    const faltan = proximaClave - dias;
    return {
      titulo: `${dias} DÍAS TRANSCURRIDOS`,
      subetiqueta: `Falta${faltan === 1 ? '' : 'n'} ${faltan}d para ${proximaClave}d`,
      className: 'bg-amber-100 text-amber-950 border-amber-400',
    };
  }

  if (dias > 28) {
    return {
      titulo: `${dias} DÍAS TRANSCURRIDOS`,
      subetiqueta: 'Curado > 28d',
      className: 'bg-slate-700 text-white border-slate-800',
    };
  }

  return {
    titulo: `${dias} DÍAS TRANSCURRIDOS`,
    className: 'bg-indigo-100 text-indigo-950 border-indigo-300',
  };
}

function formatearResistencia(raw: string | undefined): string {
  const txt = (raw || '210 kg/cm²').trim();
  if (/kg\/cm/i.test(txt)) return txt;
  return `${txt} kg/cm²`;
}

export const TiempoScreen: React.FC = () => {
  // Lista de muestras traídas DIRECTAMENTE desde el historial de Probetas
  const [muestras, setMuestras] = useState<MuestraProbetaCurado[]>([]);
  // Criterio de búsqueda en la parte superior: Nombre del Cliente / Obra / Código
  const [busquedaCliente, setBusquedaCliente] = useDraftState<string>('tiempo:busquedaCliente', '');
  const [notificacion, setNotificacion] = useState<string | null>(null);
  const [confirmandoEliminarId, setConfirmandoEliminarId] = useState<string | null>(null);

  const cargarDesdeProbetas = () => {
    const data = RoturasStorage.obtenerProbetasDesdeHistorialCompresion();
    setMuestras(data);
  };

  useEffect(() => {
    cargarDesdeProbetas();

    const handleActualizacion = () => {
      cargarDesdeProbetas();
    };

    window.addEventListener('civillab_history_updated', handleActualizacion);
    window.addEventListener('storage', handleActualizacion);
    window.addEventListener('focus', handleActualizacion);

    return () => {
      window.removeEventListener('civillab_history_updated', handleActualizacion);
      window.removeEventListener('storage', handleActualizacion);
      window.removeEventListener('focus', handleActualizacion);
    };
  }, []);

  const handleConfirmarEliminarMuestra = (id: string, codigo: string) => {
    RoturasStorage.eliminarMuestra(id);
    setConfirmandoEliminarId(null);
    cargarDesdeProbetas();
    setNotificacion(`Muestra ${codigo} eliminada.`);
    setTimeout(() => setNotificacion(null), 2500);
  };

  const handleToggleProbeta = (probetaId: string, estadoActual: boolean) => {
    RoturasStorage.setProbetaRoturada(probetaId, !estadoActual);
    cargarDesdeProbetas();
    setNotificacion(
      !estadoActual
        ? `Probeta ${probetaId} marcada como ENSAYADA`
        : `Probeta ${probetaId} en curado activo`
    );
    setTimeout(() => setNotificacion(null), 2500);
  };

  // Filtrado por cliente/obra/código y orden de MENOR A MAYOR TIEMPO (0 días arriba, 28+ abajo)
  const muestrasFiltradas = useMemo(() => {
    let list = [...muestras];

    if (busquedaCliente.trim()) {
      list = list.filter((m) =>
        coincideTextoBusqueda(
          `${m.cliente} ${m.elementosAFundir || m.obra} ${m.codigoMuestra} ${m.codigoDosificacion || ''}`,
          busquedaCliente
        )
      );
    }

    list.sort((a, b) => {
      if (a.edadDias !== b.edadDias) {
        return a.edadDias - b.edadDias; // MENOR A MAYOR TIEMPO
      }
      return b.fechaMoldeoDate.getTime() - a.fechaMoldeoDate.getTime();
    });

    return list;
  }, [muestras, busquedaCliente]);

  const sugerenciasTiempo = useMemo<AutocompleteSuggestion[]>(() => {
    const clientesMap = new Map<string, { label: string; count: number }>();
    const obrasMap = new Map<string, { label: string; count: number }>();
    const codSugs: AutocompleteSuggestion[] = [];

    muestras.forEach((m) => {
      const cli = (m.cliente || '').trim();
      const obra = (m.elementosAFundir || m.obra || '').trim();
      const cod = (m.codigoMuestra || '').trim();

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
      if (cod) {
        codSugs.push({
          id: `t_cod_${m.id}`,
          value: cod,
          label: cod,
          tipo: 'Código',
          secondaryText: `${cli}${obra ? ` • ${obra}` : ''}`,
        });
      }
    });

    const cliSugs: AutocompleteSuggestion[] = Array.from(clientesMap.entries())
      .map(([k, v]) => ({
        id: `t_cli_${k}`,
        value: v.label,
        label: v.label,
        tipo: 'Cliente',
        count: v.count,
        countSuffix: v.count === 1 ? 'muestra' : 'muestras',
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    const obraSugs: AutocompleteSuggestion[] = Array.from(obrasMap.entries())
      .map(([k, v]) => ({
        id: `t_obra_${k}`,
        value: v.label,
        label: v.label,
        tipo: 'Obra',
        count: v.count,
        countSuffix: v.count === 1 ? 'muestra' : 'muestras',
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    return [...cliSugs, ...obraSugs, ...codSugs];
  }, [muestras]);

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
      {/* Notificación inline */}
      {notificacion && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-emerald-900 flex items-center space-x-2 text-xs font-bold animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notificacion}</span>
        </div>
      )}

      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-700 text-white flex items-center justify-center shadow-xs">
            <Hourglass className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center space-x-2">
              <span>Tiempo: Control de Edades y Curado</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-mono font-bold border border-indigo-200">
                ASTM C31
              </span>
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              CivilLab JF • Hormiloja • Cronología de probetas sincronizadas desde moldeo • Menor a mayor tiempo
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={cargarDesdeProbetas}
          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg flex items-center space-x-1.5 transition-colors border border-slate-200 cursor-pointer"
          title="Recargar probetas desde el historial de Probetas"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Actualizar</span>
        </button>
      </div>

      {/* BUSCADOR TIPO GOOGLE EN TIEMPO REAL */}
      <div className="bg-white rounded-xl border-2 border-indigo-500/30 p-4 shadow-sm space-y-2">
        <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between gap-2 flex-wrap">
          <span className="flex items-center space-x-1.5">
            <Search className="w-4 h-4 text-indigo-600" />
            <span>BUSCAR POR NOMBRE DEL CLIENTE</span>
          </span>
          <span className="text-[11px] font-normal normal-case text-slate-400">
            Filtra por cliente, elemento o código en tiempo real
          </span>
        </label>

        <GoogleAutocompleteInput
          value={busquedaCliente}
          onChange={setBusquedaCliente}
          onSelectSuggestion={(sug) =>
            setBusquedaCliente(sug.isDefaultAllOption ? '' : sug.value)
          }
          onClear={() => setBusquedaCliente('')}
          allOption={{
            id: '__todas_las_muestras__',
            value: '',
            label: 'Todas las muestras registradas',
            count: muestras.length,
            countSuffix: muestras.length === 1 ? 'muestra' : 'muestras',
            isDefaultAllOption: true,
          }}
          activeSelectedValue={busquedaCliente}
          suggestions={sugerenciasTiempo}
          placeholder="Buscar por cliente, obra, elemento (ej. Piso) o código..."
          inputClassName="w-full pl-9 pr-9 py-2.5 bg-slate-50 border-2 border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white font-semibold"
          iconClassName="text-indigo-600"
          accentHighlightClassName="bg-indigo-50 text-indigo-950"
          emptyMessage="No se encontraron clientes, obras ni códigos que coincidan."
          maxDropdownItems={60}
        />

        {/* Indicador visual de ordenamiento de menor a mayor */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
          <div className="flex items-center space-x-1.5 text-indigo-950 font-medium">
            <ArrowDownUp className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>
              Orden de menor a mayor tiempo: <strong>0 días (hoy) arriba</strong> •{' '}
              <strong>28+ días abajo</strong>
            </span>
          </div>
          <span className="font-mono text-slate-500 font-bold">
            {muestrasFiltradas.length}{' '}
            {muestrasFiltradas.length === 1 ? 'muestra' : 'muestras'}
          </span>
        </div>
      </div>

      {/* LISTADO COMPACTO Y DESLIZABLE DE MUESTRAS */}
      {muestrasFiltradas.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">
            {busquedaCliente
              ? `No se encontraron muestras para "${busquedaCliente}"`
              : 'No hay probetas registradas'}
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {busquedaCliente
              ? 'Verifica el nombre o limpia la búsqueda para ver todas las muestras.'
              : 'Ve a la pestaña "Probetas", registra el muestreo de cilindros en obra y aparecerán aquí automáticamente.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 p-3 sm:p-4 shadow-xs">
          <div className="max-h-[540px] overflow-y-auto pr-1 space-y-2.5">
            {muestrasFiltradas.map((muestra) => {
              const badge = obtenerBadgeTiempoTranscurrido(muestra.edadDias);
              const todasRoturadas =
                muestra.probetas.length > 0 && muestra.probetas.every((p) => p.roturada);
              const elementoTxt = muestra.elementosAFundir || muestra.obra || 'No especificado';
              const tipoCilindroFmt = (muestra.tipoCilindro || '15×30 cm').replace(/x/gi, '×');
              const volumenTxt =
                muestra.volumenRequeridoM3 !== undefined &&
                String(muestra.volumenRequeridoM3).trim() !== ''
                  ? `${muestra.volumenRequeridoM3} m³`
                  : 'No indicado';
              const resistenciaTxt = formatearResistencia(muestra.resistenciaDiseno);
              const confirmandoEliminar = confirmandoEliminarId === muestra.id;

              return (
                <article
                  key={muestra.id}
                  className={`rounded-xl border p-3.5 transition-colors relative ${
                    todasRoturadas
                      ? 'bg-slate-50/90 border-slate-200'
                      : 'bg-white border-slate-200 hover:border-indigo-300 shadow-2xs'
                  }`}
                >
                  {/* 1) CABECERA: TIEMPO TRANSCURRIDO (PROTAGONISTA) + ELIMINAR DISCRETO */}
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-black tracking-tight ${badge.className}`}
                      >
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>{badge.titulo}</span>
                      </span>
                      {badge.subetiqueta && (
                        <span className="text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-1 rounded-md">
                          {badge.subetiqueta}
                        </span>
                      )}
                    </div>

                    {/* Botón discreto de eliminar en la esquina */}
                    <div className="shrink-0 flex items-center gap-1">
                      {confirmandoEliminar ? (
                        <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleConfirmarEliminarMuestra(muestra.id, muestra.codigoMuestra)
                            }
                            className="text-[11px] font-black text-rose-700 hover:underline cursor-pointer"
                          >
                            Eliminar
                          </button>
                          <span className="text-slate-300 text-[10px]">|</span>
                          <button
                            type="button"
                            onClick={() => setConfirmandoEliminarId(null)}
                            className="text-[11px] font-semibold text-slate-600 hover:underline cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmandoEliminarId(muestra.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="Eliminar muestra del seguimiento"
                          aria-label={`Eliminar muestra ${muestra.codigoMuestra}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 2) FECHA DE ELABORACIÓN (MOLDEO) + CÓDIGO DE MUESTRA */}
                  <div className="flex flex-wrap items-center gap-2 text-xs mb-1.5">
                    <span className="font-bold text-slate-700">
                      📅 Elaborado: {muestra.fechaMoldeoTexto}
                    </span>
                    <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                      {muestra.codigoMuestra}
                    </span>
                  </div>

                  {/* 3) PROPIETARIO / CLIENTE (NOMBRE COMPLETO EN NEGRITA) */}
                  <h2 className="text-sm sm:text-base font-black text-slate-900 leading-snug mb-2">
                    {muestra.cliente}
                  </h2>

                  {/* 4, 5, 6, 7) ELEMENTO, VOLUMEN, CANTIDAD DE PROBETAS, RESISTENCIA f'c */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 mb-2.5">
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold text-slate-500 uppercase flex items-center gap-1">
                        <Layers className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span>Elemento</span>
                      </span>
                      <span className="font-bold text-slate-900 block truncate" title={elementoTxt}>
                        {elementoTxt}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold text-slate-500 uppercase flex items-center gap-1">
                        <Box className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span>Volumen</span>
                      </span>
                      <span className="font-bold font-mono text-slate-900 block truncate">
                        {volumenTxt}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold text-slate-500 uppercase flex items-center gap-1">
                        <FlaskConical className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span>Probetas</span>
                      </span>
                      <span className="font-bold text-slate-900 block truncate">
                        {muestra.cantidadProbetas}{' '}
                        {muestra.cantidadProbetas === 1 ? 'probeta' : 'probetas'} ({tipoCilindroFmt})
                      </span>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold text-slate-500 uppercase flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span>Resistencia</span>
                      </span>
                      <span className="font-bold font-mono text-slate-900 block truncate">
                        f&apos;c {resistenciaTxt}
                      </span>
                    </div>
                  </div>

                  {/* 8) CONTROL INTERACTIVO DE PROBETAS ENSAYADAS (CONSERVAR TACHADO) */}
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {muestra.probetas.map((probeta) => (
                      <button
                        key={probeta.id}
                        type="button"
                        onClick={() => handleToggleProbeta(probeta.id, probeta.roturada)}
                        className={`px-2.5 py-1.5 rounded-lg border text-left flex items-center gap-2 transition-all cursor-pointer ${
                          probeta.roturada
                            ? 'bg-purple-50 border-purple-200 text-purple-950'
                            : 'bg-white border-slate-200 hover:border-indigo-400 text-slate-900 shadow-2xs'
                        }`}
                      >
                        {probeta.roturada ? (
                          <span className="w-4 h-4 rounded bg-purple-700 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        ) : (
                          <span className="w-4 h-4 rounded border-2 border-slate-300 bg-white shrink-0" />
                        )}

                        <span
                          className={`font-mono text-xs font-bold ${
                            probeta.roturada ? 'line-through text-slate-500' : 'text-slate-900'
                          }`}
                        >
                          {probeta.id}
                        </span>

                        <span
                          className={`text-[10px] font-bold ${
                            probeta.roturada ? 'text-purple-700' : 'text-emerald-700'
                          }`}
                        >
                          {probeta.roturada ? 'Ensayada' : 'En curado'}
                        </span>
                      </button>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
