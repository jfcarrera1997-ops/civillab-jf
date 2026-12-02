import React, { useState, useEffect, useMemo } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import { useAutoDateRefresh } from '../hooks/useAutoDateRefresh';
import {
  MoldeoProbetasData,
  DensidadFrescoData,
  CivilLabExporter,
  normalizarTipoCilindro,
  obtenerVolumenNominalCilindroC138,
  clasificarFotosProbetas,
} from '../../core/export/CivilLabExporter';
import { HistoryStorage, HistoryItem, FotoRegistro } from '../../core/storage/HistoryStorage';
import { DosificacionResult } from '../../core/math/DosificacionEngine';
import { AbramsResult } from '../../core/math/ConoAbramsEngine';
import { generarCodigoMuestra, limpiarBorradoresModulo } from '../../core/utils/codeGenerator';
import {
  construirDosifSnapshot,
  construirAbramsSnapshot,
  buscarDosificacionSnapshotPorCodigo,
  buscarAbramsSnapshotVinculado,
  resolverAbramsSeguroParaEnsayo,
} from '../../core/utils/traceabilityHelpers';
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
import { formatearFechaHoraDMY } from '../../core/utils/dateFormatter';
import {
  CONDUCTORES_MIXER,
  CONDUCTOR_DEFECTO,
  NOMBRES_CONDUCTORES_COMPLETOS,
  normalizarNombreConductor,
  traducirConductorSiLegacy,
} from '../../core/utils/conductoresMixer';
import {
  Building2,
  Save,
  CheckCircle2,
  AlertCircle,
  Truck,
  Dices,
  Pencil,
  FlaskConical,
  Check,
  Sparkles,
  X,
  Lock,
  Clock,
  Compass,
  Droplets,
  Scale,
  AlertTriangle,
} from 'lucide-react';

export interface CompresionScreenProps {
  dosificacionInicial?: {
    codigo: string;
    cliente: string;
    fc: string;
    elementos?: string;
    volumenM3?: string;
    tipoGrava?: string;
    ubicacionObra?: string;
    mixer?: string;
  };
  onIrADosificacion?: (dosificacionId?: string) => void;
}

export const CompresionScreen: React.FC<CompresionScreenProps> = ({
  dosificacionInicial,
  onIrADosificacion,
}) => {
  // Código aleatorio generado automáticamente con fecha al final
  const [codigoMuestra, setCodigoMuestra] = useDraftState<string>('comp:codigoMuestra', () => generarCodigoMuestra('PROB'));

  // Vinculación con Dosificación Oficial de Mezcla y Cono de Abrams
  const [codigoDosificacion, setCodigoDosificacion] = useDraftState<string>('comp:codigoDosificacion', dosificacionInicial?.codigo || '');
  const [dosificacionesDisponibles, setDosificacionesDisponibles] = useState<HistoryItem<DosificacionResult>[]>([]);
  const [dosificacionSeleccionada, setDosificacionSeleccionada] = useState<HistoryItem<DosificacionResult> | null>(null);
  const [codigoAbrams, setCodigoAbrams] = useDraftState<string>('comp:codigoAbrams', '');
  const [abramsDisponibles, setAbramsDisponibles] = useState<HistoryItem<AbramsResult>[]>([]);
  const [busquedaCliente, setBusquedaCliente] = useDraftState<string>('comp:busquedaCliente', '');

  // Tipo de Grava traído de la dosificación
  const [tipoGrava, setTipoGrava] = useDraftState<string>('comp:tipoGrava', dosificacionInicial?.tipoGrava || '');

  // Campo: Nombre del Cliente o Constructora y Ubicación de la Obra
  const [nombreCliente, setNombreCliente] = useDraftState<string>('comp:nombreCliente', dosificacionInicial?.cliente || '');
  const [ubicacionObra, setUbicacionObra] = useDraftState<string>('comp:ubicacionObra', dosificacionInicial?.ubicacionObra || '');

  // Elementos a fundir (reemplaza "Nombre de la Obra")
  const [elementosAFundir, setElementosAFundir] = useDraftState<string>('comp:elementosAFundir', dosificacionInicial?.elementos || '');

  // Volumen de hormigón requerido por el cliente en m³
  const [volumenRequeridoM3, setVolumenRequeridoM3] = useDraftState<string>('comp:volumenRequeridoM3', dosificacionInicial?.volumenM3 || '');

  // Conductor / Camión Mixer: Santiago Alvarado, Diego Chicaiza, Fernando Medina o Personalizado
  const [mixer, setMixer] = useDraftState<string>('comp:mixer', CONDUCTOR_DEFECTO);
  const [esMixerPersonalizado, setEsMixerPersonalizado] = useDraftState<boolean>('comp:esMixerPersonalizado', false);

  const mixerActual = useMemo(() => {
    if (esMixerPersonalizado && !codigoDosificacion) {
      return traducirConductorSiLegacy(mixer) ?? mixer;
    }
    return normalizarNombreConductor(mixer, CONDUCTOR_DEFECTO);
  }, [mixer, esMixerPersonalizado, codigoDosificacion]);

  // Cantidad de probetas a moldear
  const [cantidadProbetasInput, setCantidadProbetasInput] = useDraftState<string>('comp:cantidadProbetasInput', '2');

  // Tipo de cilindro moldeado (15x30 cm estándar o 10x20 cm pequeño)
  const [tipoCilindro, setTipoCilindro] = useDraftState<'15x30 cm' | '10x20 cm' | '15 cm' | '30 cm'>('comp:tipoCilindro', '15x30 cm');

  // Observaciones adicionales
  const [elementoEstructural, setElementoEstructural] = useDraftState<string>('comp:elementoEstructural', '');

  // Resistencia de diseño f'c del hormigón
  const [resistenciaDiseno, setResistenciaDiseno] = useDraftState<string>('comp:resistenciaDiseno', dosificacionInicial?.fc || '210 kg/cm²');

  // Responsable y Empresa Hormiloja
  const [elaboradorTipo, setElaboradorTipo] = useDraftState<'Ing. Juan F. Carrera' | 'otro'>('comp:elaboradorTipo', 'Ing. Juan F. Carrera');
  const [elaboradorPersonalizado, setElaboradorPersonalizado] = useDraftState<string>('comp:elaboradorPersonalizado', '');
  const [mensajeEdicion, setMensajeEdicion] = useState<string | null>(null);

  // Registro fotográfico del muestreo (Bloque 1: Moldeo) y de Densidad en Balanza (Bloque 2)
  const [fotos, setFotos] = useDraftState<FotoRegistro[]>('comp:fotos', []);
  const [fotosDensidad, setFotosDensidad] = useDraftState<FotoRegistro[]>('comp:fotosDensidad', []);

  // Densidad opcional de probeta en fresco (ASTM C138)
  const [calcularDensidad, setCalcularDensidad] = useDraftState<boolean>('comp:calcularDensidad', false);
  const [densidadProbetaLetra, setDensidadProbetaLetra] = useDraftState<string>('comp:densidadProbetaLetra', 'A');
  const [densidadMetodo, setDensidadMetodo] = useDraftState<'tara_y_muestra' | 'balanza_tarada'>('comp:densidadMetodo', 'tara_y_muestra');
  const [pesoMoldeVacioG, setPesoMoldeVacioG] = useDraftState<string>('comp:pesoMoldeVacioG', '');
  const [pesoMoldeMasHormigonG, setPesoMoldeMasHormigonG] = useDraftState<string>('comp:pesoMoldeMasHormigonG', '');
  const [pesoNetoTaradoG, setPesoNetoTaradoG] = useDraftState<string>('comp:pesoNetoTaradoG', '');

  // Estado de registro guardado
  const [registroGuardado, setRegistroGuardado] = useState<MoldeoProbetasData | null>(null);
  const [fechaGuardado, setFechaGuardado] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardadoExitosoMsg, setGuardadoExitosoMsg] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useDraftState<string | null>('comp:editandoId', null);
  const [historial, setHistorial] = useState<HistoryItem<MoldeoProbetasData>[]>([]);

  const elaboradoPor =
    elaboradorTipo === 'otro'
      ? (elaboradorPersonalizado.trim() || 'Ing. Juan F. Carrera')
      : 'Ing. Juan F. Carrera';

  const cantidadProbetasActual = useMemo(() => {
    const parsed = parseInt(cantidadProbetasInput, 10);
    return isNaN(parsed) || parsed < 1 ? 2 : parsed;
  }, [cantidadProbetasInput]);

  const probetasDisponiblesDensidad = useMemo(() => {
    return Array.from({ length: cantidadProbetasActual }, (_, i) => {
      const letra = String.fromCharCode(65 + (i % 26));
      return {
        letra,
        codigo: `${codigoMuestra}-${letra}`,
        label: `Probeta ${letra} (${codigoMuestra}-${letra})`,
      };
    });
  }, [cantidadProbetasActual, codigoMuestra]);

  useEffect(() => {
    if (!probetasDisponiblesDensidad.some((p) => p.letra === densidadProbetaLetra)) {
      setDensidadProbetaLetra('A');
    }
  }, [probetasDisponiblesDensidad, densidadProbetaLetra]);

  const volumenNominalDensidad = useMemo(
    () => obtenerVolumenNominalCilindroC138(tipoCilindro),
    [tipoCilindro]
  );

  const densidadCalculada = useMemo<{
    masaNetaG: number | null;
    densidadKgM3: number | null;
    densidadGCm3: number | null;
    fueraDeRangoNormal: boolean;
    errorPeso: string | null;
  }>(() => {
    if (!calcularDensidad) {
      return { masaNetaG: null, densidadKgM3: null, densidadGCm3: null, fueraDeRangoNormal: false, errorPeso: null };
    }

    let masaNeta: number | null = null;
    let errorPeso: string | null = null;

    if (densidadMetodo === 'tara_y_muestra') {
      const pVacio = parseFloat(pesoMoldeVacioG);
      const pLleno = parseFloat(pesoMoldeMasHormigonG);
      if (pesoMoldeVacioG.trim() && pesoMoldeMasHormigonG.trim()) {
        if (isNaN(pVacio) || pVacio < 0 || isNaN(pLleno) || pLleno <= 0) {
          errorPeso = 'Ingresa valores numéricos válidos para el molde y el hormigón.';
        } else if (pLleno <= pVacio) {
          errorPeso = 'El peso de Molde + Hormigón debe ser mayor al peso del molde vacío.';
        } else {
          masaNeta = pLleno - pVacio;
        }
      }
    } else {
      const pNeto = parseFloat(pesoNetoTaradoG);
      if (pesoNetoTaradoG.trim()) {
        if (isNaN(pNeto) || pNeto <= 0) {
          errorPeso = 'El peso neto del hormigón debe ser mayor a 0 g.';
        } else {
          masaNeta = pNeto;
        }
      }
    }

    if (masaNeta === null || masaNeta <= 0) {
      return { masaNetaG: null, densidadKgM3: null, densidadGCm3: null, fueraDeRangoNormal: false, errorPeso };
    }

    const dGCm3 = masaNeta / volumenNominalDensidad.volumenCm3;
    const dKgM3 = dGCm3 * 1000;
    const fueraDeRangoNormal = dKgM3 < 2200 || dKgM3 > 2500;

    return {
      masaNetaG: masaNeta,
      densidadKgM3: dKgM3,
      densidadGCm3: dGCm3,
      fueraDeRangoNormal,
      errorPeso: null,
    };
  }, [
    calcularDensidad,
    densidadMetodo,
    pesoMoldeVacioG,
    pesoMoldeMasHormigonG,
    pesoNetoTaradoG,
    volumenNominalDensidad.volumenCm3,
  ]);

  const categoriasFotosMoldeo = useMemo(() => ['Moldeo y Enrasado de Cilindros'], []);
  const categoriasFotosDensidad = useMemo(
    () => ['Molde + Hormigón en Balanza', 'Molde Vacío (Tara)'],
    []
  );

  useAutoDateRefresh({
    codigoActual: codigoMuestra,
    isEditing: Boolean(editandoId),
    onDayChanged: () => {
      limpiarBorradoresModulo('comp', ['elaboradorTipo', 'elaboradorPersonalizado']);
      limpiarFormulario();
    },
  });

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
  }, [dosificacionInicial]);

  const refrescarHistorial = () => {
    setHistorial(HistoryStorage.obtenerHistorial<MoldeoProbetasData>('compresion'));
    const dosifs = HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion');
    setDosificacionesDisponibles(dosifs);
    const conos = HistoryStorage.obtenerHistorial<AbramsResult>('abrams');
    setAbramsDisponibles(conos);

    if (dosificacionInicial?.codigo) {
      const match = dosifs.find((d: HistoryItem<DosificacionResult>) =>
        (d.datosEntrada?.codigoMuestra || d.identificador).includes(dosificacionInicial.codigo)
      );
      if (match) {
        handleSeleccionarDosificacion(match, conos);
      } else {
        setCodigoDosificacion(dosificacionInicial.codigo);
        if (dosificacionInicial.cliente) setNombreCliente(dosificacionInicial.cliente);
        if (dosificacionInicial.ubicacionObra) setUbicacionObra(dosificacionInicial.ubicacionObra);
        if (dosificacionInicial.fc) setResistenciaDiseno(dosificacionInicial.fc);
        if (dosificacionInicial.elementos) setElementosAFundir(dosificacionInicial.elementos);
        if (dosificacionInicial.volumenM3) setVolumenRequeridoM3(dosificacionInicial.volumenM3);
        if (dosificacionInicial.tipoGrava) setTipoGrava(dosificacionInicial.tipoGrava);
        if (dosificacionInicial.mixer) {
          const mNorm = normalizarNombreConductor(dosificacionInicial.mixer);
          setMixer(mNorm);
          setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mNorm));
        }
      }
    } else if (codigoDosificacion) {
      // Si ya hay dosificación seleccionada y fue modificada en DosificacionesScreen, refrescar
      const match = dosifs.find(
        (d) => (d.datosEntrada?.codigoMuestra || d.identificador.split('•')[0].trim()) === codigoDosificacion
      );
      if (match) {
        setDosificacionSeleccionada(match);
        setNombreCliente(match.datosEntrada?.cliente || '');
        setUbicacionObra(match.datosEntrada?.ubicacionObra || '');
        setResistenciaDiseno(match.datosEntrada?.resistenciaDiseno || '210 kg/cm²');
        const elem = match.datosEntrada?.elementosAFundir || match.datosEntrada?.obra || '';
        setElementosAFundir(elem);
        const volObra =
          match.datosEntrada?.volumenTotalObraM3 ||
          match.resultado?.volumenTotalObraM3 ||
          match.datosEntrada?.volumenMezclaM3;
        setVolumenRequeridoM3(volObra ? String(volObra) : '');
        const conoMatch = conos.find(
          (c: any) =>
            c.datosEntrada?.codigoDosificacion &&
            c.datosEntrada.codigoDosificacion === codigoDosificacion
        );
        if (conoMatch) {
          const conoCod = conoMatch.datosEntrada?.codigoMuestra || conoMatch.identificador.split('•')[0].trim();
          if (!codigoAbrams || !conos.some((c: any) => (c.datosEntrada?.codigoMuestra || c.identificador.split('•')[0].trim()) === codigoAbrams)) {
            setCodigoAbrams(conoCod);
          }
        } else {
          setCodigoAbrams('');
        }
        const mixerHeredado = match.datosEntrada?.mixer || match.resultado?.mixer || conoMatch?.datosEntrada?.mixer;
        const mNorm = normalizarNombreConductor(mixerHeredado, CONDUCTOR_DEFECTO);
        setMixer(mNorm);
        setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mNorm));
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
      const tg = d.datosEntrada?.tipoGrava || d.resultado?.tipoGrava || '';
      const fc = d.datosEntrada?.resistenciaDiseno || '';
      return coincideTextoBusqueda(`${cli} ${elem} ${cod} ${tg} ${fc}`, busquedaCliente);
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
        id: `cdosif_${dosif.id}`,
        value: cod,
        label: cli ? `${cli} • ${cod}` : cod,
        tipo: 'Dosificación',
        secondaryText: `f'c: ${fc}${vol ? ` • ${vol} m³` : ''}${elem ? ` • ${elem}` : ''}`,
        payload: dosif,
      });
    });

    const clienteSugs: AutocompleteSuggestion[] = Array.from(clientesMap.entries())
      .map(([k, v]) => ({
        id: `ccli_${k}`,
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

  const handleSeleccionarDosificacion = (
    itemOrCodigo: string | HistoryItem<DosificacionResult>,
    conosLista?: HistoryItem<AbramsResult>[]
  ) => {
    let match: HistoryItem<DosificacionResult> | undefined;
    if (typeof itemOrCodigo === 'string') {
      if (!itemOrCodigo) {
        setCodigoDosificacion('');
        setDosificacionSeleccionada(null);
        setCodigoAbrams('');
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

      // Traer la información desde el módulo Dosificación ya cargada:
      // 1. Cliente
      setNombreCliente(match.datosEntrada?.cliente || '');
      // Ubicación de la obra
      setUbicacionObra(match.datosEntrada?.ubicacionObra || '');
      // 2. Elementos a fundir
      const elem = match.datosEntrada?.elementosAFundir || match.datosEntrada?.obra || '';
      setElementosAFundir(elem);
      // 3. Resistencia de diseño f'c
      setResistenciaDiseno(match.datosEntrada?.resistenciaDiseno || '210 kg/cm²');
      // 4. Metros cúbicos (priorizar Volumen Total de Obra)
      const volObra =
        match.datosEntrada?.volumenTotalObraM3 ||
        match.resultado?.volumenTotalObraM3 ||
        match.datosEntrada?.volumenMezclaM3;
      setVolumenRequeridoM3(volObra ? String(volObra) : '');
      // 5. Tipo de Grava
      const tg =
        match.datosEntrada?.tipoGrava ||
        match.datosEntrada?.materiales?.tipoGrava ||
        match.resultado?.tipoGrava ||
        '';
      setTipoGrava(tg);

      // 6. Buscar ensayo de Cono de Abrams vinculado EXCLUSIVAMENTE a esta misma Dosificación
      const conos = conosLista || abramsDisponibles;
      const conoMatch = conos.find(
        (c: HistoryItem<AbramsResult>) =>
          Boolean(c.datosEntrada?.codigoDosificacion && c.datosEntrada.codigoDosificacion === cod)
      );
      if (conoMatch) {
        setCodigoAbrams(conoMatch.datosEntrada?.codigoMuestra || conoMatch.identificador.split('•')[0].trim());
      } else {
        setCodigoAbrams('');
      }

      // 7. Conductor / Camión Mixer
      const mixerHeredado = match.datosEntrada?.mixer || match.resultado?.mixer || conoMatch?.datosEntrada?.mixer;
      const mNorm = normalizarNombreConductor(mixerHeredado, CONDUCTOR_DEFECTO);
      setMixer(mNorm);
      setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mNorm));
    }
  };

  const nuevoCodigo = () => {
    setCodigoMuestra(generarCodigoMuestra('PROB'));
    setFotos([]);
    setFotosDensidad([]);
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  const limpiarFormulario = () => {
    setEditandoId(null);
    setMensajeEdicion(null);
    setBusquedaCliente('');
    setNombreCliente('');
    setUbicacionObra('');
    setElementosAFundir('');
    setVolumenRequeridoM3('');
    setTipoGrava('');
    setMixer(CONDUCTOR_DEFECTO);
    setEsMixerPersonalizado(false);
    setCantidadProbetasInput('2');
    setTipoCilindro('15x30 cm');
    setResistenciaDiseno('210 kg/cm²');
    setElementoEstructural('');
    setCodigoDosificacion('');
    setDosificacionSeleccionada(null);
    setCodigoAbrams('');
    setFotos([]);
    setFotosDensidad([]);
    setCalcularDensidad(false);
    setDensidadProbetaLetra('A');
    setDensidadMetodo('tara_y_muestra');
    setPesoMoldeVacioG('');
    setPesoMoldeMasHormigonG('');
    setPesoNetoTaradoG('');
    setRegistroGuardado(null);
    setErrorMsg(null);
    setGuardadoExitosoMsg(null);
    setCodigoMuestra(generarCodigoMuestra('PROB'));
  };

  const cancelarEdicion = () => {
    limpiarFormulario();
  };

  const parsearCantidad = (): number => {
    const parsed = parseInt(cantidadProbetasInput, 10);
    return isNaN(parsed) || parsed < 1 ? 2 : parsed;
  };

  // Registrar descarga y moldeo de las probetas
  const guardarRegistro = () => {
    if (!elementosAFundir.trim()) {
      setErrorMsg('Debe escribir los elementos a fundir (ej: Zapatas, Columnas, Losa).');
      return;
    }

    let densidadFrescoData: DensidadFrescoData | undefined = undefined;
    if (calcularDensidad) {
      if (densidadMetodo === 'tara_y_muestra') {
        const pVacio = parseFloat(pesoMoldeVacioG);
        const pLleno = parseFloat(pesoMoldeMasHormigonG);
        if (!pesoMoldeVacioG.trim() || !pesoMoldeMasHormigonG.trim() || isNaN(pVacio) || pVacio < 0 || isNaN(pLleno) || pLleno <= 0) {
          setErrorMsg('Para calcular la densidad ASTM C138 debes ingresar el Peso del Molde Vacío y el Peso del Molde + Hormigón Compactado.');
          return;
        }
        if (pLleno <= pVacio) {
          setErrorMsg('El Peso del Molde + Hormigón Compactado debe ser mayor que el Peso del Molde Vacío.');
          return;
        }
      } else {
        const pNeto = parseFloat(pesoNetoTaradoG);
        if (!pesoNetoTaradoG.trim() || isNaN(pNeto) || pNeto <= 0) {
          setErrorMsg('Para calcular la densidad ASTM C138 debes ingresar el Peso Neto del Hormigón en Molde Tarado.');
          return;
        }
      }

      if (densidadCalculada.masaNetaG && densidadCalculada.densidadKgM3 && densidadCalculada.densidadGCm3) {
        const letraSel = probetasDisponiblesDensidad.some((p) => p.letra === densidadProbetaLetra)
          ? densidadProbetaLetra
          : 'A';
        densidadFrescoData = {
          habilitada: true,
          probetaLetra: letraSel,
          probetaId: `${codigoMuestra}-${letraSel}`,
          metodoPesaje: densidadMetodo,
          pesoMoldeVacioG: densidadMetodo === 'tara_y_muestra' ? parseFloat(pesoMoldeVacioG) : undefined,
          pesoMoldeMasHormigonG: densidadMetodo === 'tara_y_muestra' ? parseFloat(pesoMoldeMasHormigonG) : undefined,
          pesoNetoHormigonG: Number(densidadCalculada.masaNetaG.toFixed(2)),
          volumenCm3: volumenNominalDensidad.volumenCm3,
          volumenM3: volumenNominalDensidad.volumenM3,
          densidadKgM3: Number(densidadCalculada.densidadKgM3.toFixed(1)),
          densidadGCm3: Number(densidadCalculada.densidadGCm3.toFixed(3)),
          fueraDeRangoNormal: densidadCalculada.fueraDeRangoNormal,
        };
      }
    }

    const cant = parsearCantidad();
    const fechaHoraNow = formatearFechaHoraDMY(new Date());
    const registroPrevio = editandoId
      ? HistoryStorage.obtenerHistorial<MoldeoProbetasData>('compresion').find((h) => h.id === editandoId)
      : undefined;
    const fechaHora =
      registroPrevio?.createdAt
        ? formatearFechaHoraDMY(registroPrevio.createdAt)
        : registroPrevio?.datosEntrada?.fechaHora || registroPrevio?.fecha || fechaHoraNow;

    let dosifResumen: string | undefined = undefined;
    let matDosif: any = undefined;
    let tGrava = tipoGrava;
    if (dosificacionSeleccionada?.datosEntrada) {
      const de = dosificacionSeleccionada.datosEntrada;
      const c = de.cementoKg || de.materiales?.cementoKg;
      const ar = de.arenaKg || de.materiales?.arenaKg;
      const gr = de.gravaKg || de.materiales?.gravaKg;
      tGrava =
        de.tipoGrava ||
        de.materiales?.tipoGrava ||
        dosificacionSeleccionada.resultado?.tipoGrava ||
        tipoGrava ||
        'Grava 3/4" (19 mm)';
      const ag = de.aguaLitros || de.materiales?.aguaLitros;
      const plast = de.plastificanteCc ?? de.materiales?.plastificanteCc ?? 0;
      const ret = de.retardanteCc ?? de.materiales?.retardanteCc ?? 0;
      const imp = de.impermeabilizanteCc ?? de.materiales?.impermeabilizanteCc ?? 0;
      const ac =
        dosificacionSeleccionada.resultado?.relacionAguaCementoFormatted ||
        (c && ag ? (Number(ag) / Number(c)).toFixed(2) : '-');

      dosifResumen = `Cem: ${c}kg | Are: ${ar}kg | Grava: ${gr}kg (${tGrava}) | Agua: ${ag}L | Plast: ${plast}cc | Ret: ${ret}cc${Number(imp) > 0 ? ` | Imp: ${imp}cc` : ''} | a/c: ${ac}`;
      matDosif = {
        cementoKg: Number(c),
        arenaKg: Number(ar),
        gravaKg: Number(gr),
        tipoGrava: tGrava,
        aguaLitros: Number(ag),
        plastificanteCc: Number(plast),
        retardanteCc: Number(ret),
        impermeabilizanteCc: Number(imp),
        relacionAguaCemento: ac,
      };
    }

    const dosifSnap = construirDosifSnapshot(dosificacionSeleccionada);
    const abramsItemSel = abramsDisponibles.find((a) => {
      const aCod = a.datosEntrada?.codigoMuestra || a.identificador.split('•')[0].trim();
      const aDosif = (a.datosEntrada?.codigoDosificacion || '').trim();
      if (codigoAbrams) {
        return aCod === codigoAbrams && (!codigoDosificacion || !aDosif || aDosif === codigoDosificacion);
      }
      if (codigoDosificacion) {
        return aDosif === codigoDosificacion;
      }
      return Boolean(!aDosif && nombreCliente.trim() && a.datosEntrada?.cliente === nombreCliente.trim());
    });
    const abramsSnap = construirAbramsSnapshot(abramsItemSel);
    const trazHumedad = dosifSnap?.trazabilidadHumedad;

    const cilindroInfo = normalizarTipoCilindro(tipoCilindro);
    const mixerFinal = normalizarNombreConductor(mixer, CONDUCTOR_DEFECTO);
    const data: MoldeoProbetasData = {
      codigoMuestra,
      cliente: nombreCliente.trim() || undefined,
      ubicacionObra: ubicacionObra.trim() || undefined,
      obra: elementosAFundir.trim(),
      elementosAFundir: elementosAFundir.trim(),
      volumenRequeridoM3: volumenRequeridoM3.trim() || undefined,
      mixer: mixerFinal,
      tipoCilindro,
      cantidadProbetas: cant,
      resistenciaDiseno: resistenciaDiseno.trim() || '210 kg/cm²',
      fechaHora,
      observaciones: elementoEstructural,
      elaboradoPor,
      empresaElaboradora: 'Hormiloja',
      codigoDosificacion: codigoDosificacion.trim() || undefined,
      dosificacionResumen: dosifResumen,
      tipoGrava: tGrava || undefined,
      materialesDosificacion: matDosif,
      codigoAbrams: abramsSnap?.codigoAbrams || codigoAbrams.trim() || undefined,
      densidadFresco: densidadFrescoData,
      trazabilidadHumedad: trazHumedad,
      trazabilidadDosificacion: dosifSnap,
      trazabilidadAbrams: abramsSnap,
    };

    setRegistroGuardado(data);
    setFechaGuardado(fechaHora);
    setErrorMsg(null);
    setMensajeEdicion(null);

    const nombresProbetas = Array.from(
      { length: cant },
      (_, i) => `${codigoMuestra}-${String.fromCharCode(65 + (i % 26))}`
    ).join(', ');

    const clienteStr = nombreCliente.trim() ? `${nombreCliente.trim()} • ` : '';
    const volStr = volumenRequeridoM3.trim() ? ` | Vol: ${volumenRequeridoM3.trim()} m³` : '';
    const dosifStr = codigoDosificacion.trim() ? ` | Dosificación: ${codigoDosificacion.trim()}` : '';
    const gravaStr = tGrava ? ` | Grava: ${tGrava}` : '';
    const densStr = densidadFrescoData
      ? ` | Densidad (${densidadFrescoData.probetaId}): ${densidadFrescoData.densidadKgM3.toFixed(0)} kg/m³ (${densidadFrescoData.densidadGCm3.toFixed(2)} g/cm³)`
      : '';

    const fotosMoldeoMarcadas: FotoRegistro[] = fotos.map((f) => ({
      ...f,
      grupo: 'moldeo',
    }));
    const fotosDensidadMarcadas: FotoRegistro[] = calcularDensidad
      ? fotosDensidad.map((f) => ({
          ...f,
          grupo: 'densidad',
        }))
      : [];
    const fotosCombinadas: FotoRegistro[] = [...fotosMoldeoMarcadas, ...fotosDensidadMarcadas];

    if (fotosCombinadas.length > 0) {
      void HistoryStorage.guardarFotosEnIndexedDb(fotosCombinadas);
    }

    const itemData = {
      identificador: `${codigoMuestra} • ${clienteStr}${elementosAFundir}`,
      resumenPrincipal: `${cant} ${cilindroInfo.etiqueta} (${mixerFinal})${densidadFrescoData ? ` • ${densidadFrescoData.densidadKgM3.toFixed(0)} kg/m³` : ''}`,
      resumenSecundario: `${nombreCliente.trim() ? `Cliente: ${nombreCliente.trim()} | ` : ''}f'c: ${data.resistenciaDiseno} | Elementos: ${elementosAFundir}${volStr}${dosifStr}${gravaStr}${densStr} | Cilindros: ${nombresProbetas}`,
      datosEntrada: { ...data },
      resultado: data,
      fotos: fotosCombinadas.length > 0 ? fotosCombinadas : undefined,
    };

    // Guardar o actualizar en localStorage
    let fueActualizacion = false;
    let registroHistGuardado: HistoryItem<MoldeoProbetasData> | undefined;
    if (editandoId) {
      const actualizado = HistoryStorage.actualizarItem<MoldeoProbetasData>('compresion', editandoId, itemData);
      if (actualizado) {
        fueActualizacion = true;
        registroHistGuardado = HistoryStorage.obtenerHistorial<MoldeoProbetasData>('compresion').find(
          (h) => h.id === editandoId
        );
      } else {
        registroHistGuardado = HistoryStorage.guardarItem<MoldeoProbetasData>('compresion', itemData);
      }
    } else {
      registroHistGuardado = HistoryStorage.guardarItem<MoldeoProbetasData>('compresion', itemData);
    }
    refrescarHistorial();

    const dataParaPdf: MoldeoProbetasData = {
      ...data,
      fechaHora: registroHistGuardado?.createdAt || data.fechaHora,
      modificaciones: registroHistGuardado?.modificaciones,
    };

    // Respaldo automático en PDF descargado directamente
    void CivilLabExporter.exportarMoldeoProbetasPdf(dataParaPdf, fotosCombinadas, elaboradoPor, 'Hormiloja');

    // Limpiar inputs
    setEditandoId(null);
    setNombreCliente('');
    setUbicacionObra('');
    setElementosAFundir('');
    setVolumenRequeridoM3('');
    setTipoGrava('');
    setCantidadProbetasInput('2');
    setResistenciaDiseno('210 kg/cm²');
    setElementoEstructural('');
    setCodigoDosificacion('');
    setDosificacionSeleccionada(null);
    setCodigoAbrams('');
    setFotos([]);
    setFotosDensidad([]);
    setCalcularDensidad(false);
    setDensidadProbetaLetra('A');
    setDensidadMetodo('tara_y_muestra');
    setPesoMoldeVacioG('');
    setPesoMoldeMasHormigonG('');
    setPesoNetoTaradoG('');
    setCodigoMuestra(generarCodigoMuestra('PROB'));

    setGuardadoExitosoMsg(
      fueActualizacion
        ? '¡Registro de probetas actualizado en el historial y Acta PDF generada!'
        : '¡Probetas registradas y Acta PDF respaldada! Campos listos para nuevo registro.'
    );
    setTimeout(() => setGuardadoExitosoMsg(null), 4000);
  };

  const cargarDesdeHistorial = (item: HistoryItem<MoldeoProbetasData>) => {
    setEditandoId(item.id);
    if (item.datosEntrada) {
      setCodigoMuestra(item.datosEntrada.codigoMuestra ?? item.identificador.split('•')[0].trim());
      setNombreCliente(item.datosEntrada.cliente ?? '');
      setUbicacionObra(item.datosEntrada.ubicacionObra ?? '');
      setElementosAFundir(item.datosEntrada.elementosAFundir ?? item.datosEntrada.obra ?? '');
      setVolumenRequeridoM3(String(item.datosEntrada.volumenRequeridoM3 ?? ''));
      setTipoGrava(item.datosEntrada.tipoGrava || item.datosEntrada.materialesDosificacion?.tipoGrava || '');
      const mixerCargado = normalizarNombreConductor(item.datosEntrada.mixer, CONDUCTOR_DEFECTO);
      setMixer(mixerCargado);
      setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mixerCargado));
      setTipoCilindro((item.datosEntrada.tipoCilindro as any) ?? '15x30 cm');
      setCantidadProbetasInput((item.datosEntrada.cantidadProbetas ?? 2).toString());
      setResistenciaDiseno(item.datosEntrada.resistenciaDiseno ?? '210 kg/cm²');
      setElementoEstructural(item.datosEntrada.observaciones ?? '');
      setCodigoAbrams(item.datosEntrada.codigoAbrams ?? '');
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

      if (item.datosEntrada.elaboradoPor) {
        if (item.datosEntrada.elaboradoPor === 'Ing. Juan F. Carrera') {
          setElaboradorTipo('Ing. Juan F. Carrera');
        } else {
          setElaboradorTipo('otro');
          setElaboradorPersonalizado(item.datosEntrada.elaboradoPor);
        }
      }

      const dens = item.datosEntrada.densidadFresco || item.resultado?.densidadFresco;
      if (dens?.habilitada) {
        setCalcularDensidad(true);
        setDensidadProbetaLetra(dens.probetaLetra || 'A');
        setDensidadMetodo(dens.metodoPesaje || 'tara_y_muestra');
        if (dens.metodoPesaje === 'tara_y_muestra') {
          setPesoMoldeVacioG(dens.pesoMoldeVacioG !== undefined ? String(dens.pesoMoldeVacioG) : '');
          setPesoMoldeMasHormigonG(dens.pesoMoldeMasHormigonG !== undefined ? String(dens.pesoMoldeMasHormigonG) : '');
          setPesoNetoTaradoG('');
        } else {
          setPesoNetoTaradoG(dens.pesoNetoHormigonG !== undefined ? String(dens.pesoNetoHormigonG) : '');
          setPesoMoldeVacioG('');
          setPesoMoldeMasHormigonG('');
        }
      } else {
        setCalcularDensidad(false);
        setDensidadProbetaLetra('A');
        setDensidadMetodo('tara_y_muestra');
        setPesoMoldeVacioG('');
        setPesoMoldeMasHormigonG('');
        setPesoNetoTaradoG('');
      }
    }
    if (item.fotos && item.fotos.length > 0) {
      const { fotosMoldeo, fotosDensidad: fotosDens } = clasificarFotosProbetas(item.fotos);
      setFotos(fotosMoldeo.map((f) => ({ ...f, grupo: 'moldeo' })));
      setFotosDensidad(fotosDens.map((f) => ({ ...f, grupo: 'densidad' })));
    } else {
      setFotos([]);
      setFotosDensidad([]);
    }
    setRegistroGuardado(item.resultado);
    setFechaGuardado(formatearFechaHoraDMY(item.createdAt || item.fecha));
    setErrorMsg(null);
    setMensajeEdicion(`Editando muestra ${item.identificador}. Corrige los datos y presiona Actualizar para sobrescribir este registro.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarDeHistorial = (id: string) => {
    HistoryStorage.eliminarItem('compresion', id);
    if (editandoId === id) {
      setEditandoId(null);
      setMensajeEdicion(null);
    }
    refrescarHistorial();
  };

  const vaciarHistorialModulo = () => {
    HistoryStorage.vaciarHistorial('compresion');
    setEditandoId(null);
    setMensajeEdicion(null);
    refrescarHistorial();
  };

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-700 flex items-center justify-center shadow-xs">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Moldeo de Probetas en Obra (Descarga de Carro)
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              CivilLab JF • ASTM C31 / ACI 318 • Hormiloja
            </p>
          </div>
        </div>

        {/* Generador de código aleatorio */}
        <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 rounded-lg border border-slate-200">
          <span className="text-[11px] text-slate-500 font-medium">Código:</span>
          <span className="text-xs font-bold font-mono text-orange-950">{codigoMuestra}</span>
          <button
            type="button"
            onClick={nuevoCodigo}
            className="p-1 text-slate-400 hover:text-orange-700 hover:bg-slate-200 rounded transition-colors cursor-pointer"
            title="Generar nuevo código aleatorio"
          >
            <Dices className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Banner de Edición si se cargó desde historial */}
      {mensajeEdicion && (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 flex flex-wrap items-center justify-between gap-2 text-xs font-bold animate-in fade-in">
          <div className="flex items-center space-x-2">
            <Pencil className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{mensajeEdicion}</span>
          </div>
          <button
            type="button"
            onClick={cancelarEdicion}
            className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-amber-200/70 hover:bg-amber-300 text-amber-950 font-bold cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancelar Edición</span>
          </button>
        </div>
      )}

      {/* Selector de Responsable (Ing. Juan F. Carrera o personalizado) y Empresa Hormiloja */}
      <ResponsableEnsayoSelector
        elaboradorTipo={elaboradorTipo}
        setElaboradorTipo={setElaboradorTipo}
        elaboradorPersonalizado={elaboradorPersonalizado}
        setElaboradorPersonalizado={setElaboradorPersonalizado}
        empresa="Hormiloja"
      />

      {/* Formulario Principal de Descarga y Muestreo */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        {/* Botón único superior Limpiar / Borrar datos */}
        <div className="flex justify-end">
          <LimpiarDatosButton onClick={limpiarFormulario} />
        </div>

        {/* VINCULACIÓN CON DOSIFICACIÓN OFICIAL (TRAZABILIDAD TOTAL) */}
        <div className="p-4 bg-gradient-to-br from-emerald-50 via-teal-50 to-slate-50 rounded-2xl border-2 border-emerald-300 shadow-sm space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shadow-xs">
                <FlaskConical className="w-4 h-4" />
              </div>
              <div>
                <label className="text-xs font-black text-emerald-950 uppercase tracking-wider block">
                  Vincular con Dosificación Oficial de Mezcla
                </label>
                <p className="text-[11px] text-emerald-800 font-medium">
                  Trazabilidad automática: busca el cliente o selecciona una de las últimas 3 dosificaciones para autorellenar todo.
                </p>
              </div>
            </div>
            <span className="text-[10px] bg-emerald-200 text-emerald-950 font-bold px-2.5 py-1 rounded-full border border-emerald-300">
              ASTM C31 / ACI 211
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
              inputClassName="w-full pl-9 pr-9 py-2.5 text-xs bg-white border-2 border-emerald-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-semibold text-slate-800 shadow-2xs"
              iconClassName="text-emerald-700"
              accentHighlightClassName="bg-emerald-50 text-emerald-950"
              emptyMessage="No se encontraron dosificaciones que coincidan."
            />
            {busquedaCliente.trim() && (
              <p className="text-[10px] text-emerald-800 font-medium mt-1">
                Mostrando {dosificacionesFiltradas.length} dosificación(es) encontrada(s) para &quot;{busquedaCliente}&quot;:
              </p>
            )}
          </div>

          {/* SELECCIÓN RÁPIDA: ÚLTIMAS 3 O TODAS LAS COINCIDENTES */}
          {dosificacionesFiltradas.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-950 uppercase tracking-wide flex items-center gap-1.5">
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
                          ? 'bg-emerald-700 text-white border-emerald-800 shadow-sm ring-2 ring-emerald-500'
                          : 'bg-white hover:bg-emerald-100/70 border-emerald-200 text-slate-800 hover:border-emerald-400'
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
                          isSelected ? 'text-emerald-100' : 'text-slate-500'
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
            <div className="p-3 bg-white/80 rounded-xl border border-emerald-200 text-xs text-center text-slate-500">
              No se encontraron dosificaciones que coincidan con &quot;{busquedaCliente}&quot;.
            </div>
          )}

          {/* 3. FICHA TÉCNICA DE MEZCLA VINCULADA */}
          {dosificacionSeleccionada && (
            <div className="p-3.5 bg-white rounded-xl border border-emerald-300 text-xs shadow-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1 border-b border-emerald-100 pb-2">
                <div className="flex items-center space-x-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="font-black text-emerald-950">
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
                  Desvincular / Ingreso manual
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                  <span className="text-slate-500 block text-[10px]">Cliente:</span>
                  <strong className="text-slate-900 truncate block">
                    {nombreCliente || 'No indicado'}
                  </strong>
                </div>
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                  <span className="text-slate-500 block text-[10px]">Resistencia y Vol:</span>
                  <strong className="text-emerald-900 block font-mono">
                    {resistenciaDiseno} • {volumenRequeridoM3 || '-'} m³
                  </strong>
                </div>
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                  <span className="text-slate-500 block text-[10px]">Elementos a fundir:</span>
                  <strong className="text-slate-900 truncate block">
                    {elementosAFundir || 'No indicado'}
                  </strong>
                </div>
                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200/80">
                  <span className="text-slate-500 block text-[10px]">Tipo de Grava:</span>
                  <strong className="text-emerald-900 truncate block">
                    {tipoGrava ||
                      dosificacionSeleccionada.datosEntrada?.tipoGrava ||
                      'Grava 3/4" (19 mm)'}
                  </strong>
                </div>
              </div>

              {(() => {
                const snap = construirDosifSnapshot(dosificacionSeleccionada);
                if (!snap) return null;
                const humArena = snap.trazabilidadHumedad?.arena?.humedadPct ?? snap.laboratorio?.humedadArenaPct;
                const humGrava = snap.trazabilidadHumedad?.grava?.humedadPct ?? snap.laboratorio?.humedadGravaPct;
                const conoSel = abramsDisponibles.find((a) => {
                  const aCod = a.datosEntrada?.codigoMuestra || a.identificador.split('•')[0].trim();
                  const aDosif = (a.datosEntrada?.codigoDosificacion || '').trim();
                  if (codigoAbrams) {
                    return aCod === codigoAbrams && (!codigoDosificacion || !aDosif || aDosif === codigoDosificacion);
                  }
                  if (codigoDosificacion) {
                    return aDosif === codigoDosificacion;
                  }
                  return Boolean(!aDosif && nombreCliente.trim() && a.datosEntrada?.cliente === nombreCliente.trim());
                });
                return (
                  <div className="space-y-2">
                    <div className="p-2.5 bg-emerald-50 rounded-lg text-[11px] font-mono text-emerald-950 border border-emerald-200">
                      <div className="font-bold text-[10px] text-emerald-800 uppercase tracking-wider mb-1">
                        Carga por 1 m³ (Balanza y Aditivos):
                      </div>
                      <div>
                        Cemento HE: {snap.cementoKg} kg/m³ | Arena (Balanza):{' '}
                        {(snap.arenaHumedaKgM3 ?? snap.arenaKg).toFixed(1)} kg | Grava (Balanza):{' '}
                        {(snap.gravaHumedaKgM3 ?? snap.gravaKg).toFixed(1)} kg (
                        {tipoGrava || snap.tipoGrava || '25.00 mm (1")'})
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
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
                      {conoSel?.resultado ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-emerald-950 font-bold font-mono">
                          Asentamiento Obtenido: {conoSel.resultado.asentamientoCm.toFixed(1)} cm ({conoSel.resultado.consistencia})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-700 font-semibold font-mono">
                          Slump: No registrado
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Selector de Ensayo de Cono de Abrams (Slump) vinculado */}
          {abramsDisponibles.length > 0 && (
            <div className="space-y-1 pt-1">
              <label className="text-[11px] font-bold text-amber-900 uppercase tracking-wide flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-amber-600" />
                <span>Vincular Ensayo de Cono de Abrams (Slump en Planta):</span>
              </label>
              <select
                value={codigoAbrams}
                onChange={(e) => setCodigoAbrams(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-xl font-semibold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              >
                <option value="">-- Detección automática por cliente / Sin slump vinculado --</option>
                {abramsDisponibles.map((abr) => {
                  const codA = abr.datosEntrada?.codigoMuestra || abr.identificador.split('•')[0].trim();
                  const cliA = abr.datosEntrada?.cliente || 'Sin cliente';
                  const slumpVal = abr.resultado?.asentamientoCm !== undefined ? `${abr.resultado.asentamientoCm.toFixed(1)} cm` : '-';
                  const mixA = normalizarNombreConductor(abr.datosEntrada?.mixer, '-');
                  return (
                    <option key={abr.id} value={codA}>
                      {codA} • {cliA} • Slump: {slumpVal} ({abr.resultado?.consistencia || '-'}) • {mixA}
                    </option>
                  );
                })}
              </select>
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
                    : 'bg-emerald-100 text-emerald-800'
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
                  label="Resistencia de Diseño f'c"
                  required
                  value={resistenciaDiseno}
                />
                <CampoBloqueadoDosificacion
                  label="Camión Mixer / Conductor"
                  required
                  value={mixerActual}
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
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-orange-500 text-slate-900"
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
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-orange-500 text-slate-900"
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
                    placeholder="ej: Zapatas eje A-B, Columnas piso 2, Losa nivel +3.20..."
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-orange-500 text-slate-900"
                  />
                </div>

                {/* 3. Volumen Requerido */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Volumen Requerido (m³)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={volumenRequeridoM3}
                      onChange={(e) => setVolumenRequeridoM3(e.target.value)}
                      placeholder="ej: 8.0, 12.5..."
                      className="w-full pl-3.5 pr-14 py-2.5 text-xs sm:text-sm rounded-lg font-mono font-bold bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-orange-500 text-slate-900"
                    />
                    <span className="absolute right-3.5 top-2.5 text-xs text-slate-500 font-bold">m³</span>
                  </div>
                </div>

                {/* 4. Resistencia f'c */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    <span>Resistencia de Diseño f&apos;c <span className="text-rose-500">*</span></span>
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {['210 kg/cm²', '240 kg/cm²', '280 kg/cm²', '350 kg/cm²'].map((fc) => (
                      <button
                        key={fc}
                        type="button"
                        onClick={() => setResistenciaDiseno(fc)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                          resistenciaDiseno === fc
                            ? 'bg-orange-600 text-white border-orange-700 shadow-xs'
                            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {fc}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={resistenciaDiseno}
                    onChange={(e) => setResistenciaDiseno(e.target.value)}
                    placeholder="ej: 210 kg/cm², 280 kg/cm²..."
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-lg font-semibold font-mono bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-orange-500 text-slate-900"
                  />
                </div>

                {/* 5. Conductor / Camión Mixer */}
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1 flex items-center justify-between">
                    <span>Camión Mixer / Conductor <span className="text-rose-500">*</span></span>
                    {!esMixerPersonalizado && (
                      <span className="text-[11px] font-bold text-orange-800">
                        {mixerActual}
                      </span>
                    )}
                  </label>
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-2">
                      {CONDUCTORES_MIXER.map((cond) => (
                        <button
                          key={cond.completo}
                          type="button"
                          onClick={() => {
                            setEsMixerPersonalizado(false);
                            setMixer(cond.completo);
                          }}
                          className={`py-2 px-2.5 rounded-lg border text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer ${
                            !esMixerPersonalizado && mixerActual === cond.completo
                              ? 'bg-orange-700 text-white border-orange-800 shadow-xs'
                              : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                          title={cond.completo}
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
                        className={`py-2 px-2.5 rounded-lg border text-xs font-bold flex items-center justify-center transition-all cursor-pointer ${
                          esMixerPersonalizado
                            ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <span>Personalizado</span>
                      </button>
                    </div>
                    {esMixerPersonalizado && (
                      <input
                        type="text"
                        value={mixer}
                        onChange={(e) => setMixer(e.target.value)}
                        placeholder="Escribe el nombre completo del conductor o mixer..."
                        className="w-full px-3.5 py-2 text-xs sm:text-sm bg-white border-2 border-orange-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500 font-semibold text-slate-900"
                      />
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* BLOQUE 2: DATOS EDITABLES EN OBRA Y MOLDEO DE PROBETAS (100% EDITABLES) */}
        {/* ========================================================================= */}
        <div className="p-4 rounded-2xl border-2 border-orange-200 bg-orange-50/30 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-orange-200/80">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center shadow-xs">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-orange-950 flex items-center gap-2">
                  <span>2. Moldeo de Cilindros en Obra (ASTM C31)</span>
                </h3>
              </div>
            </div>
          </div>

          {/* Cantidad de probetas y Dimensiones del cilindro */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-orange-200/60">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1 uppercase tracking-wider">
                Cantidad de Probetas a Moldear
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={cantidadProbetasInput}
                  onChange={(e) => setCantidadProbetasInput(e.target.value)}
                  placeholder="2"
                  className="w-20 px-3 py-2 text-sm bg-white border-2 border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-orange-500 font-bold text-center font-mono"
                />
                <div className="flex gap-1.5">
                  {[2, 3, 4, 6].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setCantidadProbetasInput(num.toString())}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        cantidadProbetasInput === num.toString()
                          ? 'bg-orange-600 text-white border-orange-700 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {num} cil.
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1 uppercase tracking-wider">
                Dimensiones del Molde Cilíndrico
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTipoCilindro('15x30 cm')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    tipoCilindro === '15x30 cm' || tipoCilindro === '15 cm'
                      ? 'bg-orange-700 text-white border-orange-800 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  15 x 30 cm (Estándar 150x300 mm)
                </button>
                <button
                  type="button"
                  onClick={() => setTipoCilindro('10x20 cm')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    tipoCilindro === '10x20 cm' || tipoCilindro === '30 cm'
                      ? 'bg-orange-700 text-white border-orange-800 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  10 x 20 cm (Pequeño 100x200 mm)
                </button>
              </div>
            </div>
          </div>

          {/* Captura de Fotos 1: Exclusivo para Moldeo de Probetas */}
          <div className="pt-2 border-t border-orange-200/60">
            <FotoCapturaCard
              subtitulo="Carga fotos del moldeo y enrasado de cilindros desde tu dispositivo"
              fotos={fotos}
              onChange={setFotos}
              categoriasSugeridas={categoriasFotosMoldeo}
              colorTema="orange"
              grupo="moldeo"
            />
          </div>
        </div>

        {/* BLOQUE OPCIONAL: DENSIDAD / MASA UNITARIA DEL HORMIGÓN FRESCO (ASTM C138) */}
        <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/40 p-4 shadow-xs space-y-4">
          <label className="flex items-start sm:items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={calcularDensidad}
              onChange={(e) => {
                setCalcularDensidad(e.target.checked);
                setErrorMsg(null);
              }}
              className="mt-0.5 sm:mt-0 w-5 h-5 rounded border-2 border-sky-400 text-sky-700 focus:ring-2 focus:ring-sky-500 cursor-pointer shrink-0"
            />
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-black text-sky-950">
                  Calcular Densidad / Masa Unitaria del Hormigón Fresco (ASTM C138)
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-300">
                  Opcional
                </span>
              </div>
              <p className="text-[11px] text-sky-800/80 font-medium mt-0.5">
                Activa esta opción si se realiza el control de peso unitario en obra utilizando el molde de la probeta.
              </p>
            </div>
          </label>

          {calcularDensidad && (
            <div className="pt-3 border-t border-sky-200 space-y-4">
              {/* 1. Identificación de la Probeta Ensayada */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                  1. Identificación de la Probeta Ensayada
                </label>
                <div className="flex flex-wrap gap-2">
                  {probetasDisponiblesDensidad.map((prob) => {
                    const isSelected = densidadProbetaLetra === prob.letra;
                    return (
                      <button
                        key={prob.codigo}
                        type="button"
                        onClick={() => setDensidadProbetaLetra(prob.letra)}
                        className={`px-3 py-2 rounded-lg text-xs font-bold font-mono border transition-all cursor-pointer flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-sky-700 text-white border-sky-800 shadow-xs ring-2 ring-sky-400/50'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-sky-50'
                        }`}
                      >
                        <Scale className="w-3.5 h-3.5 shrink-0" />
                        <span>{prob.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Selector de Método de Pesaje */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                  2. Método de Pesaje en Balanza
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDensidadMetodo('tara_y_muestra');
                      setErrorMsg(null);
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      densidadMetodo === 'tara_y_muestra'
                        ? 'bg-sky-700 text-white border-sky-800 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-sky-50'
                    }`}
                  >
                    <span className="block text-xs font-bold">
                      Opción 1: Con peso del molde (Tara + Muestra)
                    </span>
                    <span className={`block text-[10px] mt-0.5 ${densidadMetodo === 'tara_y_muestra' ? 'text-sky-100' : 'text-slate-500'}`}>
                      Registra el molde vacío y luego lleno compactado
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDensidadMetodo('balanza_tarada');
                      setErrorMsg(null);
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      densidadMetodo === 'balanza_tarada'
                        ? 'bg-sky-700 text-white border-sky-800 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-sky-50'
                    }`}
                  >
                    <span className="block text-xs font-bold">
                      Opción 2: Balanza encerada / Tarada (Solo muestra)
                    </span>
                    <span className={`block text-[10px] mt-0.5 ${densidadMetodo === 'balanza_tarada' ? 'text-sky-100' : 'text-slate-500'}`}>
                      La balanza ya descontó el peso del molde vacío
                    </span>
                  </button>
                </div>
              </div>

              {/* Campos numéricos según método */}
              {densidadMetodo === 'tara_y_muestra' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Peso del Molde Vacío (g) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={pesoMoldeVacioG}
                        onChange={(e) => {
                          setPesoMoldeVacioG(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder="ej: 3250"
                        className="w-full pl-3 pr-9 py-2.5 text-sm rounded-lg font-mono font-bold bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900"
                      />
                      <span className="absolute right-3 top-2.5 text-xs text-slate-500 font-bold">g</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Peso del Molde + Hormigón Compactado (g) <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={pesoMoldeMasHormigonG}
                        onChange={(e) => {
                          setPesoMoldeMasHormigonG(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder="ej: 15680"
                        className="w-full pl-3 pr-9 py-2.5 text-sm rounded-lg font-mono font-bold bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900"
                      />
                      <span className="absolute right-3 top-2.5 text-xs text-slate-500 font-bold">g</span>
                    </div>
                  </div>

                  <div className="bg-white p-2.5 rounded-lg border border-sky-200 flex flex-col justify-center">
                    <span className="text-[10px] font-bold uppercase text-slate-500">
                      Masa Neta del Hormigón
                    </span>
                    <span className="text-base font-black font-mono text-sky-900">
                      {densidadCalculada.masaNetaG !== null
                        ? `${densidadCalculada.masaNetaG.toFixed(1)} g`
                        : '— g'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="max-w-sm">
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Peso Neto del Hormigón en Molde Tarado (g) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={pesoNetoTaradoG}
                      onChange={(e) => {
                        setPesoNetoTaradoG(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="ej: 12430"
                      className="w-full pl-3 pr-9 py-2.5 text-sm rounded-lg font-mono font-bold bg-white border-2 border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-sky-500 text-slate-900"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-500 font-bold">g</span>
                  </div>
                </div>
              )}

              {densidadCalculada.errorPeso && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 font-semibold">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{densidadCalculada.errorPeso}</span>
                </div>
              )}

              {/* 3. Cuadro de Resultado Destacado en Tiempo Real */}
              <div className="rounded-xl bg-white border-2 border-sky-300 p-3.5 shadow-2xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-sky-900">
                    Resultado en Tiempo Real (ASTM C138)
                  </span>
                  <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Molde {volumenNominalDensidad.codigoMolde}: V = {volumenNominalDensidad.volumenCm3.toFixed(2)} cm³ ({volumenNominalDensidad.volumenM3.toFixed(7)} m³)
                  </span>
                </div>

                {densidadCalculada.densidadKgM3 !== null && densidadCalculada.densidadGCm3 !== null ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-3 bg-sky-50 p-3 rounded-lg border border-sky-200">
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-sky-800">
                          Densidad / Masa Unitaria (ρ) — Probeta {densidadProbetaLetra}
                        </span>
                        <span className="text-2xl font-black font-mono text-sky-950">
                          {densidadCalculada.densidadKgM3.toFixed(0)} kg/m³
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block text-[10px] font-bold uppercase text-slate-500">
                          Equivalente
                        </span>
                        <span className="text-lg font-extrabold font-mono text-slate-800">
                          {densidadCalculada.densidadGCm3.toFixed(2)} g/cm³
                        </span>
                      </div>
                    </div>

                    {densidadCalculada.fueraDeRangoNormal && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] flex items-center gap-2 font-semibold">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          Valor fuera del rango típico de hormigón normal (2200 - 2500 kg/m³). Verifica los pesos ingresados o el tipo de molde seleccionado.
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 font-medium">
                    Ingresa los pesos en gramos para calcular automáticamente la densidad del hormigón fresco.
                  </p>
                )}
              </div>

              {/* Captura de Fotos 2: Independiente para Densidad en Balanza (ASTM C138) */}
              <div className="pt-1">
                <FotoCapturaCard
                  titulo="Registro Fotográfico de Densidad en Balanza"
                  subtitulo="Evidencia fotográfica del molde vacío (tara) y molde con hormigón compactado en balanza"
                  fotos={fotosDensidad}
                  onChange={setFotosDensidad}
                  categoriasSugeridas={categoriasFotosDensidad}
                  colorTema="sky"
                  grupo="densidad"
                />
              </div>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Botón Principal Guardar */}
        <button
          type="button"
          onClick={guardarRegistro}
          className="w-full py-4 px-6 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm uppercase tracking-wider rounded-xl shadow-xl hover:shadow-2xl hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center space-x-3 border-2 border-emerald-300 ring-4 ring-emerald-400/30 cursor-pointer"
        >
          <Save className="w-5 h-5 text-emerald-100" />
          <span>{editandoId ? 'ACTUALIZAR PROBETAS Y GENERAR PDF' : 'REGISTRAR PROBETAS, GUARDAR Y RESPALDAR PDF'}</span>
        </button>

        {guardadoExitosoMsg && (
          <div className="p-3 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
            <span>{guardadoExitosoMsg}</span>
          </div>
        )}
      </div>

      {/* Tarjeta de Registro Guardado */}
      {registroGuardado && (
        <div className="space-y-4">
          <div
            className="rounded-xl p-5 border border-emerald-300/80 shadow-xs"
            style={{ backgroundColor: '#E2F1E7' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-800" />
                <h3 className="font-bold text-base tracking-tight" style={{ color: '#1B4D3E' }}>
                  {registroGuardado.cantidadProbetas} Probetas Moldeadas • {registroGuardado.tipoCilindro}
                </h3>
              </div>
              <div className="flex items-center space-x-2 text-xs text-emerald-900 font-mono">
                <span className="bg-emerald-200/80 px-2 py-0.5 rounded font-bold">
                  {registroGuardado.codigoMuestra}
                </span>
                <span className="font-bold">{registroGuardado.mixer}</span>
                <span>{fechaGuardado}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-200 text-xs text-emerald-950">
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold">Elementos a fundir</span>
                <span className="text-sm font-bold text-slate-900">{registroGuardado.elementosAFundir}</span>
              </div>
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold">Resistencia f&apos;c</span>
                <span className="text-sm font-bold text-orange-900">
                  {registroGuardado.resistenciaDiseno || '210 kg/cm²'}
                </span>
              </div>
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold">Volumen Requerido</span>
                <span className="text-sm font-bold text-emerald-900">
                  {registroGuardado.volumenRequeridoM3 ? `${registroGuardado.volumenRequeridoM3} m³` : 'No indicado'}
                </span>
              </div>
              <div className="bg-white/70 p-3 rounded-lg">
                <span className="text-emerald-800 block text-[11px] font-semibold">Camión Mixer</span>
                <span className="text-sm font-bold text-slate-900 flex items-center space-x-1">
                  <Truck className="w-3.5 h-3.5 text-orange-600 inline mr-1" />
                  {registroGuardado.mixer}
                </span>
              </div>
            </div>

            {/* Identificadores dinámicos de todas las probetas */}
            <div className="mt-3 p-3 bg-white/80 rounded-lg border border-emerald-200 flex flex-wrap items-center justify-start gap-2 text-xs">
              {Array.from({ length: registroGuardado.cantidadProbetas }, (_, i) => {
                const letra = String.fromCharCode(65 + (i % 26));
                return (
                  <div
                    key={i}
                    className="flex items-center space-x-2 bg-emerald-50 px-2.5 py-1.5 rounded-md border border-emerald-200"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-orange-600" />
                    <span className="text-slate-600">Probeta {i + 1}:</span>
                    <strong className="font-mono text-slate-900">
                      {registroGuardado.codigoMuestra}-{letra}
                    </strong>
                  </div>
                );
              })}
            </div>

            {registroGuardado.densidadFresco?.habilitada && (
              <div className="mt-3 p-3 bg-sky-50/90 rounded-lg border border-sky-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-sky-800 block">
                    Densidad en Fresco (ASTM C138) • {registroGuardado.densidadFresco.probetaId}
                  </span>
                  <span className="font-mono text-[11px] text-slate-700">
                    Masa neta: {registroGuardado.densidadFresco.pesoNetoHormigonG.toFixed(1)} g | Vol. nominal: {registroGuardado.densidadFresco.volumenCm3.toFixed(2)} cm³
                  </span>
                </div>
                <span className="font-mono font-black text-sky-950 text-sm bg-white px-2.5 py-1 rounded border border-sky-300">
                  {registroGuardado.densidadFresco.densidadKgM3.toFixed(0)} kg/m³ ({registroGuardado.densidadFresco.densidadGCm3.toFixed(2)} g/cm³)
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Historial con Ojo (ver) y Lápiz (editar) */}
      <HistorialCalculosCard<MoldeoProbetasData>
        moduloNombre="Moldeo de Probetas"
        items={historial}
        onCargar={cargarDesdeHistorial}
        onEliminar={eliminarDeHistorial}
        onVaciar={vaciarHistorialModulo}
        onExportarPdf={async (item) => {
          const base = item.resultado;
          const dosifSnap =
            base.trazabilidadDosificacion ||
            buscarDosificacionSnapshotPorCodigo(base.codigoDosificacion, base.cliente);
          const abramsSnap = resolverAbramsSeguroParaEnsayo(
            item.datosEntrada || {},
            base || {}
          );
          const enriquecido: MoldeoProbetasData = {
            ...base,
            fechaHora: item.createdAt || base.fechaHora || item.fecha,
            modificaciones: item.modificaciones || base.modificaciones,
            trazabilidadDosificacion: dosifSnap,
            trazabilidadHumedad: base.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
            trazabilidadAbrams: abramsSnap,
            codigoAbrams: abramsSnap?.codigoAbrams,
          };
          await CivilLabExporter.exportarMoldeoProbetasPdf(
            enriquecido,
            item.fotos,
            item.datosEntrada?.elaboradoPor || 'Ing. Juan F. Carrera',
            'Hormiloja'
          );
        }}
        onExportarCsv={(item) => {
          const base = item.resultado;
          const dosifSnap =
            base.trazabilidadDosificacion ||
            buscarDosificacionSnapshotPorCodigo(base.codigoDosificacion, base.cliente);
          const abramsSnap = resolverAbramsSeguroParaEnsayo(
            item.datosEntrada || {},
            base || {}
          );
          CivilLabExporter.exportarMoldeoProbetasCsv(
            {
              ...base,
              fechaHora: item.createdAt || base.fechaHora || item.fecha,
              modificaciones: item.modificaciones || base.modificaciones,
              trazabilidadDosificacion: dosifSnap,
              trazabilidadHumedad: base.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
              trazabilidadAbrams: abramsSnap,
            },
            item.datosEntrada?.elaboradoPor || 'Ing. Juan F. Carrera',
            'Hormiloja'
          );
        }}
        badgeColorClass="bg-orange-100 text-orange-800 border-orange-200"
      />
    </div>
  );
};
