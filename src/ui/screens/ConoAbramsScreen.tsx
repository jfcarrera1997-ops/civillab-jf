import React, { useState, useEffect, useMemo } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import { useAutoDateRefresh } from '../hooks/useAutoDateRefresh';
import { ConoAbramsEngine, AbramsResult } from '../../core/math/ConoAbramsEngine';
import { DosificacionResult } from '../../core/math/DosificacionEngine';
import { CivilLabExporter, AbramsPdfMetaExtra } from '../../core/export/CivilLabExporter';
import { HistoryStorage, HistoryItem, FotoRegistro } from '../../core/storage/HistoryStorage';
import {
  generarCodigoMuestra,
  limpiarBorradoresModulo,
} from '../../core/utils/codeGenerator';
import { formatearFechaHoraDMY } from '../../core/utils/dateFormatter';
import { construirDosifSnapshot, buscarDosificacionSnapshotPorCodigo } from '../../core/utils/traceabilityHelpers';
import { DetalleCalculoCard } from '../components/DetalleCalculoCard';
import { AbramsConeVisualizer } from '../components/AbramsConeVisualizer';
import { HistorialCalculosCard } from '../components/HistorialCalculosCard';
import { FotoCapturaCard } from '../components/FotoCapturaCard';
import { ResponsableEnsayoSelector } from '../components/ResponsableEnsayoSelector';
import { LimpiarDatosButton } from '../components/LimpiarDatosButton';
import { CampoBloqueadoDosificacion } from '../components/CampoBloqueadoDosificacion';
import {
  GoogleAutocompleteInput,
  AutocompleteSuggestion,
  coincideTextoBusqueda,
  normalizarTextoBusqueda,
} from '../components/GoogleAutocompleteInput';
import {
  CONDUCTORES_MIXER,
  CONDUCTOR_DEFECTO,
  NOMBRES_CONDUCTORES_COMPLETOS,
  normalizarNombreConductor,
  traducirConductorSiLegacy,
} from '../../core/utils/conductoresMixer';
import {
  Compass,
  AlertCircle,
  CheckCircle2,
  Dices,
  Truck,
  Save,
  Pencil,
  X,
  Check,
  Sparkles,
  FlaskConical,
  Lock,
  Clock,
  Droplets,
} from 'lucide-react';

interface ConoAbramsScreenProps {
  onIrADosificacion?: (dosificacionId?: string) => void;
}

export const ConoAbramsScreen: React.FC<ConoAbramsScreenProps> = ({ onIrADosificacion }) => {
  // Código aleatorio automático con fecha al final
  const [codigoMuestra, setCodigoMuestra] = useDraftState<string>('abrams:codigoMuestra', () => generarCodigoMuestra('SLUMP'));

  // Vinculación con Dosificación Oficial de Mezcla
  const [codigoDosificacion, setCodigoDosificacion] = useDraftState<string>('abrams:codigoDosificacion', '');
  const [dosificacionesDisponibles, setDosificacionesDisponibles] = useState<HistoryItem<DosificacionResult>[]>([]);
  const [dosificacionSeleccionada, setDosificacionSeleccionada] = useState<HistoryItem<DosificacionResult> | null>(null);
  const [busquedaCliente, setBusquedaCliente] = useDraftState<string>('abrams:busquedaCliente', '');

  // Cliente / Constructora y Ubicación de la Obra
  const [nombreCliente, setNombreCliente] = useDraftState<string>('abrams:nombreCliente', '');
  const [ubicacionObra, setUbicacionObra] = useDraftState<string>('abrams:ubicacionObra', '');

  // Elementos a fundir (reemplaza "Nombre de la Obra")
  const [elementosAFundir, setElementosAFundir] = useDraftState<string>('abrams:elementosAFundir', '');

  // Volumen de hormigón requerido por el cliente (m³)
  const [volumenRequeridoM3, setVolumenRequeridoM3] = useDraftState<string>('abrams:volumenRequeridoM3', '');

  // Resistencia de diseño f'c del hormigón
  const [resistenciaDiseno, setResistenciaDiseno] = useDraftState<string>('abrams:resistenciaDiseno', '210 kg/cm²');

  // Conductor / Camión Mixer: Santiago Alvarado, Diego Chicaiza, Fernando Medina o Personalizado
  const [mixer, setMixer] = useDraftState<string>('abrams:mixer', 'Santiago Alvarado');
  const [esMixerPersonalizado, setEsMixerPersonalizado] = useDraftState<boolean>('abrams:esMixerPersonalizado', false);

  const mixerActual = useMemo(() => {
    if (esMixerPersonalizado && !codigoDosificacion) {
      return traducirConductorSiLegacy(mixer) ?? mixer;
    }
    return normalizarNombreConductor(mixer, CONDUCTOR_DEFECTO);
  }, [mixer, esMixerPersonalizado, codigoDosificacion]);

  // Asentamiento medido en planta (cm) - Obligatorio
  const [asentamientoInput, setAsentamientoInput] = useDraftState<string>('abrams:asentamientoInput', '');

  // ID del registro cuando se está editando desde historial para actualizar sin duplicar
  const [editandoId, setEditandoId] = useDraftState<string | null>('abrams:editandoId', null);

  // Responsable técnico y Empresa Hormiloja
  const [elaboradorTipo, setElaboradorTipo] = useDraftState<'Ing. Juan F. Carrera' | 'otro'>('abrams:elaboradorTipo', 'Ing. Juan F. Carrera');
  const [elaboradorPersonalizado, setElaboradorPersonalizado] = useDraftState<string>('abrams:elaboradorPersonalizado', '');
  const [mensajeEdicion, setMensajeEdicion] = useState<string | null>(null);

  // Registro fotográfico del ensayo (medición con regla, cono invertido, descarga)
  const [fotos, setFotos] = useDraftState<FotoRegistro[]>('abrams:fotos', []);

  const [resultado, setResultado] = useState<AbramsResult | null>(null);
  const [fechaRegistro, setFechaRegistro] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardadoExitosoMsg, setGuardadoExitosoMsg] = useState<string | null>(null);
  const [historial, setHistorial] = useState<HistoryItem<AbramsResult>[]>([]);

  const elaboradoPor =
    elaboradorTipo === 'otro'
      ? (elaboradorPersonalizado.trim() || 'Ing. Juan F. Carrera')
      : 'Ing. Juan F. Carrera';

  useEffect(() => {
    refrescarHistorial();

    const handleActualizacion = () => {
      refrescarHistorial();
    };

    window.addEventListener('civillab_history_updated', handleActualizacion);
    window.addEventListener('storage', handleActualizacion);

    return () => {
      window.removeEventListener('civillab_history_updated', handleActualizacion);
      window.removeEventListener('storage', handleActualizacion);
    };
  }, []);

  const refrescarHistorial = () => {
    setHistorial(HistoryStorage.obtenerHistorial<AbramsResult>('abrams'));
    const dosifs = HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion');
    setDosificacionesDisponibles(dosifs);

    // Si hay una dosificación vinculada, refrescar los campos transferidos si fue actualizada
    if (codigoDosificacion) {
      const match = dosifs.find(
        (d) => (d.datosEntrada?.codigoMuestra || d.identificador.split('•')[0].trim()) === codigoDosificacion
      );
      if (match) {
        setDosificacionSeleccionada(match);
        setNombreCliente(match.datosEntrada?.cliente || '');
        setUbicacionObra(match.datosEntrada?.ubicacionObra || '');
        const elem = match.datosEntrada?.elementosAFundir || match.datosEntrada?.obra || '';
        setElementosAFundir(elem);
        const volObra =
          match.datosEntrada?.volumenTotalObraM3 ||
          match.resultado?.volumenTotalObraM3 ||
          match.datosEntrada?.volumenMezclaM3;
        setVolumenRequeridoM3(volObra ? String(volObra) : '');
        setResistenciaDiseno(match.datosEntrada?.resistenciaDiseno || '210 kg/cm²');
        const mixerDosif = match.datosEntrada?.mixer || match.resultado?.mixer;
        const mixerNorm = normalizarNombreConductor(mixerDosif, CONDUCTOR_DEFECTO);
        setMixer(mixerNorm);
        setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mixerNorm));
      }
    }
  };

  // Últimas 3 dosificaciones creadas
  const ultimasTresDosificaciones = useMemo(() => {
    return dosificacionesDisponibles.slice(0, 3);
  }, [dosificacionesDisponibles]);

  // Dosificaciones filtradas en tiempo real por búsqueda (insensible a mayúsculas, tildes y puntos)
  const dosificacionesFiltradas = useMemo(() => {
    if (!busquedaCliente.trim()) {
      return ultimasTresDosificaciones;
    }
    return dosificacionesDisponibles.filter((d: HistoryItem<DosificacionResult>) => {
      const cli = d.datosEntrada?.cliente || '';
      const elem = d.datosEntrada?.elementosAFundir || d.datosEntrada?.obra || '';
      const cod = d.datosEntrada?.codigoMuestra || d.identificador || '';
      const fc = d.datosEntrada?.resistenciaDiseno || '';
      return coincideTextoBusqueda(`${cli} ${elem} ${cod} ${fc}`, busquedaCliente);
    });
  }, [dosificacionesDisponibles, busquedaCliente, ultimasTresDosificaciones]);

  const sugerenciasDosificaciones = useMemo<AutocompleteSuggestion[]>(() => {
    const clientesMap = new Map<string, { label: string; count: number; items: HistoryItem<DosificacionResult>[] }>();
    const dosifSugs: AutocompleteSuggestion[] = [];

    dosificacionesDisponibles.forEach((dosif: HistoryItem<DosificacionResult>) => {
      const cod = dosif.datosEntrada?.codigoMuestra || dosif.identificador.split('•')[0].trim();
      const cli = (dosif.datosEntrada?.cliente || '').trim();
      const fc = dosif.datosEntrada?.resistenciaDiseno || '210 kg/cm²';
      const vol = dosif.datosEntrada?.volumenTotalObraM3 || dosif.datosEntrada?.volumenMezclaM3 || '';
      const elem = dosif.datosEntrada?.elementosAFundir || dosif.datosEntrada?.obra || '';

      if (cli) {
        const norm = normalizarTextoBusqueda(cli);
        if (norm) {
          const prev = clientesMap.get(norm);
          if (!prev) {
            clientesMap.set(norm, { label: cli, count: 1, items: [dosif] });
          } else {
            prev.count += 1;
            prev.items.push(dosif);
            if (cli.includes('.') && !prev.label.includes('.')) prev.label = cli;
          }
        }
      }

      dosifSugs.push({
        id: `dosif_${dosif.id}`,
        value: cod,
        label: cli ? `${cli} • ${cod}` : cod,
        tipo: 'Dosificación',
        secondaryText: `f'c: ${fc}${vol ? ` • ${vol} m³` : ''}${elem ? ` • ${elem}` : ''}`,
        payload: dosif,
      });
    });

    const clienteSugs: AutocompleteSuggestion[] = Array.from(clientesMap.entries())
      .map(([k, v]) => ({
        id: `dcli_${k}`,
        value: v.label,
        label: v.label,
        tipo: 'Cliente',
        count: v.count,
        countSuffix: v.count === 1 ? 'dosificación' : 'dosificaciones',
        payload: v.items.length === 1 ? v.items[0] : null,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    return [...clienteSugs, ...dosifSugs];
  }, [dosificacionesDisponibles]);

  const handleSeleccionarDosificacion = (itemOrCodigo: string | HistoryItem<DosificacionResult>) => {
    let match: HistoryItem<DosificacionResult> | undefined;
    if (typeof itemOrCodigo === 'string') {
      if (!itemOrCodigo) {
        setCodigoDosificacion('');
        setDosificacionSeleccionada(null);
        return;
      }
      match = dosificacionesDisponibles.find(
        (d: HistoryItem<DosificacionResult>) =>
          d.id === itemOrCodigo ||
          (d.datosEntrada?.codigoMuestra || d.identificador.split('•')[0].trim()) === itemOrCodigo
      );
    } else {
      match = itemOrCodigo;
    }

    if (match) {
      const cod = match.datosEntrada?.codigoMuestra || match.identificador.split('•')[0].trim();
      setCodigoDosificacion(cod);
      setDosificacionSeleccionada(match);

      setNombreCliente(match.datosEntrada?.cliente || '');
      setUbicacionObra(match.datosEntrada?.ubicacionObra || '');
      setElementosAFundir(match.datosEntrada?.elementosAFundir || match.datosEntrada?.obra || '');
      const volObra =
        match.datosEntrada?.volumenTotalObraM3 ||
        match.resultado?.volumenTotalObraM3 ||
        match.datosEntrada?.volumenMezclaM3;
      setVolumenRequeridoM3(volObra ? String(volObra) : '');
      setResistenciaDiseno(match.datosEntrada?.resistenciaDiseno || '210 kg/cm²');
      const mixerDosif = match.datosEntrada?.mixer || match.resultado?.mixer;
      const mixerNorm = normalizarNombreConductor(mixerDosif, CONDUCTOR_DEFECTO);
      setMixer(mixerNorm);
      setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mixerNorm));
    }
  };

  const nuevoCodigo = () => {
    setCodigoMuestra(generarCodigoMuestra('SLUMP'));
    setFotos([]);
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  const limpiarFormulario = () => {
    setEditandoId(null);
    setMensajeEdicion(null);
    setCodigoDosificacion('');
    setDosificacionSeleccionada(null);
    setBusquedaCliente('');
    setNombreCliente('');
    setUbicacionObra('');
    setElementosAFundir('');
    setVolumenRequeridoM3('');
    setResistenciaDiseno('210 kg/cm²');
    setMixer('Santiago Alvarado');
    setEsMixerPersonalizado(false);
    setAsentamientoInput('');
    setFotos([]);
    setResultado(null);
    setErrorMsg(null);
    setGuardadoExitosoMsg(null);
    setCodigoMuestra(generarCodigoMuestra('SLUMP'));
  };

  useAutoDateRefresh({
    codigoActual: codigoMuestra,
    isEditing: Boolean(editandoId),
    onDayChanged: () => {
      limpiarBorradoresModulo('abrams', ['elaboradorTipo', 'elaboradorPersonalizado']);
      limpiarFormulario();
    },
  });

  const cancelarEdicion = () => {
    limpiarFormulario();
  };

  const procesar = (guardar = true) => {
    if (!elementosAFundir.trim()) {
      setErrorMsg('Debe ingresar los elementos a fundir (ej: Zapatas, Columnas, Losa nivel +3.20).');
      setResultado(null);
      return;
    }

    const mixerFinal = mixerActual.trim();
    if (!mixerFinal) {
      setErrorMsg('Debe seleccionar o escribir el conductor del camión mixer.');
      setResultado(null);
      return;
    }

    const asen = parseFloat(asentamientoInput);
    if (isNaN(asen)) {
      setErrorMsg('Ingrese una medición de asentamiento válida en centímetros para la planta.');
      setResultado(null);
      return;
    }

    const res = ConoAbramsEngine.procesar({
      asentamientoCm: asen,
      asentamientoMinEspecificadoCm: null,
      asentamientoMaxEspecificadoCm: null,
    });

    if (res.ok) {
      setResultado(res.value);
      const fechaNow = formatearFechaHoraDMY(new Date());
      setFechaRegistro(fechaNow);
      setErrorMsg(null);
      setMensajeEdicion(null);

      if (guardar) {
        const dosifSnap = construirDosifSnapshot(dosificacionSeleccionada);
        const trazHumedad = dosifSnap?.trazabilidadHumedad;

        const clienteDesc = nombreCliente.trim() ? `${nombreCliente.trim()} • ` : '';
        const itemData = {
          identificador: `${codigoMuestra} • ${clienteDesc}${elementosAFundir.trim()}`,
          resumenPrincipal: `Planta: ${res.value.asentamientoCm.toFixed(1)} cm (${res.value.consistencia})`,
          resumenSecundario: `Cliente: ${nombreCliente.trim() || '-'} | Ubicación: ${ubicacionObra.trim() || '-'} | Conductor: ${mixerFinal}`,
          datosEntrada: {
            asentamiento: asentamientoInput,
            codigoDosificacion: codigoDosificacion.trim() || undefined,
            trazabilidadHumedad: trazHumedad,
            trazabilidadDosificacion: dosifSnap,
            ubicacionObra: ubicacionObra.trim(),
            mixer: mixerFinal,
            codigoMuestra,
            cliente: nombreCliente.trim(),
            elementosAFundir: elementosAFundir.trim(),
            obra: elementosAFundir.trim(),
            volumenRequeridoM3: volumenRequeridoM3.trim(),
            resistenciaDiseno: resistenciaDiseno.trim() || '210 kg/cm²',
            elaboradorTipo,
            elaboradorPersonalizado,
            elaboradoPor,
            empresaElaboradora: 'Hormiloja',
          },
          resultado: res.value,
          fotos: fotos.length > 0 ? [...fotos] : undefined,
        };

        const esEdicion = Boolean(editandoId);
        let registroGuardado: HistoryItem<AbramsResult> | undefined;
        if (editandoId) {
          const okAct = HistoryStorage.actualizarItem<AbramsResult>('abrams', editandoId, itemData);
          if (okAct) {
            registroGuardado = HistoryStorage.obtenerHistorial<AbramsResult>('abrams').find(
              (h) => h.id === editandoId
            );
          } else {
            registroGuardado = HistoryStorage.guardarItem<AbramsResult>('abrams', itemData);
          }
        } else {
          registroGuardado = HistoryStorage.guardarItem<AbramsResult>('abrams', itemData);
        }

        const fechaParaReporte = registroGuardado?.createdAt || registroGuardado?.fecha || fechaNow;
        const metaExtra: AbramsPdfMetaExtra = {
          codigoDosificacion: codigoDosificacion.trim() || dosifSnap?.codigoDosificacion || undefined,
          trazabilidadHumedad: trazHumedad,
          trazabilidadDosificacion: dosifSnap,
          modificaciones: registroGuardado?.modificaciones,
        };

        HistoryStorage.propagarActualizacionAbrams(
          codigoDosificacion.trim() || dosifSnap?.codigoDosificacion,
          nombreCliente.trim(),
          {
            codigoAbrams: codigoMuestra,
            fechaHora: fechaParaReporte,
            asentamientoObtenidoCm: res.value.asentamientoCm,
            asentamientoObtenidoMm: res.value.asentamientoMm,
            consistencia: res.value.consistencia,
            mixer: mixerFinal,
          }
        );

        refrescarHistorial();

        // Respaldo automático en PDF con trazabilidad completa
        void CivilLabExporter.exportarAbramsPdf(
          res.value,
          fechaParaReporte,
          mixerFinal,
          codigoMuestra,
          elementosAFundir.trim(),
          resistenciaDiseno.trim() || '210 kg/cm²',
          fotos,
          volumenRequeridoM3.trim(),
          elaboradoPor,
          'Hormiloja',
          nombreCliente.trim(),
          ubicacionObra.trim(),
          undefined,
          metaExtra
        );

        // Limpiar inputs dejando listo para el siguiente ensayo
        setAsentamientoInput('');
        setFotos([]);
        setCodigoMuestra(generarCodigoMuestra('SLUMP'));
        setEditandoId(null);

        setGuardadoExitosoMsg(
          esEdicion
            ? `¡Informe de ${nombreCliente.trim() || 'cliente'} actualizado y PDF generado!`
            : '¡Asentamiento guardado y reporte PDF respaldado! Campos limpios para nuevo ensayo.'
        );
        setTimeout(() => setGuardadoExitosoMsg(null), 4000);
      }
    } else {
      setErrorMsg(res.error);
      setResultado(null);
    }
  };

  const cargarDesdeHistorial = (item: HistoryItem<AbramsResult>) => {
    setEditandoId(item.id);
    if (item.datosEntrada) {
      setAsentamientoInput(item.datosEntrada.asentamiento ?? '');
      if (item.datosEntrada.codigoDosificacion) {
        const codDos = item.datosEntrada.codigoDosificacion;
        setCodigoDosificacion(codDos);
        const matchDos = dosificacionesDisponibles.find(
          (d) =>
            d.id === codDos ||
            (d.datosEntrada?.codigoMuestra || d.identificador.split('•')[0].trim()) === codDos
        );
        setDosificacionSeleccionada(matchDos || null);
      } else {
        setCodigoDosificacion('');
        setDosificacionSeleccionada(null);
      }
      setUbicacionObra(item.datosEntrada.ubicacionObra ?? '');
      const mixerGuardado = normalizarNombreConductor(item.datosEntrada.mixer, CONDUCTOR_DEFECTO);
      setMixer(mixerGuardado);
      setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mixerGuardado));
      setCodigoMuestra(item.datosEntrada.codigoMuestra ?? item.identificador.split('•')[0].trim());
      setElementosAFundir(item.datosEntrada.elementosAFundir ?? item.datosEntrada.obra ?? '');
      setNombreCliente(item.datosEntrada.cliente ?? '');
      setVolumenRequeridoM3(item.datosEntrada.volumenRequeridoM3 ?? '');
      setResistenciaDiseno(item.datosEntrada.resistenciaDiseno ?? '210 kg/cm²');
      if (item.datosEntrada.elaboradorTipo) {
        setElaboradorTipo(item.datosEntrada.elaboradorTipo as any);
      }
      if (item.datosEntrada.elaboradorPersonalizado) {
        setElaboradorPersonalizado(item.datosEntrada.elaboradorPersonalizado);
      }
    }
    if (item.fotos) {
      setFotos(item.fotos);
    } else {
      setFotos([]);
    }
    setResultado(item.resultado);
    setFechaRegistro(item.createdAt || item.fecha);
    setErrorMsg(null);
    const cli = item.datosEntrada?.cliente || item.identificador;
    setMensajeEdicion(
      `✏️ Editando ensayo de ${cli}. Al guardar, se actualizará este registro.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarDeHistorial = (id: string) => {
    HistoryStorage.eliminarItem('abrams', id);
    if (editandoId === id) {
      setEditandoId(null);
      setMensajeEdicion(null);
    }
    refrescarHistorial();
  };

  const vaciarHistorialModulo = () => {
    HistoryStorage.vaciarHistorial('abrams');
    setEditandoId(null);
    setMensajeEdicion(null);
    refrescarHistorial();
  };

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shadow-xs">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Control de Cono de Abrams (Asentamiento de Hormigón)
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              CivilLab JF • Hormiloja • Norma ASTM C143
            </p>
          </div>
        </div>

        {/* Generador de código aleatorio */}
        <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 rounded-lg border border-slate-200">
          <span className="text-[11px] text-slate-500 font-medium">Código:</span>
          <span className="text-xs font-bold font-mono text-amber-950">{codigoMuestra}</span>
          <button
            type="button"
            onClick={nuevoCodigo}
            className="p-1 text-slate-400 hover:text-amber-700 hover:bg-slate-200 rounded transition-colors"
            title="Generar nuevo código aleatorio automático"
          >
            <Dices className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Banner de Edición si se cargó con lápiz */}
      {mensajeEdicion && (
        <div className="p-3 bg-amber-50 border-2 border-amber-300 rounded-xl text-amber-900 text-xs flex items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center space-x-2">
            <Pencil className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-semibold">{mensajeEdicion}</span>
          </div>
          <button
            type="button"
            onClick={cancelarEdicion}
            className="flex items-center space-x-1 text-[11px] bg-amber-200/80 hover:bg-amber-300 text-amber-900 px-2 py-1 rounded-lg shrink-0 font-bold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancelar Edición</span>
          </button>
        </div>
      )}

      {/* Formulario */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        {/* Selector de Responsable Técnico y Empresa Hormiloja */}
        <ResponsableEnsayoSelector
          elaboradorTipo={elaboradorTipo}
          setElaboradorTipo={setElaboradorTipo}
          elaboradorPersonalizado={elaboradorPersonalizado}
          setElaboradorPersonalizado={setElaboradorPersonalizado}
        />

        {/* Botón superior Limpiar / Borrar datos */}
        <div className="flex justify-end">
          <LimpiarDatosButton onClick={limpiarFormulario} />
        </div>

        {/* VINCULACIÓN CON DOSIFICACIÓN OFICIAL (TRAZABILIDAD TOTAL) */}
        <div className="p-4 bg-gradient-to-br from-amber-50/70 via-orange-50/50 to-slate-50 rounded-2xl border-2 border-amber-300 shadow-sm space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shadow-xs">
                <FlaskConical className="w-4 h-4" />
              </div>
              <div>
                <label className="text-xs font-black text-amber-950 uppercase tracking-wider block">
                  Vincular con Dosificación Oficial de Mezcla
                </label>
                <p className="text-[11px] text-amber-800 font-medium">
                  Selecciona una de las últimas 3 dosificaciones o busca el cliente para autorellenar todos los datos.
                </p>
              </div>
            </div>
            <span className="text-[10px] bg-amber-200 text-amber-950 font-bold px-2.5 py-1 rounded-full border border-amber-300">
              ASTM C143 / ACI 211
            </span>
          </div>

          {/* BARRA DE BÚSQUEDA UNIFICADA TIPO GOOGLE */}
          <div>
            <GoogleAutocompleteInput
              value={busquedaCliente}
              onChange={setBusquedaCliente}
              onSelectSuggestion={(sug) => {
                if (sug.payload) {
                  handleSeleccionarDosificacion(sug.payload);
                }
                setBusquedaCliente(sug.value);
              }}
              onClear={() => setBusquedaCliente('')}
              suggestions={sugerenciasDosificaciones}
              activeSelectedValue={codigoDosificacion}
              placeholder="Buscar dosificación por cliente, obra o código..."
              inputClassName="w-full pl-9 pr-9 py-2.5 text-xs bg-white border-2 border-amber-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-amber-500 font-semibold text-slate-800 shadow-2xs"
              iconClassName="text-amber-700"
              accentHighlightClassName="bg-amber-50 text-amber-950"
              emptyMessage="No se encontraron dosificaciones que coincidan."
            />
            {busquedaCliente.trim() && (
              <p className="text-[10px] text-amber-800 font-medium mt-1">
                Mostrando {dosificacionesFiltradas.length} dosificación(es) encontrada(s) para &quot;{busquedaCliente}&quot;:
              </p>
            )}
          </div>

          {/* SELECCIÓN RÁPIDA: ÚLTIMAS 3 O TODAS LAS COINCIDENTES */}
          {dosificacionesFiltradas.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wide flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  {busquedaCliente.trim() ? 'Dosificaciones Coincidentes:' : 'Últimas 3 Dosificaciones:'}
                </span>
              </div>

              <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                {(busquedaCliente.trim() ? dosificacionesFiltradas : dosificacionesFiltradas.slice(0, 3)).map((dosif: HistoryItem<DosificacionResult>) => {
                  const cod =
                    dosif.datosEntrada?.codigoMuestra || dosif.identificador.split('•')[0].trim();
                  const cli = dosif.datosEntrada?.cliente || 'Sin cliente';
                  const fc = dosif.datosEntrada?.resistenciaDiseno || '';
                  const elem = dosif.datosEntrada?.elementosAFundir || dosif.datosEntrada?.obra || '';
                  const isSelected =
                    codigoDosificacion === cod || dosificacionSeleccionada?.id === dosif.id;

                  return (
                    <button
                      key={dosif.id}
                      type="button"
                      onClick={() => handleSeleccionarDosificacion(dosif)}
                      className={`w-full px-3 py-2.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                        isSelected
                          ? 'bg-amber-600 text-white border-amber-700 shadow-sm ring-2 ring-amber-400'
                          : 'bg-white hover:bg-amber-100/70 border-amber-200 text-slate-800 hover:border-amber-400'
                      }`}
                    >
                      <div className="flex items-start gap-1.5 w-full">
                        {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0 mt-0.5" />}
                        <span className="text-xs font-bold leading-snug break-words w-full">
                          {cli} • {cod}{fc ? ` • f'c ${fc}` : ''}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-mono flex items-center gap-1.5 flex-wrap ${
                          isSelected ? 'text-amber-100' : 'text-slate-500'
                        }`}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>Guardado: {formatearFechaHoraDMY(dosif.fecha)}</span>
                        {elem && <span>• {elem}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3 bg-white/80 rounded-xl border border-amber-200 text-xs text-center text-slate-500">
              No se encontraron dosificaciones que coincidan con &quot;{busquedaCliente}&quot;.
            </div>
          )}

          {/* 3. FICHA TÉCNICA DE MEZCLA VINCULADA */}
          {dosificacionSeleccionada && (
            <div className="p-3 bg-white rounded-xl border border-amber-300 text-xs shadow-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b border-amber-100 pb-1.5">
                <div className="flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0" />
                  <span className="font-black text-amber-950">
                    Dosificación Vinculada con Éxito ({codigoDosificacion})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCodigoDosificacion('');
                    setDosificacionSeleccionada(null);
                  }}
                  className="text-[11px] text-rose-600 hover:text-rose-800 font-bold underline cursor-pointer"
                >
                  Desvincular
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <span className="text-slate-500 block text-[10px]">Cliente:</span>
                  <strong className="text-slate-900 truncate block">
                    {nombreCliente || 'No indicado'}
                  </strong>
                </div>
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <span className="text-slate-500 block text-[10px]">Resistencia y Vol:</span>
                  <strong className="text-amber-900 block font-mono">
                    {resistenciaDiseno} • {volumenRequeridoM3 || '-'} m³
                  </strong>
                </div>
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <span className="text-slate-500 block text-[10px]">Elementos:</span>
                  <strong className="text-slate-900 truncate block">
                    {elementosAFundir || 'No indicado'}
                  </strong>
                </div>
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                  <span className="text-slate-500 block text-[10px]">Tipo de Grava:</span>
                  <strong className="text-emerald-900 truncate block">
                    {dosificacionSeleccionada.datosEntrada?.tipoGrava || 'Grava 3/4"'}
                  </strong>
                </div>
              </div>

              {(() => {
                const snap = construirDosifSnapshot(dosificacionSeleccionada);
                if (!snap) return null;
                const humArena = snap.trazabilidadHumedad?.arena?.humedadPct ?? snap.laboratorio?.humedadArenaPct;
                const humGrava = snap.trazabilidadHumedad?.grava?.humedadPct ?? snap.laboratorio?.humedadGravaPct;
                return (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px]">
                    {humArena !== undefined && (
                      <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-semibold">
                        Hum. Arena: {humArena.toFixed(2)}%
                      </span>
                    )}
                    {humGrava !== undefined && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                        Hum. Grava: {humGrava.toFixed(2)}%
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-rose-50 border border-rose-300 text-rose-800 font-black flex items-center gap-1 font-mono">
                      <Droplets className="w-3 h-3" />
                      Agua Ingresada en Máquina: {snap.aguaRealMaquinaL.toFixed(1)} L/m³
                    </span>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* BLOQUE 1: DATOS VINCULADOS DE DOSIFICACIÓN (TODOS REUNIDOS EN UN SOLO LUGAR) */}
        {/* ========================================================================= */}
        <div
          className={`p-4 rounded-2xl border-2 transition-all space-y-3.5 ${
            codigoDosificacion
              ? 'bg-slate-50 border-slate-300 shadow-xs'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
            <div className="flex items-center space-x-2">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shadow-xs ${
                  codigoDosificacion
                    ? 'bg-slate-700 text-white'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {codigoDosificacion ? <Lock className="w-4 h-4" /> : <FlaskConical className="w-4 h-4" />}
              </div>
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-2">
                  <span>1. Datos de Dosificación de Mezcla</span>
                  {codigoDosificacion && (
                    <span className="text-[10px] text-slate-600 bg-slate-100 font-semibold px-2 py-0.5 rounded-md border border-slate-200 flex items-center gap-1">
                      <Lock className="w-3 h-3 text-slate-500" /> Bloqueado (Desde Dosificación)
                    </span>
                  )}
                </h3>
              </div>
            </div>

            {codigoDosificacion && onIrADosificacion && (
              <button
                type="button"
                onClick={() => onIrADosificacion(dosificacionSeleccionada?.id)}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold rounded-lg transition-colors cursor-pointer text-xs border border-amber-300 shadow-2xs"
                title="Ir al módulo Dosificación para editar esta fórmula"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Modificar en Dosificación</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {codigoDosificacion ? (
              <>
                <CampoBloqueadoDosificacion
                  label="Cliente / Constructora"
                  value={nombreCliente}
                />
                <CampoBloqueadoDosificacion
                  label="Ubicación de la Obra"
                  value={ubicacionObra}
                />
                <CampoBloqueadoDosificacion
                  label="Elementos a Fundir"
                  required
                  value={elementosAFundir}
                />
                <CampoBloqueadoDosificacion
                  label="Volumen Requerido (m³)"
                  value={volumenRequeridoM3}
                  suffix="m³"
                />
                <CampoBloqueadoDosificacion
                  label="Resistencia f'c"
                  required
                  value={resistenciaDiseno}
                  className="md:col-span-2"
                />
                <CampoBloqueadoDosificacion
                  label="Camión Mixer / Conductor"
                  required
                  value={mixerActual}
                  className="md:col-span-2"
                />
              </>
            ) : (
              <>
                {/* 1. Cliente */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Cliente / Constructora</span>
                  </label>
                  <input
                    type="text"
                    value={nombreCliente}
                    onChange={(e) => setNombreCliente(e.target.value)}
                    placeholder="ej: Nombre del cliente o constructora..."
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold bg-white border-2 border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900"
                  />
                </div>

                {/* Ubicación de la Obra */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Ubicación de la Obra</span>
                  </label>
                  <input
                    type="text"
                    value={ubicacionObra}
                    onChange={(e) => setUbicacionObra(e.target.value)}
                    placeholder="ej: Av. Orillas del Zamora y Guayaquil, Loja"
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold bg-white border-2 border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900"
                  />
                </div>

                {/* 2. Elementos a fundir */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Elementos a Fundir <span className="text-rose-500">*</span></span>
                  </label>
                  <input
                    type="text"
                    value={elementosAFundir}
                    onChange={(e) => {
                      setElementosAFundir(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="ej: Zapatas aisladas, Vigas y Columnas, Losa nivel +3.20..."
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold bg-white border-2 border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900"
                  />
                </div>

                {/* 3. Volumen de Hormigón Requerido (m³) */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Volumen Requerido (m³)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={volumenRequeridoM3}
                      onChange={(e) => setVolumenRequeridoM3(e.target.value)}
                      placeholder="ej: 8.0, 16.5..."
                      className="w-full pl-3.5 pr-14 py-2.5 text-xs sm:text-sm rounded-lg font-semibold font-mono bg-white border-2 border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900"
                    />
                    <span className="absolute right-3.5 top-2.5 text-xs text-slate-500 font-bold">m³</span>
                  </div>
                </div>

                {/* 4. Resistencia de Diseño f'c */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Resistencia f&apos;c <span className="text-rose-500">*</span></span>
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {['210 kg/cm²', '240 kg/cm²', '280 kg/cm²', '350 kg/cm²'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setResistenciaDiseno(preset)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                          resistenciaDiseno === preset
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={resistenciaDiseno}
                    onChange={(e) => setResistenciaDiseno(e.target.value)}
                    placeholder="ej: 210 kg/cm², 280 kg/cm²..."
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold font-mono bg-white border-2 border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900"
                  />
                </div>

                {/* 5. Camión Mixer / Conductor */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Camión Mixer / Conductor <span className="text-rose-500">*</span></span>
                  </label>
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      {CONDUCTORES_MIXER.map((cond) => (
                        <button
                          key={cond.completo}
                          type="button"
                          onClick={() => {
                            setEsMixerPersonalizado(false);
                            setMixer(cond.completo);
                          }}
                          className={`py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                            !esMixerPersonalizado && mixerActual === cond.completo
                              ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                          }`}
                        >
                          <Truck className="w-3.5 h-3.5 shrink-0" />
                          <span>{cond.corto}</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setEsMixerPersonalizado(true);
                          if (NOMBRES_CONDUCTORES_COMPLETOS.includes(mixerActual)) {
                            setMixer('');
                          }
                        }}
                        className={`py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                          esMixerPersonalizado
                            ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        <span>Personalizado</span>
                      </button>
                    </div>
                    {esMixerPersonalizado && (
                      <input
                        type="text"
                        value={mixer}
                        onChange={(e) => setMixer(e.target.value)}
                        placeholder="Escribe el nombre completo del conductor o mixer..."
                        className="w-full px-3.5 py-2 text-xs sm:text-sm bg-white border-2 border-amber-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-semibold text-slate-900"
                      />
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* BLOQUE 2: DATOS EDITABLES EN OBRA Y REGISTRO DE ENSAYO (100% EDITABLES) */}
        {/* ========================================================================= */}
        <div className="p-4 rounded-2xl border-2 border-amber-300 bg-amber-50/30 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-amber-200/80">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shadow-xs">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-950 flex items-center gap-2">
                  <span>2. Datos de Ensayo en Obra (Medición de Asentamiento ASTM C143)</span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold px-2 py-0.5 rounded-full">
                    Editable en Obra
                  </span>
                </h3>
              </div>
            </div>
          </div>

          {/* Medición de Asentamiento en Planta */}
          <div className="space-y-1.5 bg-white p-3.5 rounded-xl border-2 border-amber-300">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className="block text-xs font-bold text-slate-900 uppercase tracking-wider">
                Asentamiento en Planta <span className="text-rose-500">*</span>
              </label>
              <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-bold">
                Obligatorio (Salida)
              </span>
            </div>
            <div className="relative">
              <input
                type="number"
                step="any"
                value={asentamientoInput}
                onChange={(e) => {
                  setAsentamientoInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="ej: 8.5"
                className="w-full pl-3 pr-10 py-2 text-base bg-amber-50/40 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono font-bold text-slate-900"
              />
              <span className="absolute right-3 top-2.5 text-xs text-slate-500 font-bold">cm</span>
            </div>
            <div className="flex gap-1.5 pt-0.5">
              {['4.0', '8.5', '12.0'].map((hab) => (
                <button
                  key={hab}
                  type="button"
                  onClick={() => setAsentamientoInput(hab)}
                  className="px-2.5 py-0.5 rounded bg-slate-100 hover:bg-amber-100 text-slate-700 text-[10px] font-semibold border border-slate-200 cursor-pointer"
                >
                  {hab} cm
                </button>
              ))}
            </div>
          </div>

          {/* Registro Fotográfico del Ensayo de Asentamiento */}
          <div className="pt-2 border-t border-amber-200/60">
            <FotoCapturaCard
              titulo="Registro Fotográfico de Asentamiento"
              subtitulo="Carga fotos del ensayo desde tu dispositivo e ingresa una descripción opcional"
              categoriasSugeridas={[
                'Asentamiento en Planta',
              ]}
              fotos={fotos}
              onChange={setFotos}
              colorTema="amber"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => procesar(true)}
          className="w-full py-4 px-6 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm uppercase tracking-wider rounded-xl shadow-xl hover:shadow-2xl hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center space-x-3 border-2 border-emerald-300 ring-4 ring-emerald-400/30 cursor-pointer"
        >
          <Save className="w-5 h-5 text-emerald-100" />
          <span>
            {editandoId
              ? 'ACTUALIZAR ENSAYO Y GENERAR PDF'
              : 'REGISTRAR, GUARDAR Y RESPALDAR PDF'}
          </span>
        </button>

        {guardadoExitosoMsg && (
          <div className="p-3 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
            <span>{guardadoExitosoMsg}</span>
          </div>
        )}
      </div>

      {/* Resultados de Cono de Abrams */}
      {resultado && (
        <div className="space-y-4">
          <div
            className="rounded-xl p-5 border border-emerald-300/80 shadow-xs"
            style={{ backgroundColor: '#E2F1E7' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-800" />
                <h3 className="font-bold text-base tracking-tight" style={{ color: '#1B4D3E' }}>
                  Asentamiento: {resultado.asentamientoCm.toFixed(1)} cm ({resultado.asentamientoMm.toFixed(0)} mm)
                </h3>
              </div>
              <div className="flex items-center space-x-2 text-xs text-emerald-900 font-mono">
                <span className="bg-emerald-200/80 px-2 py-0.5 rounded font-bold">{codigoMuestra}</span>
                <span className="font-bold">{mixerActual}</span>
                <span>{fechaRegistro}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-200 text-xs text-emerald-950">
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold mb-0.5">
                  Elementos a fundir
                </span>
                <span className="text-sm font-bold text-slate-900">{elementosAFundir.trim() || 'No indicados'}</span>
              </div>
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold mb-0.5">
                  Volumen Hormigón
                </span>
                <span className="text-sm font-bold text-slate-900">
                  {volumenRequeridoM3 ? `${volumenRequeridoM3} m³` : 'No indicado'}
                </span>
              </div>
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold mb-0.5">
                  Consistencia
                </span>
                <span className="text-sm font-bold text-slate-900">{resultado.consistencia}</span>
              </div>
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold mb-0.5">
                  Descarga Verificada
                </span>
                <span className="text-sm font-bold text-slate-900 flex items-center space-x-1">
                  <Truck className="w-4 h-4 text-amber-600 inline mr-1" />
                  Hormiloja • {mixerActual}
                </span>
              </div>
            </div>
          </div>

          {/* Gráfico visual del cono de Abrams con el asentamiento real */}
          <AbramsConeVisualizer
            asentamientoCm={resultado.asentamientoCm}
            consistencia={resultado.consistencia}
          />

          {/* Detalle Matemático SSOT */}
          <DetalleCalculoCard detalleText={resultado.detalleCalculo} />
        </div>
      )}

      {/* Historial con descarga directa por fila, Lápiz para editar y Ojo para inspección */}
      <HistorialCalculosCard<AbramsResult>
        moduloNombre="Cono de Abrams"
        items={historial}
        onCargar={cargarDesdeHistorial}
        onEliminar={eliminarDeHistorial}
        onVaciar={vaciarHistorialModulo}
        onExportarPdf={async (item) => {
          const dosifSnap =
            item.datosEntrada?.trazabilidadDosificacion ||
            buscarDosificacionSnapshotPorCodigo(item.datosEntrada?.codigoDosificacion, item.datosEntrada?.cliente);
          await CivilLabExporter.exportarAbramsPdf(
            item.resultado,
            item.createdAt || item.fecha,
            normalizarNombreConductor(item.datosEntrada?.mixer as any, CONDUCTOR_DEFECTO),
            item.datosEntrada?.codigoMuestra || item.identificador.split('•')[0].trim(),
            item.datosEntrada?.elementosAFundir || item.datosEntrada?.obra || 'Control en Obra',
            item.datosEntrada?.resistenciaDiseno || '210 kg/cm²',
            item.fotos,
            item.datosEntrada?.volumenRequeridoM3,
            item.datosEntrada?.elaboradoPor || 'Ing. Juan F. Carrera',
            'Hormiloja',
            item.datosEntrada?.cliente,
            item.datosEntrada?.ubicacionObra,
            undefined,
            {
              codigoDosificacion: item.datosEntrada?.codigoDosificacion || dosifSnap?.codigoDosificacion,
              trazabilidadHumedad: item.datosEntrada?.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
              trazabilidadDosificacion: dosifSnap,
              modificaciones: item.modificaciones,
            }
          );
        }}
        onExportarCsv={(item) => {
          const dosifSnap =
            item.datosEntrada?.trazabilidadDosificacion ||
            buscarDosificacionSnapshotPorCodigo(item.datosEntrada?.codigoDosificacion, item.datosEntrada?.cliente);
          CivilLabExporter.exportarAbramsCsv(
            item.resultado,
            item.createdAt || item.fecha,
            normalizarNombreConductor(item.datosEntrada?.mixer as any, CONDUCTOR_DEFECTO),
            item.datosEntrada?.codigoMuestra || item.identificador.split('•')[0].trim(),
            item.datosEntrada?.elementosAFundir || item.datosEntrada?.obra || 'Control en Obra',
            item.datosEntrada?.resistenciaDiseno || '210 kg/cm²',
            item.datosEntrada?.volumenRequeridoM3,
            item.datosEntrada?.elaboradoPor || 'Ing. Juan F. Carrera',
            'Hormiloja',
            {
              codigoDosificacion: item.datosEntrada?.codigoDosificacion || dosifSnap?.codigoDosificacion,
              trazabilidadHumedad: item.datosEntrada?.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
              trazabilidadDosificacion: dosifSnap,
              modificaciones: item.modificaciones,
            }
          );
        }}
        badgeColorClass="bg-amber-100 text-amber-800 border-amber-200"
      />
    </div>
  );
};
