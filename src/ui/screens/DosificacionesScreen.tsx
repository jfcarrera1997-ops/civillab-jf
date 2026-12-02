import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import { useAutoDateRefresh } from '../hooks/useAutoDateRefresh';
import {
  DosificacionEngine,
  DosificacionInput,
  DosificacionResult,
} from '../../core/math/DosificacionEngine';
import { HumedadResult } from '../../core/math/HumedadEngine';
import {
  TrazabilidadHumedadAridoRef,
  TrazabilidadHumedadRef,
  LaboratorioMaterialesDosif,
  TrazabilidadDosificacionSnapshot,
} from '../../core/types/Traceability';
import { CivilLabExporter } from '../../core/export/CivilLabExporter';
import { HistoryStorage, HistoryItem } from '../../core/storage/HistoryStorage';
import { generarCodigoMuestra, limpiarBorradoresModulo } from '../../core/utils/codeGenerator';
import { formatearFechaHoraDMY } from '../../core/utils/dateFormatter';
import { HistorialCalculosCard } from '../components/HistorialCalculosCard';
import { ResponsableEnsayoSelector } from '../components/ResponsableEnsayoSelector';
import { LimpiarDatosButton } from '../components/LimpiarDatosButton';
import {
  GoogleAutocompleteInput,
  AutocompleteSuggestion,
  coincideTextoBusqueda,
} from '../components/GoogleAutocompleteInput';
import {
  CONDUCTORES_MIXER,
  CONDUCTOR_DEFECTO,
  NOMBRES_CONDUCTORES_COMPLETOS,
  normalizarNombreConductor,
  traducirConductorSiLegacy,
} from '../../core/utils/conductoresMixer';
import {
  Save,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Dices,
  Pencil,
  FlaskConical,
  ArrowRight,
  FileDown,
  X,
  Droplets,
  Clock,
  Check,
  Truck,
} from 'lucide-react';

interface DosificacionesScreenProps {
  onIrAProbetas?: (
    dosificacionCodigo: string,
    cliente: string,
    fC: string,
    elementos?: string,
    volumenM3?: string,
    tipoGrava?: string,
    ubicacionObra?: string,
    mixer?: string
  ) => void;
  dosificacionParaEditarId?: string | null;
}

const OPCIONES_RESISTENCIA_FC = [
  '140 kg/cm²',
  '180 kg/cm²',
  '210 kg/cm²',
  '240 kg/cm²',
  '250 kg/cm²',
  '280 kg/cm²',
  '300 kg/cm²',
  '350 kg/cm²',
  '400 kg/cm²',
  '450 kg/cm²',
] as const;

const DOSIFICACIONES_PREDEFINIDAS: Record<
  string,
  {
    cemento_he: number;
    arena: number;
    grava: number;
    agua: number;
    plastificante: number;
    retardante: number;
    impermeabilizante: number;
  }
> = {
  '140 kg/cm²': { cemento_he: 240, arena: 1130, grava: 800, agua: 180, plastificante: 0, retardante: 1.00, impermeabilizante: 1.20 },
  '180 kg/cm²': { cemento_he: 260, arena: 1155, grava: 765, agua: 180, plastificante: 1.00, retardante: 1.00, impermeabilizante: 1.30 },
  '210 kg/cm²': { cemento_he: 280, arena: 1165, grava: 745, agua: 175, plastificante: 1.25, retardante: 1.00, impermeabilizante: 1.40 },
  '240 kg/cm²': { cemento_he: 290, arena: 1145, grava: 755, agua: 175, plastificante: 1.25, retardante: 1.00, impermeabilizante: 1.45 },
  '250 kg/cm²': { cemento_he: 295, arena: 1165, grava: 755, agua: 175, plastificante: 1.25, retardante: 1.00, impermeabilizante: 1.48 },
  '280 kg/cm²': { cemento_he: 315, arena: 1100, grava: 770, agua: 175, plastificante: 1.50, retardante: 1.50, impermeabilizante: 1.58 },
  '300 kg/cm²': { cemento_he: 325, arena: 1075, grava: 795, agua: 180, plastificante: 2.00, retardante: 2.00, impermeabilizante: 1.63 },
  '350 kg/cm²': { cemento_he: 350, arena: 1065, grava: 800, agua: 170, plastificante: 2.50, retardante: 2.00, impermeabilizante: 1.75 },
  '400 kg/cm²': { cemento_he: 375, arena: 1015, grava: 800, agua: 175, plastificante: 2.50, retardante: 2.50, impermeabilizante: 1.75 },
  '450 kg/cm²': { cemento_he: 405, arena: 985, grava: 815, agua: 175, plastificante: 2.50, retardante: 2.50, impermeabilizante: 2.00 },
};

const AC_MAXIMA_POR_RESISTENCIA: Record<string, string> = {
  '140 kg/cm²': '0.76',
  '180 kg/cm²': '0.72',
  '210 kg/cm²': '0.69',
  '240 kg/cm²': '0.65',
  '250 kg/cm²': '0.60',
  '280 kg/cm²': '0.57',
  '300 kg/cm²': '0.56',
  '350 kg/cm²': '0.50',
  '400 kg/cm²': '0.48',
  '450 kg/cm²': '0.44',
};

const STORAGE_KEY_AGREGADOS_LAB = 'civillab_dosif_agregados_lab_v2';
const TIPO_GRAVA_DEFAULT = '25.00 mm (1")';

interface AgregadosLabStorage {
  absorcionArenaPct: string;
  densidadSssArena: string;
  densidadSecaArena: string;
  moduloFinuraArena: string;
  pusArena: string;
  pucArena: string;
  absorcionGravaPct: string;
  densidadSssGrava: string;
  densidadSecaGrava: string;
  tamanoMaxNominalGrava: string;
  pusGrava: string;
  pucGrava: string;
  pesoEspecificoCemento: string;
}

const DEFAULT_AGREGADOS_LAB: AgregadosLabStorage = {
  absorcionArenaPct: '1.01',
  densidadSssArena: '2.650',
  densidadSecaArena: '2.624',
  moduloFinuraArena: '3.40',
  pusArena: '1778',
  pucArena: '1925',
  absorcionGravaPct: '0.82',
  densidadSssGrava: '2.662',
  densidadSecaGrava: '2.641',
  tamanoMaxNominalGrava: '25.00 mm (1")',
  pusGrava: '1374',
  pucGrava: '1480',
  pesoEspecificoCemento: '3.15',
};

function cargarParametrosAgregadosLocalStorage(): AgregadosLabStorage {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AGREGADOS_LAB);
    if (!raw) return DEFAULT_AGREGADOS_LAB;
    const parsed = JSON.parse(raw) as Partial<AgregadosLabStorage>;
    return {
      absorcionArenaPct: parsed.absorcionArenaPct ?? DEFAULT_AGREGADOS_LAB.absorcionArenaPct,
      densidadSssArena: parsed.densidadSssArena ?? DEFAULT_AGREGADOS_LAB.densidadSssArena,
      densidadSecaArena: parsed.densidadSecaArena ?? DEFAULT_AGREGADOS_LAB.densidadSecaArena,
      moduloFinuraArena: parsed.moduloFinuraArena ?? DEFAULT_AGREGADOS_LAB.moduloFinuraArena,
      pusArena: parsed.pusArena ?? DEFAULT_AGREGADOS_LAB.pusArena,
      pucArena: parsed.pucArena ?? DEFAULT_AGREGADOS_LAB.pucArena,
      absorcionGravaPct: parsed.absorcionGravaPct ?? DEFAULT_AGREGADOS_LAB.absorcionGravaPct,
      densidadSssGrava: parsed.densidadSssGrava ?? DEFAULT_AGREGADOS_LAB.densidadSssGrava,
      densidadSecaGrava: parsed.densidadSecaGrava ?? DEFAULT_AGREGADOS_LAB.densidadSecaGrava,
      tamanoMaxNominalGrava: parsed.tamanoMaxNominalGrava ?? DEFAULT_AGREGADOS_LAB.tamanoMaxNominalGrava,
      pusGrava: parsed.pusGrava ?? DEFAULT_AGREGADOS_LAB.pusGrava,
      pucGrava: parsed.pucGrava ?? DEFAULT_AGREGADOS_LAB.pucGrava,
      pesoEspecificoCemento: parsed.pesoEspecificoCemento ?? DEFAULT_AGREGADOS_LAB.pesoEspecificoCemento,
    };
  } catch {
    return DEFAULT_AGREGADOS_LAB;
  }
}

type CampoDisenoKey =
  | 'cemento'
  | 'arena'
  | 'grava'
  | 'agua'
  | 'plastificante'
  | 'retardante'
  | 'impermeabilizante'
  | 'acMaxima';

const CAMPOS_EDITADOS_VACIO: Record<CampoDisenoKey, boolean> = {
  cemento: false,
  arena: false,
  grava: false,
  agua: false,
  plastificante: false,
  retardante: false,
  impermeabilizante: false,
  acMaxima: false,
};

export const DosificacionesScreen: React.FC<DosificacionesScreenProps> = ({
  onIrAProbetas,
  dosificacionParaEditarId,
}) => {
  // Código aleatorio generado automáticamente con fecha
  const [codigoMuestra, setCodigoMuestra] = useDraftState<string>('dosif:codigoMuestra', () => generarCodigoMuestra('DOSIF'));

  // ID del registro cuando se está editando desde el historial (botón lápiz)
  const [editandoId, setEditandoId] = useDraftState<string | null>('dosif:editandoId', null);

  // Datos de Obra y Cliente
  const [cliente, setCliente] = useDraftState<string>('dosif:cliente', '');
  const [ubicacionObra, setUbicacionObra] = useDraftState<string>('dosif:ubicacionObra', '');
  const [elementosAFundir, setElementosAFundir] = useDraftState<string>('dosif:elementosAFundir', '');
  const [volumenTotalObraM3, setVolumenTotalObraM3] = useDraftState<string>('dosif:volumenTotalObraM3', '');

  // Conductor / Camión Mixer: Santiago Alvarado, Diego Chicaiza, Fernando Medina o Personalizado
  const [mixer, setMixer] = useDraftState<string>('dosif:mixer', CONDUCTOR_DEFECTO);
  const [esMixerPersonalizado, setEsMixerPersonalizado] = useDraftState<boolean>('dosif:esMixerPersonalizado', false);

  const mixerActual = useMemo(() => {
    if (esMixerPersonalizado) {
      return traducirConductorSiLegacy(mixer) ?? mixer;
    }
    return normalizarNombreConductor(mixer, CONDUCTOR_DEFECTO);
  }, [mixer, esMixerPersonalizado]);

  // Selector de Resistencia f'c + Opción Personalizado (por defecto)
  const [resistenciaDisenoSelect, setResistenciaDisenoSelect] = useDraftState<string>('dosif:resistenciaDisenoSelect', 'Personalizado');
  const [esResistenciaPersonalizada, setEsResistenciaPersonalizada] = useDraftState<boolean>('dosif:esResistenciaPersonalizada', false);
  const [resistenciaPersonalizada, setResistenciaPersonalizada] = useDraftState<string>('dosif:resistenciaPersonalizada', '');

  // Cantidades de diseño seco por 1 m³
  const [cementoKg, setCementoKg] = useDraftState<string>('dosif:cementoKg', '');
  const [arenaKg, setArenaKg] = useDraftState<string>('dosif:arenaKg', '');
  const [gravaKg, setGravaKg] = useDraftState<string>('dosif:gravaKg', '');
  const [aguaLitros, setAguaLitros] = useDraftState<string>('dosif:aguaLitros', '');
  const [plastificanteLitros, setPlastificanteLitros] = useDraftState<string>('dosif:plastificanteLitros', '');
  const [retardanteLitros, setRetardanteLitros] = useDraftState<string>('dosif:retardanteLitros', '');
  const [impermeabilizanteLitros, setImpermeabilizanteLitros] = useDraftState<string>('dosif:impermeabilizanteLitros', '');
  const [acMaximaInput, setAcMaximaInput] = useDraftState<string>('dosif:acMaximaInput', '');
  const [camposEditados, setCamposEditados] = useState<Record<CampoDisenoKey, boolean>>(CAMPOS_EDITADOS_VACIO);

  // Dosis reales opcionales de aditivos en planta
  const [plastificanteRealLitros, setPlastificanteRealLitros] = useDraftState<string>('dosif:plastificanteRealLitros', '');
  const [retardanteRealLitros, setRetardanteRealLitros] = useDraftState<string>('dosif:retardanteRealLitros', '');
  const [impermeabilizanteRealLitros, setImpermeabilizanteRealLitros] = useDraftState<string>('dosif:impermeabilizanteRealLitros', '');

  const ultimoParAgregadosRef = useRef<{ arena: number | null; grava: number | null }>({
    arena: arenaKg.trim() !== '' && !isNaN(parseFloat(arenaKg)) ? parseFloat(arenaKg) : null,
    grava: gravaKg.trim() !== '' && !isNaN(parseFloat(gravaKg)) ? parseFloat(gravaKg) : null,
  });

  // Parámetros de laboratorio ocultos y persistentes en localStorage
  const [paramInicial] = useState<AgregadosLabStorage>(() => cargarParametrosAgregadosLocalStorage());
  const [absorcionArenaPct, setAbsorcionArenaPct] = useState<string>(paramInicial.absorcionArenaPct);
  const [densidadSssArena, setDensidadSssArena] = useState<string>(paramInicial.densidadSssArena);
  const [densidadSecaArena, setDensidadSecaArena] = useState<string>(paramInicial.densidadSecaArena);
  const [moduloFinuraArena, setModuloFinuraArena] = useState<string>(paramInicial.moduloFinuraArena);
  const [pusArena, setPusArena] = useState<string>(paramInicial.pusArena);
  const [pucArena, setPucArena] = useState<string>(paramInicial.pucArena);
  const [absorcionGravaPct, setAbsorcionGravaPct] = useState<string>(paramInicial.absorcionGravaPct);
  const [densidadSssGrava, setDensidadSssGrava] = useState<string>(paramInicial.densidadSssGrava);
  const [densidadSecaGrava, setDensidadSecaGrava] = useState<string>(paramInicial.densidadSecaGrava);
  const [tamanoMaxNominalGrava, setTamanoMaxNominalGrava] = useState<string>(paramInicial.tamanoMaxNominalGrava);
  const [pusGrava, setPusGrava] = useState<string>(paramInicial.pusGrava);
  const [pucGrava, setPucGrava] = useState<string>(paramInicial.pucGrava);
  const [pesoEspecificoCemento, setPesoEspecificoCemento] = useState<string>(paramInicial.pesoEspecificoCemento);
  const [mostrarDatosLab, setMostrarDatosLab] = useState<boolean>(true);

  // Humedad diaria de agregados y trazabilidad desde Humedad de Planta
  const [humedadArenaPct, setHumedadArenaPct] = useDraftState<string>('dosif:humedadArenaPct', '');
  const [humedadGravaPct, setHumedadGravaPct] = useDraftState<string>('dosif:humedadGravaPct', '');
  const [humedadesPlanta, setHumedadesPlanta] = useState<HistoryItem<HumedadResult>[]>([]);
  const [busquedaHumedad, setBusquedaHumedad] = useState<string>('');
  const [humedadArenaRef, setHumedadArenaRef] = useDraftState<TrazabilidadHumedadAridoRef | null>('dosif:humedadArenaRef', null);
  const [humedadGravaRef, setHumedadGravaRef] = useDraftState<TrazabilidadHumedadAridoRef | null>('dosif:humedadGravaRef', null);

  // Registro de agua real ingresada en máquina
  const [aguaRealMaquinaInput, setAguaRealMaquinaInput] = useDraftState<string>('dosif:aguaRealMaquinaInput', '');
  const [aguaMaquinaEditadaManual, setAguaMaquinaEditadaManual] = useDraftState<boolean>('dosif:aguaMaquinaEditadaManual', false);

  // Responsable y Empresa Hormiloja
  const [elaboradorTipo, setElaboradorTipo] = useDraftState<'Ing. Juan F. Carrera' | 'otro'>('dosif:elaboradorTipo', 'Ing. Juan F. Carrera');
  const [elaboradorPersonalizado, setElaboradorPersonalizado] = useDraftState<string>('dosif:elaboradorPersonalizado', '');
  const [observaciones, setObservaciones] = useDraftState<string>('dosif:observaciones', '');

  const [ultimoGuardado, setUltimoGuardado] = useState<{
    input: DosificacionInput;
    result: DosificacionResult;
    codigo: string;
    cliente: string;
    resistencia: string;
    elementos: string;
    ubicacion: string;
    volumenObra: string;
    fechaHora?: string;
    modificaciones?: string[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardadoExitosoMsg, setGuardadoExitosoMsg] = useState<string | null>(null);
  const [mensajeEdicion, setMensajeEdicion] = useState<string | null>(null);
  const [historial, setHistorial] = useState<HistoryItem<DosificacionResult>[]>([]);

  const elaboradoPor =
    elaboradorTipo === 'otro'
      ? (elaboradorPersonalizado.trim() || 'Ing. Juan F. Carrera')
      : 'Ing. Juan F. Carrera';

  const resistenciaFinal =
    resistenciaDisenoSelect === 'Personalizado' || esResistenciaPersonalizada
      ? (resistenciaPersonalizada.trim() || 'Personalizado')
      : resistenciaDisenoSelect;

  const esPreset = resistenciaDisenoSelect !== 'Personalizado';

  // Autocompletado de Relación a/c Máxima Permitida para Personalizado o presets no inicializados
  useEffect(() => {
    if (resistenciaDisenoSelect === 'Personalizado') {
      if (!camposEditados.acMaxima) {
        const cem = parseFloat(cementoKg);
        const ag = parseFloat(aguaLitros);
        if (!isNaN(cem) && cem > 0 && !isNaN(ag) && ag > 0) {
          setAcMaximaInput(((ag / cem) + 0.01).toFixed(2));
        } else {
          setAcMaximaInput('');
        }
      }
    } else if (!camposEditados.acMaxima && !acMaximaInput) {
      const acPreset = AC_MAXIMA_POR_RESISTENCIA[resistenciaDisenoSelect];
      if (acPreset) {
        setAcMaximaInput(acPreset);
      }
    }
  }, [resistenciaDisenoSelect, cementoKg, aguaLitros, camposEditados.acMaxima]);

  useEffect(() => {
    const payload: AgregadosLabStorage = {
      absorcionArenaPct,
      densidadSssArena,
      densidadSecaArena,
      moduloFinuraArena,
      pusArena,
      pucArena,
      absorcionGravaPct,
      densidadSssGrava,
      densidadSecaGrava,
      tamanoMaxNominalGrava,
      pusGrava,
      pucGrava,
      pesoEspecificoCemento,
    };
    try {
      localStorage.setItem(STORAGE_KEY_AGREGADOS_LAB, JSON.stringify(payload));
      window.dispatchEvent(new CustomEvent('civillab_lab_updated'));
    } catch {
      // Ignorar si almacenamiento restringido
    }
  }, [
    absorcionArenaPct,
    densidadSssArena,
    densidadSecaArena,
    moduloFinuraArena,
    pusArena,
    pucArena,
    absorcionGravaPct,
    densidadSssGrava,
    densidadSecaGrava,
    tamanoMaxNominalGrava,
    pusGrava,
    pucGrava,
    pesoEspecificoCemento,
  ]);

  // Sincronizar porcentaje de humedad si existe una medición vinculada guardada en draft y el campo está vacío
  useEffect(() => {
    if (humedadArenaRef && humedadArenaPct.trim() === '') {
      setHumedadArenaPct(humedadArenaRef.humedadPct.toFixed(2));
    }
  }, [humedadArenaRef]);

  useEffect(() => {
    if (humedadGravaRef && humedadGravaPct.trim() === '') {
      setHumedadGravaPct(humedadGravaRef.humedadPct.toFixed(2));
    }
  }, [humedadGravaRef]);

  // Fórmulas internas ocultas (EXCLUSIVAMENTE POR BACHE DE 1 M³)
  const cementoSeco = parseFloat(cementoKg) || 0;
  const arenaSeca = parseFloat(arenaKg) || 0;
  const gravaSeca = parseFloat(gravaKg) || 0;
  const aguaDiseno = parseFloat(aguaLitros) || 0;

  const absArenaParsed = parseFloat(absorcionArenaPct);
  const absArena = isNaN(absArenaParsed) ? 0 : absArenaParsed;
  const densArenaParsed = parseFloat(densidadSssArena);
  const densArena = !isNaN(densArenaParsed) && densArenaParsed > 0 ? densArenaParsed : 2.65;
  const humArenaParsed = parseFloat(humedadArenaPct);
  const tieneHumArena = humedadArenaPct.trim() !== '' && !isNaN(humArenaParsed);
  const humArena = tieneHumArena ? humArenaParsed : 0;

  const absGravaParsed = parseFloat(absorcionGravaPct);
  const absGrava = isNaN(absGravaParsed) ? 0 : absGravaParsed;
  const densGravaParsed = parseFloat(densidadSssGrava);
  const densGrava = !isNaN(densGravaParsed) && densGravaParsed > 0 ? densGravaParsed : 2.662;
  const humGravaParsed = parseFloat(humedadGravaPct);
  const tieneHumGrava = humedadGravaPct.trim() !== '' && !isNaN(humGravaParsed);
  const humGrava = tieneHumGrava ? humGravaParsed : 0;

  const aguaAportadaArena = tieneHumArena ? arenaSeca * ((humArena - absArena) / 100) : 0;
  const aguaAportadaGrava = tieneHumGrava ? gravaSeca * ((humGrava - absGrava) / 100) : 0;
  const aguaRealPlanta = aguaDiseno - aguaAportadaArena - aguaAportadaGrava;
  const acReal = cementoSeco > 0 ? (aguaRealPlanta + aguaAportadaArena + aguaAportadaGrava) / cementoSeco : 0;

  const arenaEnBalanza = tieneHumArena ? arenaSeca * (1 + humArena / 100) : arenaSeca;
  const gravaEnBalanza = tieneHumGrava ? gravaSeca * (1 + humGrava / 100) : gravaSeca;

  const acMaxParsed = parseFloat(acMaximaInput);
  const relacionAcMaxima = !isNaN(acMaxParsed) && acMaxParsed > 0 ? acMaxParsed : null;
  const aguaTotalMaxima = relacionAcMaxima !== null ? cementoSeco * relacionAcMaxima : null;
  const aguaMaximaPlanta =
    aguaTotalMaxima !== null ? aguaTotalMaxima - aguaAportadaArena - aguaAportadaGrava : null;

  const formatearPesoAgregado = (valor: number): string => {
    const redondeado = Number(Math.max(0, valor).toFixed(1));
    return String(redondeado);
  };

  const manejarCambioArena = (valorRaw: string) => {
    setArenaKg(valorRaw);
    const nuevaArena = parseFloat(valorRaw);
    if (valorRaw.trim() === '' || isNaN(nuevaArena)) {
      if (esPreset) setCamposEditados((prev) => ({ ...prev, arena: true }));
      return;
    }

    const gravaVisible = parseFloat(gravaKg);
    const arenaAnterior =
      ultimoParAgregadosRef.current.arena !== null
        ? ultimoParAgregadosRef.current.arena
        : null;
    const gravaAnterior =
      ultimoParAgregadosRef.current.grava !== null
        ? (gravaKg.trim() !== '' && !isNaN(gravaVisible) && gravaVisible === 0 && ultimoParAgregadosRef.current.grava < 0
            ? 0
            : ultimoParAgregadosRef.current.grava)
        : gravaKg.trim() !== '' && !isNaN(gravaVisible)
          ? gravaVisible
          : null;

    if (arenaAnterior !== null && gravaAnterior !== null && densArena > 0 && densGrava > 0) {
      const nuevoPesoGrava =
        gravaAnterior - (nuevaArena - arenaAnterior) * (densGrava / densArena);
      setGravaKg(formatearPesoAgregado(nuevoPesoGrava));
      ultimoParAgregadosRef.current = {
        arena: nuevaArena,
        grava: nuevoPesoGrava,
      };
      setCamposEditados((prev) => ({ ...prev, arena: true, grava: true }));
    } else {
      ultimoParAgregadosRef.current = {
        ...ultimoParAgregadosRef.current,
        arena: nuevaArena,
      };
      if (esPreset) setCamposEditados((prev) => ({ ...prev, arena: true }));
    }
  };

  const manejarCambioGrava = (valorRaw: string) => {
    setGravaKg(valorRaw);
    const nuevaGrava = parseFloat(valorRaw);
    if (valorRaw.trim() === '' || isNaN(nuevaGrava)) {
      if (esPreset) setCamposEditados((prev) => ({ ...prev, grava: true }));
      return;
    }

    const arenaVisible = parseFloat(arenaKg);
    const gravaAnterior =
      ultimoParAgregadosRef.current.grava !== null
        ? (gravaKg.trim() !== '' && !isNaN(parseFloat(gravaKg)) && parseFloat(gravaKg) === 0 && ultimoParAgregadosRef.current.grava < 0
            ? 0
            : ultimoParAgregadosRef.current.grava)
        : null;
    const arenaAnterior =
      ultimoParAgregadosRef.current.arena !== null
        ? (arenaKg.trim() !== '' && !isNaN(arenaVisible) && arenaVisible === 0 && ultimoParAgregadosRef.current.arena < 0
            ? 0
            : ultimoParAgregadosRef.current.arena)
        : arenaKg.trim() !== '' && !isNaN(arenaVisible)
          ? arenaVisible
          : null;

    if (gravaAnterior !== null && arenaAnterior !== null && densArena > 0 && densGrava > 0) {
      const nuevoPesoArena =
        arenaAnterior - (nuevaGrava - gravaAnterior) * (densArena / densGrava);
      setArenaKg(formatearPesoAgregado(nuevoPesoArena));
      ultimoParAgregadosRef.current = {
        arena: nuevoPesoArena,
        grava: nuevaGrava,
      };
      setCamposEditados((prev) => ({ ...prev, arena: true, grava: true }));
    } else {
      ultimoParAgregadosRef.current = {
        ...ultimoParAgregadosRef.current,
        grava: nuevaGrava,
      };
      if (esPreset) setCamposEditados((prev) => ({ ...prev, grava: true }));
    }
  };

  const excedeAcMaxima =
    relacionAcMaxima !== null &&
    aguaMaximaPlanta !== null &&
    cementoSeco > 0 &&
    aguaDiseno > 0 &&
    (aguaRealPlanta > aguaMaximaPlanta + 1e-6 || acReal > relacionAcMaxima + 1e-6);

  // Registro de agua real en máquina (por 1 m³)
  const aguaMaquinaDefaultStr = aguaDiseno > 0 ? aguaRealPlanta.toFixed(1) : '';
  const aguaMaquinaInputMostrar = aguaMaquinaEditadaManual
    ? aguaRealMaquinaInput
    : aguaMaquinaDefaultStr;
  const aguaMaquinaParsed = parseFloat(aguaRealMaquinaInput);
  const aguaMaquinaVal = aguaMaquinaEditadaManual
    ? aguaRealMaquinaInput.trim() === '' || isNaN(aguaMaquinaParsed)
      ? 0
      : aguaMaquinaParsed
    : aguaRealPlanta;
  const variacionAguaMaquina = aguaMaquinaVal - aguaRealPlanta;
  const variacionAguaMaquinaSigno = variacionAguaMaquina >= 0 ? '+' : '-';
  const variacionAguaMaquinaFormatted = `${variacionAguaMaquinaSigno}${Math.abs(variacionAguaMaquina).toFixed(1)} L/m³`;
  const aguaTotalEfectivaMaquina = aguaMaquinaVal + aguaAportadaArena + aguaAportadaGrava;
  const acEfectivaRealMaquina =
    cementoSeco > 0 ? aguaTotalEfectivaMaquina / cementoSeco : 0;
  const excedeAcMaximaMaquina =
    relacionAcMaxima !== null &&
    cementoSeco > 0 &&
    aguaDiseno > 0 &&
    acEfectivaRealMaquina > relacionAcMaxima + 1e-6;
  const porcentajeArenaAgregadoTotal =
    arenaSeca + gravaSeca > 0 ? (arenaSeca / (arenaSeca + gravaSeca)) * 100 : 0;

  useEffect(() => {
    const items = HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion');
    setHistorial(items);
    setHumedadesPlanta(HistoryStorage.obtenerHistorial<HumedadResult>('humedad'));

    if (dosificacionParaEditarId) {
      const match = items.find((it) => it.id === dosificacionParaEditarId);
      if (match) {
        cargarDesdeHistorial(match);
      }
    }

    const onUpdate = () => {
      setHumedadesPlanta(HistoryStorage.obtenerHistorial<HumedadResult>('humedad'));
    };
    window.addEventListener('civillab_history_updated', onUpdate);
    window.addEventListener('storage', onUpdate);
    return () => {
      window.removeEventListener('civillab_history_updated', onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, [dosificacionParaEditarId]);

  const humedadesArena = useMemo(() => {
    return humedadesPlanta.filter((item) => {
      const tipo = String(
        item.datosEntrada?.tipoArido || item.resumenPrincipal || item.identificador || ''
      ).toLowerCase();
      return !tipo.includes('grava');
    });
  }, [humedadesPlanta]);

  const humedadesGrava = useMemo(() => {
    return humedadesPlanta.filter((item) => {
      const tipo = String(
        item.datosEntrada?.tipoArido || item.resumenPrincipal || item.identificador || ''
      ).toLowerCase();
      return tipo.includes('grava');
    });
  }, [humedadesPlanta]);

  const sugerenciasHumedad = useMemo<AutocompleteSuggestion[]>(() => {
    return humedadesPlanta.map((item) => {
      const tipoRaw = String(
        item.datosEntrada?.tipoArido || item.resumenPrincipal || item.identificador || ''
      ).toLowerCase();
      const tipoArido: 'Arena' | 'Grava' = tipoRaw.includes('grava') ? 'Grava' : 'Arena';
      const cod = item.datosEntrada?.codigoMuestra || item.identificador.split('•')[0].trim();
      const acopio = item.datosEntrada?.acopioProcedencia || item.datosEntrada?.elementosAFundir || 'Planta';
      const pct = item.resultado?.contenidoHumedad;
      const pctStr = pct !== undefined ? `${pct.toFixed(2)} %` : '-';
      const fechaStr = formatearFechaHoraDMY(item.datosEntrada?.fechaHora || item.fecha);
      return {
        id: `hum_${item.id}`,
        value: `${tipoArido} ${cod} ${acopio}`,
        label: `${tipoArido} (${pctStr}) • ${acopio}`,
        tipo: 'Humedad',
        secondaryText: `${cod} • ${fechaStr}`,
        payload: { item, tipo: tipoArido },
      };
    });
  }, [humedadesPlanta]);

  const humedadesArenaFiltradas = useMemo(() => {
    if (!busquedaHumedad.trim()) return humedadesArena.slice(0, 3);
    return humedadesArena.filter((item) => {
      const cod = item.datosEntrada?.codigoMuestra || item.identificador || '';
      const acopio = item.datosEntrada?.acopioProcedencia || '';
      const fechaStr = formatearFechaHoraDMY(item.datosEntrada?.fechaHora || item.fecha);
      const pct = item.resultado?.contenidoHumedad?.toFixed(2) || '';
      return coincideTextoBusqueda(`Arena ${cod} ${acopio} ${fechaStr} ${pct}`, busquedaHumedad);
    });
  }, [humedadesArena, busquedaHumedad]);

  const humedadesGravaFiltradas = useMemo(() => {
    if (!busquedaHumedad.trim()) return humedadesGrava.slice(0, 3);
    return humedadesGrava.filter((item) => {
      const cod = item.datosEntrada?.codigoMuestra || item.identificador || '';
      const acopio = item.datosEntrada?.acopioProcedencia || '';
      const fechaStr = formatearFechaHoraDMY(item.datosEntrada?.fechaHora || item.fecha);
      const pct = item.resultado?.contenidoHumedad?.toFixed(2) || '';
      return coincideTextoBusqueda(`Grava ${cod} ${acopio} ${fechaStr} ${pct}`, busquedaHumedad);
    });
  }, [humedadesGrava, busquedaHumedad]);

  const seleccionarHumedadPlanta = (item: HistoryItem<HumedadResult>, tipo: 'Arena' | 'Grava') => {
    const humVal = item.resultado?.contenidoHumedad;
    if (humVal === undefined || isNaN(humVal)) return;
    const d = item.datosEntrada || {};
    const ref: TrazabilidadHumedadAridoRef = {
      id: item.id,
      codigoMuestra: d.codigoMuestra || item.identificador.split('•')[0].trim(),
      fechaHora: d.fechaHora || item.fecha,
      tipoArido: tipo,
      acopioProcedencia: d.acopioProcedencia || d.elementosAFundir || d.obra || 'Acopio Principal de Planta',
      condicionClimatica: d.condicionClimatica || d.ubicacionObra || undefined,
      humedadPct: Number(humVal.toFixed(2)),
      absorcionRefPct: item.resultado?.absorcionReferenciaPct,
      humedadLibrePct: item.resultado?.humedadSuperficialLibrePct,
      pesoTaraG: item.resultado?.pesoTaraG,
      pesoHumedoG: d.ph ? parseFloat(d.ph) : item.resultado?.pesoHumedoNetoG,
      pesoSecoG: d.ps ? parseFloat(d.ps) : item.resultado?.pesoSecoNetoG,
      masaAguaG: item.resultado?.masaAgua,
      elaboradoPor: d.elaboradoPor,
    };
    if (tipo === 'Arena') {
      setHumedadArenaRef(ref);
      setHumedadArenaPct(humVal.toFixed(2));
    } else {
      setHumedadGravaRef(ref);
      setHumedadGravaPct(humVal.toFixed(2));
    }
  };

  const refrescarHistorial = () => {
    setHistorial(HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion'));
  };

  const nuevoCodigoAleatorio = () => {
    setCodigoMuestra(generarCodigoMuestra('DOSIF'));
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  const cancelarEdicion = () => {
    setEditandoId(null);
    setMensajeEdicion(null);
    limpiarFormulario();
  };

  const limpiarFormulario = () => {
    const lab = cargarParametrosAgregadosLocalStorage();
    setCliente('');
    setUbicacionObra('');
    setElementosAFundir('');
    setVolumenTotalObraM3('');
    setCementoKg('');
    setArenaKg('');
    setGravaKg('');
    setAguaLitros('');
    setPlastificanteLitros('');
    setRetardanteLitros('');
    setImpermeabilizanteLitros('');
    setPlastificanteRealLitros('');
    setRetardanteRealLitros('');
    setImpermeabilizanteRealLitros('');
    setAbsorcionArenaPct(lab.absorcionArenaPct);
    setDensidadSssArena(lab.densidadSssArena);
    setDensidadSecaArena(lab.densidadSecaArena);
    setModuloFinuraArena(lab.moduloFinuraArena);
    setPusArena(lab.pusArena);
    setPucArena(lab.pucArena);
    setHumedadArenaPct('');
    setHumedadArenaRef(null);
    setAbsorcionGravaPct(lab.absorcionGravaPct);
    setDensidadSssGrava(lab.densidadSssGrava);
    setDensidadSecaGrava(lab.densidadSecaGrava);
    setTamanoMaxNominalGrava(lab.tamanoMaxNominalGrava);
    setPusGrava(lab.pusGrava);
    setPucGrava(lab.pucGrava);
    setPesoEspecificoCemento(lab.pesoEspecificoCemento);
    setHumedadGravaPct('');
    setHumedadGravaRef(null);
    setAcMaximaInput('');
    setAguaRealMaquinaInput('');
    setAguaMaquinaEditadaManual(false);
    setCamposEditados(CAMPOS_EDITADOS_VACIO);
    ultimoParAgregadosRef.current = { arena: null, grava: null };
    setObservaciones('');
    setEsResistenciaPersonalizada(false);
    setResistenciaPersonalizada('');
    setResistenciaDisenoSelect('Personalizado');
    setMixer(CONDUCTOR_DEFECTO);
    setEsMixerPersonalizado(false);
    setCodigoMuestra(generarCodigoMuestra('DOSIF'));
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  useAutoDateRefresh({
    codigoActual: codigoMuestra,
    isEditing: Boolean(editandoId),
    onDayChanged: () => {
      limpiarBorradoresModulo('dosif', ['elaboradorTipo', 'elaboradorPersonalizado']);
      limpiarFormulario();
    },
  });

  const calcular = (guardar = true) => {
    setErrorMsg(null);

    if (!cliente.trim()) {
      setErrorMsg('Debe ingresar el Nombre del Cliente o Constructora.');
      return;
    }
    if (!elementosAFundir.trim()) {
      setErrorMsg('Debe ingresar los Elementos a fundir (ej: Losa, Columnas, Zapatas).');
      return;
    }
    const mixerFinal = esMixerPersonalizado
      ? (traducirConductorSiLegacy(mixer) ?? '').trim()
      : normalizarNombreConductor(mixer, CONDUCTOR_DEFECTO);
    if (!mixerFinal) {
      setErrorMsg('Debe seleccionar o escribir el conductor del camión mixer.');
      return;
    }

    const c = parseFloat(cementoKg);
    const ar = parseFloat(arenaKg);
    const gr = parseFloat(gravaKg) || 0;
    const ag = parseFloat(aguaLitros);
    const plastL = parseFloat(plastificanteLitros) || 0;
    const retL = parseFloat(retardanteLitros) || 0;
    const impL = parseFloat(impermeabilizanteLitros) || 0;

    if (isNaN(c) || c <= 0) {
      setErrorMsg('Debe ingresar la cantidad de Cemento HE en kg/m³ (mayor a 0).');
      return;
    }
    if (isNaN(ar) || ar < 0) {
      setErrorMsg('Debe ingresar la cantidad de Arena en kg/m³ (mayor o igual a 0).');
      return;
    }
    if (isNaN(ag) || ag <= 0) {
      setErrorMsg('Debe ingresar el Agua de mezcla en Litros/m³ (mayor a 0).');
      return;
    }

    const plastCc = plastL > 50 ? plastL : plastL * 1000;
    const retCc = retL > 50 ? retL : retL * 1000;
    const impCc = impL > 50 ? impL : impL * 1000;

    const plastRealLNum = plastificanteRealLitros.trim() !== '' ? parseFloat(plastificanteRealLitros) : NaN;
    const retRealLNum = retardanteRealLitros.trim() !== '' ? parseFloat(retardanteRealLitros) : NaN;
    const impRealLNum = impermeabilizanteRealLitros.trim() !== '' ? parseFloat(impermeabilizanteRealLitros) : NaN;

    const plastRealCc = !isNaN(plastRealLNum) ? (plastRealLNum > 50 ? plastRealLNum : plastRealLNum * 1000) : plastCc;
    const retRealCc = !isNaN(retRealLNum) ? (retRealLNum > 50 ? retRealLNum : retRealLNum * 1000) : retCc;
    const impRealCc = !isNaN(impRealLNum) ? (impRealLNum > 50 ? impRealLNum : impRealLNum * 1000) : impCc;

    const volObraParsed = parseFloat(volumenTotalObraM3);
    const volObraNum = !isNaN(volObraParsed) && volObraParsed > 0 ? volObraParsed : undefined;

    const trazabilidadHumedad: TrazabilidadHumedadRef | undefined =
      humedadArenaRef || humedadGravaRef
        ? {
            arena: humedadArenaRef || undefined,
            grava: humedadGravaRef || undefined,
          }
        : undefined;

    const labData: LaboratorioMaterialesDosif = {
      procedencia: 'El Plateado - Loja',
      codigoArena: '01FA-HL-2026',
      codigoGrava: '01CA-HL-2026',
      densidadSssArena: densArena,
      densidadSecaArena: !isNaN(parseFloat(densidadSecaArena)) ? parseFloat(densidadSecaArena) : undefined,
      moduloFinuraArena: !isNaN(parseFloat(moduloFinuraArena)) ? parseFloat(moduloFinuraArena) : undefined,
      pusArena: !isNaN(parseFloat(pusArena)) ? parseFloat(pusArena) : undefined,
      pucArena: !isNaN(parseFloat(pucArena)) ? parseFloat(pucArena) : undefined,
      absorcionArenaPct: absArena,
      humedadArenaPct: tieneHumArena ? humArena : undefined,
      densidadSssGrava: densGrava,
      densidadSecaGrava: !isNaN(parseFloat(densidadSecaGrava)) ? parseFloat(densidadSecaGrava) : undefined,
      tamanoMaxNominalGrava: tamanoMaxNominalGrava.trim() || TIPO_GRAVA_DEFAULT,
      pusGrava: !isNaN(parseFloat(pusGrava)) ? parseFloat(pusGrava) : undefined,
      pucGrava: !isNaN(parseFloat(pucGrava)) ? parseFloat(pucGrava) : undefined,
      absorcionGravaPct: absGrava,
      humedadGravaPct: tieneHumGrava ? humGrava : undefined,
      pesoEspecificoCemento: !isNaN(parseFloat(pesoEspecificoCemento)) ? parseFloat(pesoEspecificoCemento) : 3.15,
    };

    const inputData: DosificacionInput = {
      codigoMuestra,
      cliente: cliente.trim(),
      ubicacionObra: ubicacionObra.trim(),
      obra: elementosAFundir.trim(),
      elementosAFundir: elementosAFundir.trim(),
      resistenciaDiseno: resistenciaFinal,
      volumenMezclaM3: 1,
      volumenTotalObraM3: volObraNum,
      tipoGrava: tamanoMaxNominalGrava.trim() || TIPO_GRAVA_DEFAULT,
      mixer: mixerFinal,
      materiales: {
        cementoKg: c,
        arenaKg: ar,
        gravaKg: gr,
        tipoGrava: tamanoMaxNominalGrava.trim() || TIPO_GRAVA_DEFAULT,
        aguaLitros: ag,
        plastificanteCc: plastCc,
        retardanteCc: retCc,
        impermeabilizanteCc: impCc,
        plastificanteRealCc: plastRealCc,
        retardanteRealCc: retRealCc,
        impermeabilizanteRealCc: impRealCc,
        absorcionArenaPct: absArena,
        densidadSssArena: densArena,
        densidadSecaArena: labData.densidadSecaArena,
        moduloFinuraArena: labData.moduloFinuraArena,
        pusArena: labData.pusArena,
        pucArena: labData.pucArena,
        humedadArenaPct: tieneHumArena ? humArena : undefined,
        absorcionGravaPct: absGrava,
        densidadSssGrava: densGrava,
        densidadSecaGrava: labData.densidadSecaGrava,
        tamanoMaxNominalGrava: labData.tamanoMaxNominalGrava,
        pusGrava: labData.pusGrava,
        pucGrava: labData.pucGrava,
        humedadGravaPct: tieneHumGrava ? humGrava : undefined,
        pesoEspecificoCemento: labData.pesoEspecificoCemento,
        acMaxima: relacionAcMaxima ?? undefined,
      },
      elaboradoPor,
      empresa: 'Hormiloja',
      observaciones: observaciones.trim(),
      aguaRealMaquinaL: aguaMaquinaVal,
      trazabilidadHumedad,
      laboratorioMateriales: labData,
    };

    const res = DosificacionEngine.calcular(inputData);
    if (res.ok) {
      setErrorMsg(null);

      if (guardar) {
        const fechaNow = formatearFechaHoraDMY(new Date());
        const registroPrevio = editandoId
          ? HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion').find((h) => h.id === editandoId)
          : undefined;
        const fechaOriginalDato =
          registroPrevio?.createdAt ||
          registroPrevio?.datosEntrada?.trazabilidadDosificacion?.fechaHora ||
          registroPrevio?.fecha ||
          fechaNow;

        const snapshotDosif: TrazabilidadDosificacionSnapshot = {
          codigoDosificacion: codigoMuestra,
          fechaHora: fechaOriginalDato,
          cliente: cliente.trim(),
          ubicacionObra: ubicacionObra.trim() || undefined,
          elementosAFundir: elementosAFundir.trim(),
          resistenciaDiseno: resistenciaFinal,
          volumenTotalObraM3: volObraNum,
          volumenBacheM3: 1,
          mixer: mixerFinal,
          tipoGrava: inputData.tipoGrava,
          cementoKg: c,
          arenaKg: ar,
          gravaKg: gr,
          arenaHumedaKgM3: arenaEnBalanza,
          gravaHumedaKgM3: gravaEnBalanza,
          aguaAportadaArenaL: aguaAportadaArena,
          aguaAportadaGravaL: aguaAportadaGrava,
          aguaDisenoL: ag,
          aguaRealPlantaL: aguaRealPlanta,
          aguaMaxPermitidaL: aguaMaximaPlanta ?? undefined,
          aguaRealMaquinaL: aguaMaquinaVal,
          variacionAguaMaquinaL: variacionAguaMaquina,
          aguaTotalEfectivaL: aguaTotalEfectivaMaquina,
          relacionAcDiseno: c > 0 ? ag / c : undefined,
          relacionAcMaxima: relacionAcMaxima ?? undefined,
          relacionAcEfectivaReal: acEfectivaRealMaquina,
          plastificanteCc: plastCc,
          plastificanteRealCc: plastRealCc,
          retardanteCc: retCc,
          retardanteRealCc: retRealCc,
          impermeabilizanteCc: impCc,
          impermeabilizanteRealCc: impRealCc,
          porcentajeArenaAgregadoTotal,
          laboratorio: labData,
          trazabilidadHumedad,
        };

        const clienteStr = cliente.trim() ? `${cliente.trim()} • ` : '';
        const elemStr = elementosAFundir.trim() ? ` • ${elementosAFundir.trim()}` : '';
        const volObraBadge = volObraNum !== undefined ? ` | Obra: ${volObraNum} m³` : '';

        const itemData = {
          identificador: `${codigoMuestra} • ${clienteStr}${resistenciaFinal}${elemStr}`,
          resumenPrincipal: `f'c: ${resistenciaFinal}${volObraBadge} | Bache 1 m³ | a/c real: ${acEfectivaRealMaquina.toFixed(2)}`,
          resumenSecundario: `Agua Máq: ${aguaMaquinaVal.toFixed(1)} L/m³ | Planta: ${aguaRealPlanta.toFixed(1)} L/m³ | Arena Bal: ${arenaEnBalanza.toFixed(1)} kg | Grava Bal: ${gravaEnBalanza.toFixed(1)} kg`,
          datosEntrada: {
            ...inputData,
            ubicacionObra: ubicacionObra.trim(),
            tipoGrava: inputData.tipoGrava,
            cementoKg: String(c),
            arenaKg: String(ar),
            gravaKg: String(gr),
            aguaLitros: String(ag),
            plastificanteCc: String(plastCc),
            retardanteCc: String(retCc),
            impermeabilizanteCc: String(impCc),
            plastificanteRealCc: String(plastRealCc),
            retardanteRealCc: String(retRealCc),
            impermeabilizanteRealCc: String(impRealCc),
            plastificanteLitros: String(plastL > 50 ? plastL / 1000 : plastL),
            retardanteLitros: String(retL > 50 ? retL / 1000 : retL),
            impermeabilizanteLitros: String(impL > 50 ? impL / 1000 : impL),
            absorcionArenaPct: String(absArena),
            densidadSssArena: String(densArena),
            humedadArenaPct: tieneHumArena ? String(humArena) : undefined,
            absorcionGravaPct: String(absGrava),
            densidadSssGrava: String(densGrava),
            humedadGravaPct: tieneHumGrava ? String(humGrava) : undefined,
            acMaxima: relacionAcMaxima !== null ? String(relacionAcMaxima) : '',
            aguaRealMaquinaL: String(aguaMaquinaVal),
            aguaTotalEfectivaL: String(aguaTotalEfectivaMaquina),
            relacionAcEfectivaReal: acEfectivaRealMaquina.toFixed(2),
            porcentajeArenaAgregadoTotal: porcentajeArenaAgregadoTotal.toFixed(1),
            volumenMezclaM3: '1',
            volumenTotalObraM3: volObraNum !== undefined ? String(volObraNum) : '',
            trazabilidadHumedad,
            laboratorioMateriales: labData,
            trazabilidadDosificacion: snapshotDosif,
          },
          resultado: {
            ...res.value,
            mixer: mixerFinal,
          },
        };

        let registroGuardado: HistoryItem<DosificacionResult> | undefined;
        if (editandoId) {
          const actualizado = HistoryStorage.actualizarItem<DosificacionResult>(
            'dosificacion',
            editandoId,
            itemData
          );
          if (actualizado) {
            registroGuardado = HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion').find(
              (h) => h.id === editandoId
            );
          } else {
            registroGuardado = HistoryStorage.guardarItem<DosificacionResult>('dosificacion', itemData);
          }
          setGuardadoExitosoMsg(`¡Dosificación ${codigoMuestra} actualizada y respaldada en PDF!`);
        } else {
          registroGuardado = HistoryStorage.guardarItem<DosificacionResult>('dosificacion', itemData);
          setGuardadoExitosoMsg(`¡Dosificación ${codigoMuestra} guardada y respaldada en PDF!`);
        }

        const fechaParaReporte = registroGuardado?.createdAt || registroGuardado?.fecha || fechaNow;

        setUltimoGuardado({
          input: inputData,
          result: res.value,
          codigo: codigoMuestra,
          cliente: cliente.trim(),
          resistencia: resistenciaFinal,
          elementos: elementosAFundir.trim(),
          ubicacion: ubicacionObra.trim(),
          volumenObra: volObraNum !== undefined ? String(volObraNum) : '1',
          fechaHora: fechaParaReporte,
          modificaciones: registroGuardado?.modificaciones,
        });

        HistoryStorage.propagarActualizacionDosificacion(codigoMuestra, {
          cliente: cliente.trim(),
          ubicacionObra: ubicacionObra.trim(),
          elementosAFundir: elementosAFundir.trim(),
          resistenciaDiseno: resistenciaFinal,
          volumenMezclaM3: 1,
          volumenTotalObraM3: volObraNum,
          tipoGrava: inputData.tipoGrava,
          mixer: mixerFinal,
          materiales: inputData.materiales,
          trazabilidadHumedad,
          trazabilidadDosificacion: snapshotDosif,
        });

        refrescarHistorial();

        CivilLabExporter.exportarDosificacionPdf(
          inputData,
          res.value,
          fechaParaReporte,
          registroGuardado?.modificaciones
        );

        limpiarFormulario();
        setTimeout(() => setGuardadoExitosoMsg(null), 5000);
      }
    } else {
      setErrorMsg(res.error);
    }
  };

  const cargarDesdeHistorial = (item: HistoryItem<DosificacionResult>) => {
    if (item.datosEntrada) {
      const d = item.datosEntrada;
      const lab = cargarParametrosAgregadosLocalStorage();
      setEditandoId(item.id);
      setCodigoMuestra(d.codigoMuestra ?? item.identificador.split('•')[0].trim());
      setCliente(d.cliente ?? '');
      setUbicacionObra(d.ubicacionObra ?? '');
      setElementosAFundir(d.elementosAFundir ?? '');
      setVolumenTotalObraM3(
        d.volumenTotalObraM3 !== undefined && String(d.volumenTotalObraM3) !== ''
          ? String(d.volumenTotalObraM3)
          : ''
      );
      const mixerCargado = normalizarNombreConductor(d.mixer ?? item.resultado?.mixer, CONDUCTOR_DEFECTO);
      setMixer(mixerCargado);
      setEsMixerPersonalizado(!NOMBRES_CONDUCTORES_COMPLETOS.includes(mixerCargado));

      const fc = d.resistenciaDiseno ?? 'Personalizado';
      if ((OPCIONES_RESISTENCIA_FC as readonly string[]).includes(fc)) {
        setResistenciaDisenoSelect(fc);
        setEsResistenciaPersonalizada(false);
        setResistenciaPersonalizada('');
      } else {
        setResistenciaDisenoSelect('Personalizado');
        setEsResistenciaPersonalizada(true);
        setResistenciaPersonalizada(fc === 'Personalizado' ? '' : fc);
      }

      const cemStr = String(d.cementoKg ?? d.materiales?.cementoKg ?? '');
      const arStr = String(d.arenaKg ?? d.materiales?.arenaKg ?? '');
      const grStr = String(d.gravaKg ?? d.materiales?.gravaKg ?? '');
      setCementoKg(cemStr);
      setArenaKg(arStr);
      setGravaKg(grStr);
      const arNum = parseFloat(arStr);
      const grNum = parseFloat(grStr);
      ultimoParAgregadosRef.current = {
        arena: arStr.trim() !== '' && !isNaN(arNum) ? arNum : null,
        grava: grStr.trim() !== '' && !isNaN(grNum) ? grNum : null,
      };
      setAguaLitros(String(d.aguaLitros ?? d.materiales?.aguaLitros ?? ''));

      const pCc = d.plastificanteCc ?? d.materiales?.plastificanteCc;
      const pL = d.plastificanteLitros ?? (pCc !== undefined && pCc !== '' ? (parseFloat(pCc) / 1000).toFixed(2) : '');
      setPlastificanteLitros(String(pL));

      const rCc = d.retardanteCc ?? d.materiales?.retardanteCc;
      const rL = d.retardanteLitros ?? (rCc !== undefined && rCc !== '' ? (parseFloat(rCc) / 1000).toFixed(2) : '');
      setRetardanteLitros(String(rL));

      const iCc = d.impermeabilizanteCc ?? d.materiales?.impermeabilizanteCc;
      const iL = d.impermeabilizanteLitros ?? (iCc !== undefined && iCc !== '' ? (parseFloat(iCc) / 1000).toFixed(2) : '');
      setImpermeabilizanteLitros(String(iL));

      setPlastificanteRealLitros(
        d.plastificanteRealCc !== undefined && d.plastificanteRealCc !== ''
          ? (parseFloat(d.plastificanteRealCc) / 1000).toFixed(2)
          : ''
      );
      setRetardanteRealLitros(
        d.retardanteRealCc !== undefined && d.retardanteRealCc !== ''
          ? (parseFloat(d.retardanteRealCc) / 1000).toFixed(2)
          : ''
      );
      setImpermeabilizanteRealLitros(
        d.impermeabilizanteRealCc !== undefined && d.impermeabilizanteRealCc !== ''
          ? (parseFloat(d.impermeabilizanteRealCc) / 1000).toFixed(2)
          : ''
      );

      const labSaved = (d.laboratorioMateriales || item.resultado?.laboratorioMateriales || {}) as Partial<LaboratorioMaterialesDosif>;
      const absA = d.absorcionArenaPct ?? d.materiales?.absorcionArenaPct ?? labSaved.absorcionArenaPct;
      setAbsorcionArenaPct(absA !== undefined && absA !== '' ? String(absA) : lab.absorcionArenaPct);
      const densA = d.densidadSssArena ?? d.materiales?.densidadSssArena ?? labSaved.densidadSssArena;
      setDensidadSssArena(densA !== undefined && densA !== '' ? String(densA) : lab.densidadSssArena);
      const densSecA = d.materiales?.densidadSecaArena ?? labSaved.densidadSecaArena;
      setDensidadSecaArena(densSecA !== undefined && String(densSecA) !== '' ? String(densSecA) : lab.densidadSecaArena);
      const mfA = d.materiales?.moduloFinuraArena ?? labSaved.moduloFinuraArena;
      setModuloFinuraArena(mfA !== undefined && String(mfA) !== '' ? String(mfA) : lab.moduloFinuraArena);
      const pusA = d.materiales?.pusArena ?? labSaved.pusArena;
      setPusArena(pusA !== undefined && String(pusA) !== '' ? String(pusA) : lab.pusArena);
      const pucA = d.materiales?.pucArena ?? labSaved.pucArena;
      setPucArena(pucA !== undefined && String(pucA) !== '' ? String(pucA) : lab.pucArena);
      const humA = d.humedadArenaPct ?? d.materiales?.humedadArenaPct ?? labSaved.humedadArenaPct;
      setHumedadArenaPct(humA !== undefined && humA !== '' ? String(humA) : '');

      const absG = d.absorcionGravaPct ?? d.materiales?.absorcionGravaPct ?? labSaved.absorcionGravaPct;
      setAbsorcionGravaPct(absG !== undefined && absG !== '' ? String(absG) : lab.absorcionGravaPct);
      const densG = d.densidadSssGrava ?? d.materiales?.densidadSssGrava ?? labSaved.densidadSssGrava;
      setDensidadSssGrava(densG !== undefined && densG !== '' ? String(densG) : lab.densidadSssGrava);
      const densSecG = d.materiales?.densidadSecaGrava ?? labSaved.densidadSecaGrava;
      setDensidadSecaGrava(densSecG !== undefined && String(densSecG) !== '' ? String(densSecG) : lab.densidadSecaGrava);
      const tmnG = d.materiales?.tamanoMaxNominalGrava ?? labSaved.tamanoMaxNominalGrava;
      setTamanoMaxNominalGrava(tmnG ? String(tmnG) : lab.tamanoMaxNominalGrava);
      const pusG = d.materiales?.pusGrava ?? labSaved.pusGrava;
      setPusGrava(pusG !== undefined && String(pusG) !== '' ? String(pusG) : lab.pusGrava);
      const pucG = d.materiales?.pucGrava ?? labSaved.pucGrava;
      setPucGrava(pucG !== undefined && String(pucG) !== '' ? String(pucG) : lab.pucGrava);
      const humG = d.humedadGravaPct ?? d.materiales?.humedadGravaPct ?? labSaved.humedadGravaPct;
      setHumedadGravaPct(humG !== undefined && humG !== '' ? String(humG) : '');

      const peCem = d.materiales?.pesoEspecificoCemento ?? labSaved.pesoEspecificoCemento;
      setPesoEspecificoCemento(peCem !== undefined && String(peCem) !== '' ? String(peCem) : lab.pesoEspecificoCemento);

      const trazH: TrazabilidadHumedadRef | undefined = d.trazabilidadHumedad || item.resultado?.trazabilidadHumedad;
      setHumedadArenaRef(trazH?.arena ?? null);
      setHumedadGravaRef(trazH?.grava ?? null);

      const acM = d.acMaxima ?? d.materiales?.acMaxima;
      if (acM !== undefined && acM !== '') {
        setAcMaximaInput(String(acM));
      } else {
        setAcMaximaInput(AC_MAXIMA_POR_RESISTENCIA[fc] ?? '');
      }
      const agMaqGuardada = d.aguaRealMaquinaL ?? item.resultado?.aguaRealMaquinaL;
      if (agMaqGuardada !== undefined && agMaqGuardada !== '') {
        setAguaRealMaquinaInput(String(agMaqGuardada));
        setAguaMaquinaEditadaManual(true);
      } else {
        setAguaRealMaquinaInput('');
        setAguaMaquinaEditadaManual(false);
      }
      setCamposEditados({
        ...CAMPOS_EDITADOS_VACIO,
        acMaxima: acM !== undefined && acM !== '' && AC_MAXIMA_POR_RESISTENCIA[fc] !== String(acM),
      });

      setObservaciones(d.observaciones ?? '');

      if (d.elaboradoPor) {
        if (d.elaboradoPor === 'Ing. Juan F. Carrera') {
          setElaboradorTipo('Ing. Juan F. Carrera');
        } else {
          setElaboradorTipo('otro');
          setElaboradorPersonalizado(d.elaboradoPor);
        }
      }
    }

    setErrorMsg(null);
    setMensajeEdicion(
      `✏️ Editando dosificación ${item.identificador}. Modifica cualquier campo y presiona Guardar para actualizar.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarDeHistorial = (id: string) => {
    HistoryStorage.eliminarItem('dosificacion', id);
    if (editandoId === id) {
      cancelarEdicion();
    }
    refrescarHistorial();
  };

  const vaciarHistorialModulo = () => {
    HistoryStorage.vaciarHistorial('dosificacion');
    cancelarEdicion();
    refrescarHistorial();
  };

  const renderBadgeCampo = (campo: CampoDisenoKey, mostrarAuto: boolean) => {
    if (camposEditados[campo]) {
      return (
        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
          Editado
        </span>
      );
    }
    if (mostrarAuto) {
      return (
        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-100/80 text-emerald-800 border border-emerald-200">
          Auto • Editable
        </span>
      );
    }
    return null;
  };

  const inputStyleClass = (campo: CampoDisenoKey, mostrarAuto: boolean) => {
    if (camposEditados[campo]) {
      return 'bg-amber-50/70 border-amber-300 text-slate-900 focus:ring-amber-500';
    }
    if (mostrarAuto) {
      return 'bg-emerald-50/60 border-emerald-200 text-slate-900 focus:ring-emerald-500';
    }
    return 'bg-slate-50 border-slate-300 text-slate-900 focus:ring-emerald-500';
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shadow-xs">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Dosificaciones y Diseño de Mezcla de Hormigón
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              CivilLab JF • Cemento HE • Bache Exclusivo 1 m³ • Ing. Juan F. Carrera • Hormiloja
            </p>
          </div>
        </div>

        {/* Generador de código */}
        <div className="flex items-center space-x-2">
          <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 rounded-lg border border-slate-200">
            <span className="text-[11px] text-slate-500 font-medium">Fórmula:</span>
            <span className="text-xs font-bold font-mono text-emerald-900">{codigoMuestra}</span>
            <button
              type="button"
              onClick={nuevoCodigoAleatorio}
              className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-slate-200 rounded transition-colors cursor-pointer"
              title="Generar nuevo código"
            >
              <Dices className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Banner de Edición */}
      {mensajeEdicion && (
        <div className="p-3 bg-amber-50 border-2 border-amber-400 rounded-xl text-amber-950 flex items-center justify-between text-xs font-bold shadow-xs animate-in fade-in">
          <div className="flex items-center space-x-2">
            <Pencil className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{mensajeEdicion}</span>
          </div>
          <button
            type="button"
            onClick={cancelarEdicion}
            className="flex items-center space-x-1 text-amber-800 hover:text-amber-950 font-bold ml-2 px-2 py-1 bg-amber-200/80 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancelar Edición</span>
          </button>
        </div>
      )}

      {/* Responsable de Calidad */}
      <ResponsableEnsayoSelector
        elaboradorTipo={elaboradorTipo}
        setElaboradorTipo={setElaboradorTipo}
        elaboradorPersonalizado={elaboradorPersonalizado}
        setElaboradorPersonalizado={setElaboradorPersonalizado}
        empresa="Hormiloja"
      />

      {/* BLOQUE TRAZABILIDAD EN CASCADA: VINCULAR HUMEDAD VIGENTE DE PLANTA */}
      <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50 via-cyan-50/60 to-slate-50 border-2 border-sky-300 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-sky-700 text-white flex items-center justify-center shadow-xs">
              <Droplets className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-black text-sky-950 uppercase tracking-wider">
                VINCULAR HUMEDAD VIGENTE DE PLANTA
              </h2>
              <p className="text-[11px] text-sky-800 font-medium">
                Mediciones generales de acopios vigentes para todos los despachos del día. Selecciona Arena y Grava por separado:
              </p>
            </div>
          </div>
          {(humedadArenaRef || humedadGravaRef) && (
            <button
              type="button"
              onClick={() => {
                setHumedadArenaRef(null);
                setHumedadGravaRef(null);
                setHumedadArenaPct('');
                setHumedadGravaPct('');
              }}
              className="text-[11px] font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer"
            >
              Desvincular todas
            </button>
          )}
        </div>

        {humedadesPlanta.length > 0 && (
          <GoogleAutocompleteInput
            value={busquedaHumedad}
            onChange={setBusquedaHumedad}
            onSelectSuggestion={(sug) => {
              if (sug.payload?.item && sug.payload?.tipo) {
                seleccionarHumedadPlanta(sug.payload.item, sug.payload.tipo);
                setBusquedaHumedad('');
              } else {
                setBusquedaHumedad(sug.value);
              }
            }}
            onClear={() => setBusquedaHumedad('')}
            suggestions={sugerenciasHumedad}
            placeholder="Buscar humedad por árido (Arena/Grava), acopio, código o fecha..."
            inputClassName="w-full pl-9 pr-9 py-2 text-xs bg-white border-2 border-sky-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-sky-500 font-semibold text-slate-800 shadow-2xs"
            iconClassName="text-sky-700"
            accentHighlightClassName="bg-sky-50 text-sky-950"
            emptyMessage="No hay registros de humedad que coincidan."
          />
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Arena */}
          <div className="bg-white/80 rounded-xl border border-sky-200 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-sky-950">🏖️ ARENA (Árido Fino)</span>
              {humedadArenaRef && (
                <button
                  type="button"
                  onClick={() => {
                    setHumedadArenaRef(null);
                    setHumedadArenaPct('');
                  }}
                  className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Quitar selección
                </button>
              )}
            </div>
            {humedadesArenaFiltradas.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic">
                {busquedaHumedad.trim()
                  ? 'No hay mediciones de humedad de Arena que coincidan.'
                  : 'No hay mediciones de humedad de Arena registradas aún.'}
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {humedadesArenaFiltradas.map((item) => {
                  const isSel = humedadArenaRef?.id === item.id;
                  const pct = item.resultado?.contenidoHumedad;
                  const fechaHoraStr = formatearFechaHoraDMY(item.datosEntrada?.fechaHora || item.fecha);
                  const [fechaMuestra, horaMuestra] = fechaHoraStr.split(' ');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => seleccionarHumedadPlanta(item, 'Arena')}
                      className={`w-full px-3 py-2 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        isSel
                          ? 'bg-sky-700 text-white border-sky-800 shadow-xs ring-2 ring-sky-400'
                          : 'bg-white hover:bg-sky-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isSel && <Check className="w-3.5 h-3.5 shrink-0 text-white" />}
                        <div className="min-w-0">
                          <span className="text-xs font-black uppercase tracking-wide block">
                            Arena
                          </span>
                          <span className={`text-[10.5px] font-mono font-semibold flex items-center gap-1 ${isSel ? 'text-sky-100' : 'text-slate-600'}`}>
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              Hora: {horaMuestra || '--:--'} • {fechaMuestra}
                            </span>
                          </span>
                        </div>
                      </div>
                      <span className={`text-sm font-black font-mono shrink-0 ${isSel ? 'text-white' : 'text-sky-800'}`}>
                        {pct !== undefined ? `${pct.toFixed(2)} %` : '-'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Grava */}
          <div className="bg-white/80 rounded-xl border border-amber-200 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-amber-950">🪨 GRAVA (Árido Grueso)</span>
              {humedadGravaRef && (
                <button
                  type="button"
                  onClick={() => {
                    setHumedadGravaRef(null);
                    setHumedadGravaPct('');
                  }}
                  className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Quitar selección
                </button>
              )}
            </div>
            {humedadesGravaFiltradas.length === 0 ? (
              <p className="text-[11px] text-slate-500 italic">
                {busquedaHumedad.trim()
                  ? 'No hay mediciones de humedad de Grava que coincidan.'
                  : 'No hay mediciones de humedad de Grava registradas aún.'}
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {humedadesGravaFiltradas.map((item) => {
                  const isSel = humedadGravaRef?.id === item.id;
                  const pct = item.resultado?.contenidoHumedad;
                  const fechaHoraStr = formatearFechaHoraDMY(item.datosEntrada?.fechaHora || item.fecha);
                  const [fechaMuestra, horaMuestra] = fechaHoraStr.split(' ');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => seleccionarHumedadPlanta(item, 'Grava')}
                      className={`w-full px-3 py-2 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        isSel
                          ? 'bg-amber-700 text-white border-amber-800 shadow-xs ring-2 ring-amber-400'
                          : 'bg-white hover:bg-amber-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isSel && <Check className="w-3.5 h-3.5 shrink-0 text-white" />}
                        <div className="min-w-0">
                          <span className="text-xs font-black uppercase tracking-wide block">
                            Grava
                          </span>
                          <span className={`text-[10.5px] font-mono font-semibold flex items-center gap-1 ${isSel ? 'text-amber-100' : 'text-slate-600'}`}>
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              Hora: {horaMuestra || '--:--'} • {fechaMuestra}
                            </span>
                          </span>
                        </div>
                      </div>
                      <span className={`text-sm font-black font-mono shrink-0 ${isSel ? 'text-white' : 'text-amber-800'}`}>
                        {pct !== undefined ? `${pct.toFixed(2)} %` : '-'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Formulario Principal de Dosificación */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5">
        <div className="flex justify-end">
          <LimpiarDatosButton
            onClick={() => {
              limpiarFormulario();
              setErrorMsg(null);
              setUltimoGuardado(null);
              setGuardadoExitosoMsg(null);
            }}
          />
        </div>

        {/* Sección 1: Datos de Cliente y Resistencia */}
        <div>
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
            1. Datos del Cliente, Obra y Diseño (Bache Ensayado = 1 m³)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cliente o Constructora <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={cliente}
                onChange={(e) => setCliente(e.target.value)}
                placeholder="ej: Nombre del cliente o constructora"
                className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ubicación de la Obra
              </label>
              <input
                type="text"
                value={ubicacionObra}
                onChange={(e) => setUbicacionObra(e.target.value)}
                placeholder="ej: Av. Orillas del Zamora, Loja"
                className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Elementos a fundir <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={elementosAFundir}
                onChange={(e) => setElementosAFundir(e.target.value)}
                placeholder="ej: Losa, Columnas Eje B"
                className="w-full h-10 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Resistencia f&apos;c <span className="text-rose-500">*</span>
              </label>
              <select
                value={resistenciaDisenoSelect}
                onChange={(e) => {
                  const val = e.target.value;
                  setResistenciaDisenoSelect(val);
                  setCamposEditados(CAMPOS_EDITADOS_VACIO);
                  setAguaRealMaquinaInput('');
                  setAguaMaquinaEditadaManual(false);
                  if (val === 'Personalizado') {
                    setEsResistenciaPersonalizada(true);
                    setCementoKg('');
                    setArenaKg('');
                    setGravaKg('');
                    setAguaLitros('');
                    setPlastificanteLitros('');
                    setRetardanteLitros('');
                    setImpermeabilizanteLitros('');
                    setAcMaximaInput('');
                    ultimoParAgregadosRef.current = { arena: null, grava: null };
                  } else {
                    setEsResistenciaPersonalizada(false);
                    setResistenciaPersonalizada('');
                    const preset = DOSIFICACIONES_PREDEFINIDAS[val];
                    if (preset) {
                      setCementoKg(String(preset.cemento_he));
                      setArenaKg(String(preset.arena));
                      setGravaKg(String(preset.grava));
                      setAguaLitros(String(preset.agua));
                      setPlastificanteLitros(
                        preset.plastificante === 0 ? '0' : preset.plastificante.toFixed(2)
                      );
                      setRetardanteLitros(
                        preset.retardante === 0 ? '0' : preset.retardante.toFixed(2)
                      );
                      setImpermeabilizanteLitros(
                        preset.impermeabilizante === 0 ? '0' : preset.impermeabilizante.toFixed(2)
                      );
                      ultimoParAgregadosRef.current = {
                        arena: preset.arena,
                        grava: preset.grava,
                      };
                    }
                    setAcMaximaInput(AC_MAXIMA_POR_RESISTENCIA[val] ?? '');
                  }
                }}
                className="w-full h-10 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-bold text-slate-800"
              >
                <option value="Personalizado">Personalizado</option>
                {OPCIONES_RESISTENCIA_FC.map((fcOpt) => (
                  <option key={fcOpt} value={fcOpt}>
                    {fcOpt}
                  </option>
                ))}
              </select>

              {resistenciaDisenoSelect === 'Personalizado' && (
                <div className="mt-1.5 animate-in fade-in">
                  <input
                    type="text"
                    value={resistenciaPersonalizada}
                    onChange={(e) => setResistenciaPersonalizada(e.target.value)}
                    placeholder="f'c personalizado (opcional)..."
                    className="w-full px-2 py-1 text-xs bg-emerald-50 border border-emerald-400 rounded-md font-bold text-emerald-950 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Volumen Total de Obra (m³)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={volumenTotalObraM3}
                  onChange={(e) => setVolumenTotalObraM3(e.target.value)}
                  placeholder="ej: 11.0"
                  className="w-full h-10 pl-3 pr-10 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                />
                <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono">m³</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>Camión Mixer / Conductor <span className="text-rose-500">*</span></span>
                {!esMixerPersonalizado && (
                  <span className="text-[10px] font-bold text-emerald-800 truncate max-w-[130px]">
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
                      className={`h-10 px-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        !esMixerPersonalizado && mixerActual === cond.completo
                          ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                          : 'bg-slate-50 hover:bg-emerald-50 text-slate-700 border-slate-300'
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
                    className={`h-10 px-2.5 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      esMixerPersonalizado
                        ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                        : 'bg-slate-50 hover:bg-amber-50 text-slate-700 border-slate-300'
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
                    placeholder="Nombre del conductor o mixer..."
                    className="w-full h-9 px-3 text-xs bg-emerald-50/70 border border-emerald-400 rounded-lg font-semibold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Sección 2: Datos de Laboratorio de los Materiales (Visible y Autorrellenado por defecto) */}
        <div className="pt-3 border-t border-slate-100 space-y-4">
          <div className="p-4 rounded-2xl bg-white border-2 border-slate-300 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                  DATOS DE LABORATORIO DE LOS MATERIALES
                </h3>
                <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                  Ensayos Oficiales Hormiloja • Procedencia: <strong className="text-slate-800">El Plateado - Loja</strong> • Editables con guardado automático
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMostrarDatosLab((prev) => !prev)}
                  className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold rounded-lg cursor-pointer transition-colors"
                >
                  {mostrarDatosLab ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
            </div>

            {mostrarDatosLab && (
              <div className="space-y-4">
                {/* Leyenda clara de distinción de colores */}
                <div className="flex flex-wrap items-center gap-3 text-[11px] bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    <span className="w-3 h-3 rounded bg-slate-200 border border-slate-400 inline-block" />
                    <span>Lab. Externo (Propiedades físicas fijas del agregado)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900">
                    <span className="w-3 h-3 rounded bg-emerald-200 border-2 border-emerald-500 inline-block" />
                    <span>Control Planta (% Absorción / % Humedad aplicados al agua)</span>
                  </span>
                </div>

                {/* ARENA (Código 01FA-HL-2026) */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-900 uppercase tracking-wide">
                      Arena (Árido Fino) • Código 01FA-HL-2026
                    </span>
                    <span className="text-[10px] font-mono font-semibold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                      El Plateado - Loja
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">P.E. SSS</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="0.001"
                        min="0.5"
                        value={densidadSssArena}
                        onChange={(e) => setDensidadSssArena(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">P.E. Seco</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="0.001"
                        min="0.5"
                        value={densidadSecaArena}
                        onChange={(e) => setDensidadSecaArena(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">Mód. Finura</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        value={moduloFinuraArena}
                        onChange={(e) => setModuloFinuraArena(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">PUS (kg/m³)</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={pusArena}
                        onChange={(e) => setPusArena(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">PUC (kg/m³)</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={pucArena}
                        onChange={(e) => setPucArena(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-black text-emerald-900">% Absorción</label>
                        <span className="text-[9px] font-black text-emerald-800 bg-emerald-100 px-1 rounded uppercase">
                          Control Planta
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={absorcionArenaPct}
                        onChange={(e) => setAbsorcionArenaPct(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-emerald-50 border-2 border-emerald-500 rounded-lg font-mono tabular-nums font-black text-emerald-950 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                {/* GRAVA (Código 01CA-HL-2026) */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-900 uppercase tracking-wide">
                      Grava (Árido Grueso) • Código 01CA-HL-2026
                    </span>
                    <span className="text-[10px] font-mono font-semibold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                      El Plateado - Loja
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">P.E. SSS</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="0.001"
                        min="0.5"
                        value={densidadSssGrava}
                        onChange={(e) => setDensidadSssGrava(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">P.E. Seco</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="0.001"
                        min="0.5"
                        value={densidadSecaGrava}
                        onChange={(e) => setDensidadSecaGrava(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">TMN Grava</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="text"
                        value={tamanoMaxNominalGrava}
                        onChange={(e) => setTamanoMaxNominalGrava(e.target.value)}
                        className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">PUS (kg/m³)</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={pusGrava}
                        onChange={(e) => setPusGrava(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700">PUC (kg/m³)</label>
                        <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                      </div>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={pucGrava}
                        onChange={(e) => setPucGrava(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-black text-emerald-900">% Absorción</label>
                        <span className="text-[9px] font-black text-emerald-800 bg-emerald-100 px-1 rounded uppercase">
                          Control Planta
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={absorcionGravaPct}
                        onChange={(e) => setAbsorcionGravaPct(e.target.value)}
                        className="w-full h-9 px-2.5 text-sm bg-emerald-50 border-2 border-emerald-500 rounded-lg font-mono tabular-nums font-black text-emerald-950 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                {/* CEMENTO TIPO HE */}
                <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-black text-slate-900 uppercase tracking-wide block">
                      Cemento Tipo HE
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Peso específico estándar de referencia para diseño por volumen absoluto
                    </span>
                  </div>
                  <div className="w-40">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-slate-700">Peso Específico</label>
                      <span className="text-[9px] font-bold text-slate-500 uppercase">Lab. Externo</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      value={pesoEspecificoCemento}
                      onChange={(e) => setPesoEspecificoCemento(e.target.value)}
                      className="w-full h-9 px-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono tabular-nums font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-slate-400"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              2. Cantidades de Materiales por 1 m³
            </h3>
          </div>

          {/* ZONA SUPERIOR: CANTIDADES DE DISEÑO SECO POR 1 M³ (SOLO INPUTS UNIFORMES h-10) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* Cemento HE */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate">
                  Cemento HE <span className="text-rose-500">*</span>
                </label>
                {renderBadgeCampo('cemento', esPreset)}
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={cementoKg}
                  onChange={(e) => {
                    setCementoKg(e.target.value);
                    if (esPreset) setCamposEditados((prev) => ({ ...prev, cemento: true }));
                  }}
                  placeholder="ej: 280"
                  className={`w-full h-10 pl-3 pr-8 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('cemento', esPreset)}`}
                />
                <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">kg</span>
              </div>
            </div>

            {/* Arena (Fino) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate">
                  Arena (Fino) <span className="text-rose-500">*</span>
                </label>
                {renderBadgeCampo('arena', esPreset)}
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={arenaKg}
                  onChange={(e) => manejarCambioArena(e.target.value)}
                  placeholder="ej: 1165"
                  className={`w-full h-10 pl-3 pr-8 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('arena', esPreset)}`}
                />
                <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">kg</span>
              </div>
            </div>

            {/* Grava (Grueso) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate">
                  Grava (Grueso)
                </label>
                {renderBadgeCampo('grava', esPreset)}
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={gravaKg}
                  onChange={(e) => manejarCambioGrava(e.target.value)}
                  placeholder="ej: 745"
                  className={`w-full h-10 pl-3 pr-8 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('grava', esPreset)}`}
                />
                <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">kg</span>
              </div>
            </div>

            {/* Agua de Mezcla */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate">
                  Agua de Mezcla <span className="text-rose-500">*</span>
                </label>
                {renderBadgeCampo('agua', esPreset)}
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={aguaLitros}
                  onChange={(e) => {
                    setAguaLitros(e.target.value);
                    if (esPreset) setCamposEditados((prev) => ({ ...prev, agua: true }));
                  }}
                  placeholder="ej: 175"
                  className={`w-full h-10 pl-3 pr-7 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('agua', esPreset)}`}
                />
                <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">L</span>
              </div>
            </div>

            {/* Plastificante */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate">
                  Plastificante
                </label>
                {renderBadgeCampo('plastificante', esPreset)}
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={plastificanteLitros}
                  onChange={(e) => {
                    setPlastificanteLitros(e.target.value);
                    if (esPreset) setCamposEditados((prev) => ({ ...prev, plastificante: true }));
                  }}
                  placeholder="ej: 1.25"
                  className={`w-full h-10 pl-3 pr-7 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('plastificante', esPreset)}`}
                />
                <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">L</span>
              </div>
            </div>

            {/* Retardante */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate">
                  Retardante
                </label>
                {renderBadgeCampo('retardante', esPreset)}
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={retardanteLitros}
                  onChange={(e) => {
                    setRetardanteLitros(e.target.value);
                    if (esPreset) setCamposEditados((prev) => ({ ...prev, retardante: true }));
                  }}
                  placeholder="ej: 1.00"
                  className={`w-full h-10 pl-3 pr-7 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('retardante', esPreset)}`}
                />
                <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">L</span>
              </div>
            </div>

            {/* Impermeabilizante (sin marca comercial) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate">
                  Impermeabilizante
                </label>
                {renderBadgeCampo('impermeabilizante', esPreset)}
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={impermeabilizanteLitros}
                  onChange={(e) => {
                    setImpermeabilizanteLitros(e.target.value);
                    if (esPreset) setCamposEditados((prev) => ({ ...prev, impermeabilizante: true }));
                  }}
                  placeholder="ej: 1.40"
                  className={`w-full h-10 pl-3 pr-7 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('impermeabilizante', esPreset)}`}
                />
                <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">L</span>
              </div>
            </div>

            {/* Relación a/c Máxima Permitida */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 min-h-[18px]">
                <label className="text-xs font-bold text-slate-800 truncate" title="Relación a/c Máxima Permitida">
                  Relación a/c Máx.
                </label>
                {renderBadgeCampo('acMaxima', esPreset || relacionAcMaxima !== null)}
              </div>
              <input
                type="number"
                step="0.01"
                min="0.10"
                max="1.50"
                value={acMaximaInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setAcMaximaInput(val);
                  setCamposEditados((prev) => ({ ...prev, acMaxima: val.trim() !== '' }));
                }}
                placeholder="ej: 0.69"
                className={`w-full h-10 px-3 text-sm border rounded-lg font-mono font-bold focus:outline-hidden focus:ring-2 ${inputStyleClass('acMaxima', esPreset || relacionAcMaxima !== null)}`}
              />
            </div>
          </div>

          {/* ZONA MEDIA: CONTROL DIARIO DE HUMEDAD (CONTROL PLANTA) */}
          <div className="p-4 rounded-xl bg-sky-50/50 border-2 border-sky-300 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-black text-sky-950 uppercase tracking-wider">
                💧 HUMEDAD DIARIA DE AGREGADOS
              </h4>
              <span className="text-[10px] font-black text-sky-900 bg-sky-100 border border-sky-300 px-2 py-0.5 rounded uppercase">
                Control Planta
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-sky-950">
                    Humedad Arena (%)
                  </label>
                  <span className="text-[9.5px] font-black text-sky-800 bg-sky-100 px-1.5 py-0.5 rounded uppercase">
                    Control Planta
                  </span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={humedadArenaPct}
                  onChange={(e) => setHumedadArenaPct(e.target.value)}
                  placeholder="0.00"
                  className="w-full h-10 px-3 text-sm bg-sky-50 border-2 border-sky-500 rounded-lg font-mono tabular-nums font-bold text-sky-950 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-sky-950">
                    Humedad Grava (%)
                  </label>
                  <span className="text-[9.5px] font-black text-sky-800 bg-sky-100 px-1.5 py-0.5 rounded uppercase">
                    Control Planta
                  </span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={humedadGravaPct}
                  onChange={(e) => setHumedadGravaPct(e.target.value)}
                  placeholder="0.00"
                  className="w-full h-10 px-3 text-sm bg-sky-50 border-2 border-sky-500 rounded-lg font-mono tabular-nums font-bold text-sky-950 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
          </div>

          {/* ZONA INFERIOR: RESULTADOS FINALES PARA EL OPERADOR DE PLANTA (POR BACHE DE 1 M³) */}
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Tarjeta principal */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-700 to-teal-800 text-white shadow-md space-y-1.5">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-100 block">
                  💧 AGUA REAL A COLOCAR EN PLANTA
                </span>
                <div className="text-3xl font-black font-mono tracking-tight">
                  {aguaDiseno > 0 ? `${aguaRealPlanta.toFixed(1)} L/m³` : '-- L/m³'}
                </div>
                {aguaDiseno > 0 && (
                  <p className="text-[11px] font-mono text-emerald-100/95">
                    Diseño: {aguaDiseno.toFixed(1)} L
                    {tieneHumArena ? ` | Arena: ${aguaAportadaArena >= 0 ? '-' : '+'}${Math.abs(aguaAportadaArena).toFixed(1)} L` : ''}
                    {tieneHumGrava ? ` | Grava: ${aguaAportadaGrava >= 0 ? '-' : '+'}${Math.abs(aguaAportadaGrava).toFixed(1)} L` : ''}
                    {!tieneHumArena && !tieneHumGrava ? ' (Sin humedad ingresada)' : ''}
                  </p>
                )}
                <p className="text-xs font-semibold text-emerald-50 pt-1 border-t border-white/20">
                  Relación a/c resultante (con agregados húmedos):{' '}
                  <strong className="font-mono text-sm">
                    {cementoSeco > 0 && aguaDiseno > 0 ? acReal.toFixed(2) : '--'}
                  </strong>
                </p>
              </div>

              {/* Tarjeta secundaria */}
              <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-400 text-amber-950 shadow-xs space-y-1.5">
                <span className="text-xs font-black uppercase tracking-wider text-amber-900 block">
                  🛑 AGUA MÁXIMA PERMITIDA EN PLANTA
                </span>
                <div className="text-3xl font-black font-mono tracking-tight text-amber-950">
                  {aguaMaximaPlanta !== null && cementoSeco > 0
                    ? `${aguaMaximaPlanta.toFixed(1)} L/m³`
                    : '-- L/m³'}
                </div>
                <p className="text-xs font-semibold text-amber-900 pt-1 border-t border-amber-300/80">
                  Relación a/c máxima permitida:{' '}
                  <strong className="font-mono text-sm">
                    {relacionAcMaxima !== null ? relacionAcMaxima.toFixed(2) : '--'}
                  </strong>
                </p>
              </div>
            </div>

            {/* Tarjetas de balanza en 2 columnas iguales (50% / 50%) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-white border-2 border-slate-300 shadow-2xs">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  ⚖️ ARENA EN BALANZA
                </span>
                <span className="text-xl sm:text-2xl font-black font-mono text-slate-900">
                  {arenaKg.trim() !== '' && !isNaN(parseFloat(arenaKg))
                    ? `${arenaEnBalanza.toFixed(1)} kg/m³`
                    : '-- kg/m³'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white border-2 border-slate-300 shadow-2xs">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 block mb-1">
                  ⚖️ GRAVA EN BALANZA
                </span>
                <span className="text-xl sm:text-2xl font-black font-mono text-slate-900">
                  {gravaKg.trim() !== '' && !isNaN(parseFloat(gravaKg))
                    ? `${gravaEnBalanza.toFixed(1)} kg/m³`
                    : '-- kg/m³'}
                </span>
              </div>
            </div>

            {/* Alerta roja */}
            {excedeAcMaxima && aguaMaximaPlanta !== null && relacionAcMaxima !== null && (
              <div className="p-3.5 rounded-xl bg-rose-600 text-white text-xs flex items-center space-x-2.5 shadow-md">
                <AlertTriangle className="w-5 h-5 shrink-0 text-amber-200" />
                <p className="font-bold">
                  ⚠️ ADVERTENCIA: La relación a/c resultante ({acReal.toFixed(2)}) excede la máxima permitida ({relacionAcMaxima.toFixed(2)}). Máximo permitido en planta: {aguaMaximaPlanta.toFixed(1)} L/m³.
                </p>
              </div>
            )}

            {/* BLOQUE FINAL: REGISTRO DE AGUA REAL EN MÁQUINA (1 M³) */}
            <div className="p-4 rounded-2xl bg-sky-50/80 border-2 border-sky-300 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black text-sky-950 uppercase tracking-wider">
                  💧 REGISTRO DE AGUA REAL EN MÁQUINA
                </h4>
                {aguaMaquinaEditadaManual && aguaDiseno > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAguaMaquinaEditadaManual(false);
                      setAguaRealMaquinaInput('');
                    }}
                    className="text-[11px] font-bold text-sky-800 hover:text-sky-950 underline cursor-pointer"
                  >
                    Restablecer a Agua en Planta ({aguaRealPlanta.toFixed(1)} L/m³)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-slate-800 mb-1">
                    Agua Real Ingresada a la Máquina (L/m³)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={aguaMaquinaInputMostrar}
                      onChange={(e) => {
                        setAguaMaquinaEditadaManual(true);
                        setAguaRealMaquinaInput(e.target.value);
                      }}
                      placeholder="0.0"
                      className="w-full h-10 pl-3 pr-12 text-sm bg-white border-2 border-sky-400 rounded-lg font-mono font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                    />
                    <span className="absolute right-2.5 top-2.5 text-xs text-slate-400 font-mono">
                      L/m³
                    </span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-sky-200">
                  <span className="text-[11px] font-semibold text-slate-500 block">
                    Variación de Agua (L/m³)
                  </span>
                  <span
                    className={`text-base font-black font-mono ${
                      variacionAguaMaquina > 0.05
                        ? 'text-amber-700'
                        : variacionAguaMaquina < -0.05
                          ? 'text-sky-800'
                          : 'text-slate-900'
                    }`}
                  >
                    {aguaDiseno > 0 ? variacionAguaMaquinaFormatted : '-- L/m³'}
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-white border border-sky-200">
                  <span className="text-[11px] font-semibold text-slate-500 block">
                    Agua Total Efectiva en Mezcla (L/m³)
                  </span>
                  <span className="text-base font-black font-mono text-slate-900">
                    {aguaDiseno > 0 ? `${aguaTotalEfectivaMaquina.toFixed(1)} L/m³` : '-- L/m³'}
                  </span>
                </div>

                <div
                  className={`p-2.5 rounded-xl border ${
                    excedeAcMaximaMaquina
                      ? 'bg-rose-50 border-rose-400'
                      : 'bg-white border-sky-200'
                  }`}
                >
                  <span className="text-[11px] font-semibold text-slate-500 block">
                    Relación a/c Efectiva Real
                  </span>
                  <span
                    className={`text-base font-black font-mono ${
                      excedeAcMaximaMaquina ? 'text-rose-700' : 'text-emerald-900'
                    }`}
                  >
                    {cementoSeco > 0 && aguaDiseno > 0
                      ? acEfectivaRealMaquina.toFixed(2)
                      : '--'}
                  </span>
                </div>
              </div>

              {excedeAcMaximaMaquina && relacionAcMaxima !== null && (
                <div className="p-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-200" />
                  <span>
                    ⚠️ Excede relación a/c máxima ({acEfectivaRealMaquina.toFixed(2)} &gt; {relacionAcMaxima.toFixed(2)})
                  </span>
                </div>
              )}

              {/* Dosis reales opcionales de aditivos en máquina */}
              <div className="pt-2 border-t border-sky-200/80 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-sky-900 mb-0.5">
                    Plastificante Real (L/m³) <span className="font-normal text-slate-500">(Opcional)</span>
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={plastificanteRealLitros}
                    onChange={(e) => setPlastificanteRealLitros(e.target.value)}
                    placeholder={plastificanteLitros || 'Igual al diseño'}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-sky-300 rounded-lg font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-sky-900 mb-0.5">
                    Retardante Real (L/m³) <span className="font-normal text-slate-500">(Opcional)</span>
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    value={retardanteRealLitros}
                    onChange={(e) => setRetardanteRealLitros(e.target.value)}
                    placeholder={retardanteLitros || 'Igual al diseño'}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-sky-300 rounded-lg font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-sky-900 mb-0.5">
                    Impermeabilizante Real (L/m³) <span className="font-normal text-slate-500">(Opcional)</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={impermeabilizanteRealLitros}
                    onChange={(e) => setImpermeabilizanteRealLitros(e.target.value)}
                    placeholder={impermeabilizanteLitros || 'Igual al diseño'}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-sky-300 rounded-lg font-mono font-bold text-slate-900"
                  />
                </div>
              </div>
            </div>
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
          onClick={() => calcular(true)}
          className="w-full py-4 px-6 bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-sm uppercase tracking-wider rounded-xl shadow-xl hover:shadow-2xl hover:scale-[1.005] active:scale-[0.995] transition-all flex items-center justify-center space-x-3 border-2 border-emerald-400 ring-4 ring-emerald-500/20 cursor-pointer"
        >
          <Save className="w-5 h-5 text-emerald-200" />
          <span>
            {editandoId
              ? 'ACTUALIZAR DOSIFICACIÓN EN HISTORIAL Y GENERAR PDF'
              : 'GUARDAR DOSIFICACIÓN Y GENERAR REPORTE OFICIAL PDF'}
          </span>
        </button>

        {guardadoExitosoMsg && (
          <div className="p-3 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
            <span>{guardadoExitosoMsg}</span>
          </div>
        )}

        {ultimoGuardado && (
          <div className="pt-1 flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() =>
                CivilLabExporter.exportarDosificacionPdf(
                  ultimoGuardado.input,
                  ultimoGuardado.result,
                  ultimoGuardado.fechaHora,
                  ultimoGuardado.modificaciones
                )
              }
              className="px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-800 border-2 border-slate-300 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center space-x-2 cursor-pointer"
            >
              <FileDown className="w-4 h-4 text-emerald-700" />
              <span>Descargar Informe PDF ({ultimoGuardado.codigo})</span>
            </button>

            {onIrAProbetas && (
              <button
                type="button"
                onClick={() =>
                  onIrAProbetas(
                    ultimoGuardado.codigo,
                    ultimoGuardado.cliente,
                    ultimoGuardado.resistencia,
                    ultimoGuardado.elementos,
                    ultimoGuardado.volumenObra,
                    ultimoGuardado.input.tipoGrava || TIPO_GRAVA_DEFAULT,
                    ultimoGuardado.ubicacion,
                    ultimoGuardado.input.mixer || CONDUCTOR_DEFECTO
                  )
                }
                className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black transition-all shadow-md flex items-center space-x-2 cursor-pointer"
              >
                <span>Elaborar Probetas con esta Dosificación</span>
                <ArrowRight className="w-4 h-4 text-emerald-400" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Historial de Dosificaciones Guardadas */}
      <HistorialCalculosCard<DosificacionResult>
        moduloNombre="Dosificación de Hormigón"
        items={historial}
        onCargar={cargarDesdeHistorial}
        onEliminar={eliminarDeHistorial}
        onVaciar={vaciarHistorialModulo}
        onExportarPdf={(item) => {
          const d = item.datosEntrada || {};
          const tG =
            d.tipoGrava ||
            d.materiales?.tipoGrava ||
            item.resultado?.tipoGrava ||
            TIPO_GRAVA_DEFAULT;
          const volObraParsed = parseFloat(d.volumenTotalObraM3);
          const input: DosificacionInput = {
            codigoMuestra: d.codigoMuestra || item.identificador.split('•')[0].trim(),
            cliente: d.cliente || '',
            ubicacionObra: d.ubicacionObra || undefined,
            obra: d.obra || '',
            elementosAFundir: d.elementosAFundir || '',
            resistenciaDiseno: d.resistenciaDiseno || '210 kg/cm²',
            volumenMezclaM3: 1,
            volumenTotalObraM3: !isNaN(volObraParsed) && volObraParsed > 0 ? volObraParsed : item.resultado?.volumenTotalObraM3,
            tipoGrava: tG,
            mixer: traducirConductorSiLegacy(d.mixer || item.resultado?.mixer),
            materiales: {
              cementoKg: parseFloat(d.cementoKg) || d.materiales?.cementoKg || 0,
              arenaKg: parseFloat(d.arenaKg) || d.materiales?.arenaKg || 0,
              gravaKg: parseFloat(d.gravaKg) || d.materiales?.gravaKg || 0,
              tipoGrava: tG,
              aguaLitros: parseFloat(d.aguaLitros) || d.materiales?.aguaLitros || 0,
              plastificanteCc: parseFloat(d.plastificanteCc) || d.materiales?.plastificanteCc || 0,
              retardanteCc: parseFloat(d.retardanteCc) || d.materiales?.retardanteCc || 0,
              impermeabilizanteCc: parseFloat(d.impermeabilizanteCc ?? d.materiales?.impermeabilizanteCc) || 0,
              plastificanteRealCc: d.plastificanteRealCc !== undefined ? parseFloat(d.plastificanteRealCc) : d.materiales?.plastificanteRealCc,
              retardanteRealCc: d.retardanteRealCc !== undefined ? parseFloat(d.retardanteRealCc) : d.materiales?.retardanteRealCc,
              impermeabilizanteRealCc: d.impermeabilizanteRealCc !== undefined ? parseFloat(d.impermeabilizanteRealCc) : d.materiales?.impermeabilizanteRealCc,
              absorcionArenaPct: d.absorcionArenaPct !== undefined ? parseFloat(d.absorcionArenaPct) : d.materiales?.absorcionArenaPct,
              densidadSssArena: d.densidadSssArena !== undefined ? parseFloat(d.densidadSssArena) : d.materiales?.densidadSssArena,
              densidadSecaArena: d.materiales?.densidadSecaArena ?? d.laboratorioMateriales?.densidadSecaArena,
              moduloFinuraArena: d.materiales?.moduloFinuraArena ?? d.laboratorioMateriales?.moduloFinuraArena,
              pusArena: d.materiales?.pusArena ?? d.laboratorioMateriales?.pusArena,
              pucArena: d.materiales?.pucArena ?? d.laboratorioMateriales?.pucArena,
              humedadArenaPct: d.humedadArenaPct !== undefined && d.humedadArenaPct !== '' ? parseFloat(d.humedadArenaPct) : d.materiales?.humedadArenaPct,
              absorcionGravaPct: d.absorcionGravaPct !== undefined ? parseFloat(d.absorcionGravaPct) : d.materiales?.absorcionGravaPct,
              densidadSssGrava: d.densidadSssGrava !== undefined ? parseFloat(d.densidadSssGrava) : d.materiales?.densidadSssGrava,
              densidadSecaGrava: d.materiales?.densidadSecaGrava ?? d.laboratorioMateriales?.densidadSecaGrava,
              tamanoMaxNominalGrava: d.materiales?.tamanoMaxNominalGrava ?? d.laboratorioMateriales?.tamanoMaxNominalGrava,
              pusGrava: d.materiales?.pusGrava ?? d.laboratorioMateriales?.pusGrava,
              pucGrava: d.materiales?.pucGrava ?? d.laboratorioMateriales?.pucGrava,
              humedadGravaPct: d.humedadGravaPct !== undefined && d.humedadGravaPct !== '' ? parseFloat(d.humedadGravaPct) : d.materiales?.humedadGravaPct,
              pesoEspecificoCemento: d.materiales?.pesoEspecificoCemento ?? d.laboratorioMateriales?.pesoEspecificoCemento,
              acMaxima: d.acMaxima ? parseFloat(d.acMaxima) : d.materiales?.acMaxima,
            },
            elaboradoPor: d.elaboradoPor || 'Ing. Juan F. Carrera',
            empresa: 'Hormiloja',
            aguaRealMaquinaL:
              d.aguaRealMaquinaL !== undefined
                ? parseFloat(d.aguaRealMaquinaL)
                : item.resultado?.aguaRealMaquinaL,
            trazabilidadHumedad: d.trazabilidadHumedad || item.resultado?.trazabilidadHumedad,
            laboratorioMateriales: d.laboratorioMateriales || item.resultado?.laboratorioMateriales,
          };
          CivilLabExporter.exportarDosificacionPdf(
            input,
            item.resultado,
            item.createdAt || item.fecha,
            item.modificaciones
          );
        }}
        onExportarCsv={(item) => {
          const d = item.datosEntrada || {};
          const tG =
            d.tipoGrava ||
            d.materiales?.tipoGrava ||
            item.resultado?.tipoGrava ||
            TIPO_GRAVA_DEFAULT;
          const volObraParsed = parseFloat(d.volumenTotalObraM3);
          const input: DosificacionInput = {
            codigoMuestra: d.codigoMuestra || item.identificador.split('•')[0].trim(),
            cliente: d.cliente || '',
            ubicacionObra: d.ubicacionObra || undefined,
            obra: d.obra || '',
            elementosAFundir: d.elementosAFundir || '',
            resistenciaDiseno: d.resistenciaDiseno || '210 kg/cm²',
            volumenMezclaM3: 1,
            volumenTotalObraM3: !isNaN(volObraParsed) && volObraParsed > 0 ? volObraParsed : item.resultado?.volumenTotalObraM3,
            tipoGrava: tG,
            mixer: traducirConductorSiLegacy(d.mixer || item.resultado?.mixer),
            materiales: {
              cementoKg: parseFloat(d.cementoKg) || d.materiales?.cementoKg || 0,
              arenaKg: parseFloat(d.arenaKg) || d.materiales?.arenaKg || 0,
              gravaKg: parseFloat(d.gravaKg) || d.materiales?.gravaKg || 0,
              tipoGrava: tG,
              aguaLitros: parseFloat(d.aguaLitros) || d.materiales?.aguaLitros || 0,
              plastificanteCc: parseFloat(d.plastificanteCc) || d.materiales?.plastificanteCc || 0,
              retardanteCc: parseFloat(d.retardanteCc) || d.materiales?.retardanteCc || 0,
              impermeabilizanteCc: parseFloat(d.impermeabilizanteCc ?? d.materiales?.impermeabilizanteCc) || 0,
              absorcionArenaPct: d.absorcionArenaPct !== undefined ? parseFloat(d.absorcionArenaPct) : undefined,
              densidadSssArena: d.densidadSssArena !== undefined ? parseFloat(d.densidadSssArena) : undefined,
              humedadArenaPct: d.humedadArenaPct !== undefined && d.humedadArenaPct !== '' ? parseFloat(d.humedadArenaPct) : d.materiales?.humedadArenaPct,
              absorcionGravaPct: d.absorcionGravaPct !== undefined ? parseFloat(d.absorcionGravaPct) : undefined,
              densidadSssGrava: d.densidadSssGrava !== undefined ? parseFloat(d.densidadSssGrava) : undefined,
              humedadGravaPct: d.humedadGravaPct !== undefined && d.humedadGravaPct !== '' ? parseFloat(d.humedadGravaPct) : d.materiales?.humedadGravaPct,
              acMaxima: d.acMaxima ? parseFloat(d.acMaxima) : undefined,
            },
            elaboradoPor: d.elaboradoPor || 'Ing. Juan F. Carrera',
            empresa: 'Hormiloja',
            aguaRealMaquinaL:
              d.aguaRealMaquinaL !== undefined
                ? parseFloat(d.aguaRealMaquinaL)
                : item.resultado?.aguaRealMaquinaL,
            trazabilidadHumedad: d.trazabilidadHumedad || item.resultado?.trazabilidadHumedad,
            laboratorioMateriales: d.laboratorioMateriales || item.resultado?.laboratorioMateriales,
          };
          CivilLabExporter.exportarDosificacionCsv(
            input,
            item.resultado,
            item.createdAt || item.fecha,
            item.modificaciones
          );
        }}
      />
    </div>
  );
};
