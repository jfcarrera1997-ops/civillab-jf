import React, { useState, useEffect, useMemo } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import { useAutoDateRefresh } from '../hooks/useAutoDateRefresh';
import { HistoryStorage, HistoryItem, FotoRegistro } from '../../core/storage/HistoryStorage';
import { RoturasStorage } from '../../core/storage/RoturasStorage';
import { MoldeoProbetasData, CivilLabExporter, RoturasEnsayoData, ProbetaRoturaResultado, normalizarTipoCilindro } from '../../core/export/CivilLabExporter';
import { DosificacionResult } from '../../core/math/DosificacionEngine';
import { AbramsResult } from '../../core/math/ConoAbramsEngine';
import { generarCodigoMuestra, limpiarBorradoresModulo } from '../../core/utils/codeGenerator';
import { formatearFechaDMY, formatearFechaHoraDMY } from '../../core/utils/dateFormatter';
import {
  construirDosifSnapshot,
  buscarDosificacionSnapshotPorCodigo,
  resolverAbramsSeguroParaEnsayo,
} from '../../core/utils/traceabilityHelpers';
import { normalizarNombreConductor } from '../../core/utils/conductoresMixer';
import { HistorialCalculosCard } from '../components/HistorialCalculosCard';
import { FotoCapturaCard } from '../components/FotoCapturaCard';
import { ResponsableEnsayoSelector } from '../components/ResponsableEnsayoSelector';
import { LimpiarDatosButton } from '../components/LimpiarDatosButton';
import {
  GoogleAutocompleteInput,
  AutocompleteSuggestion,
  coincideTextoBusqueda,
  normalizarTextoBusqueda,
} from '../components/GoogleAutocompleteInput';
import {
  Flame,
  Search,
  CheckCircle2,
  AlertCircle,
  Save,
  Dices,
  Pencil,
  FlaskConical,
  FileDown,
  X,
  Award,
  Droplets,
} from 'lucide-react';

interface EstadoProbetaInput {
  probetaId: string;
  edadDias: string;
  fechaRotura: string;
  cargaKn?: string;
  resistenciaKgCm2: string;
  tipoFalla: string;
  observaciones: string;
  ensayada?: boolean;
}

export const RoturasScreen: React.FC = () => {
  // Código aleatorio automático para el ensayo de roturas
  const [codigoEnsayo, setCodigoEnsayo] = useDraftState<string>('roturas:codigoEnsayo', () => generarCodigoMuestra('ROT'));

  // Búsqueda de cliente
  const [busquedaCliente, setBusquedaCliente] = useDraftState<string>('roturas:busquedaCliente', '');

  // Probetas disponibles cargadas desde el módulo "compresion"
  const [muestrasProbetas, setMuestrasProbetas] = useState<HistoryItem<MoldeoProbetasData>[]>([]);
  const [muestraSeleccionadaId, setMuestraSeleccionadaId] = useDraftState<string | null>('roturas:muestraSeleccionadaId', null);
  const [muestraSeleccionada, setMuestraSeleccionada] = useState<HistoryItem<MoldeoProbetasData> | null>(null);

  // Estados de entrada para cada cilindro de la muestra seleccionada
  const [probetasInputs, setProbetasInputs] = useDraftState<Record<string, EstadoProbetaInput>>('roturas:probetasInputs', {});

  // Fotos del ensayo de rotura (prensa hidráulica, probeta fallada, lectura de manómetro/display)
  const [fotos, setFotos] = useDraftState<FotoRegistro[]>('roturas:fotos', []);

  // Responsable y Empresa
  const [elaboradorTipo, setElaboradorTipo] = useDraftState<'Ing. Juan F. Carrera' | 'otro'>('roturas:elaboradorTipo', 'Ing. Juan F. Carrera');
  const [elaboradorPersonalizado, setElaboradorPersonalizado] = useDraftState<string>('roturas:elaboradorPersonalizado', '');
  const [observacionesGenerales, setObservacionesGenerales] = useDraftState<string>('roturas:observacionesGenerales', '');

  // Notificaciones y estado de guardado
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardadoExitosoMsg, setGuardadoExitosoMsg] = useState<string | null>(null);
  const [mensajeEdicion, setMensajeEdicion] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useDraftState<string | null>('roturas:editandoId', null);

  // Historial de ensayos de roturas guardados
  const [historialRoturas, setHistorialRoturas] = useState<HistoryItem<RoturasEnsayoData>[]>([]);
  const [ultimoResultadoGuardado, setUltimoResultadoGuardado] = useState<RoturasEnsayoData | null>(null);

  const elaboradoPor =
    elaboradorTipo === 'otro'
      ? (elaboradorPersonalizado.trim() || 'Ing. Juan F. Carrera')
      : 'Ing. Juan F. Carrera';

  // Cargar datos al montar
  const refrescarDatos = () => {
    const probetas = HistoryStorage.obtenerHistorial<MoldeoProbetasData>('compresion');
    setMuestrasProbetas(probetas);
    const roturas = HistoryStorage.obtenerHistorial<RoturasEnsayoData>('roturas');
    setHistorialRoturas(roturas);
  };

  useEffect(() => {
    refrescarDatos();

    const handleActualizacion = () => {
      refrescarDatos();
    };

    window.addEventListener('civillab_history_updated', handleActualizacion);
    window.addEventListener('storage', handleActualizacion);

    return () => {
      window.removeEventListener('civillab_history_updated', handleActualizacion);
      window.removeEventListener('storage', handleActualizacion);
    };
  }, []);

  // Clientes únicos extraídos de las muestras de probetas
  const clientesDisponibles = useMemo(() => {
    const setCli = new Set<string>();
    muestrasProbetas.forEach((m) => {
      const cli = m.datosEntrada?.cliente || m.resultado?.cliente;
      if (cli && typeof cli === 'string' && cli.trim()) {
        setCli.add(cli.trim());
      }
    });
    return Array.from(setCli);
  }, [muestrasProbetas]);

  // Muestras filtradas por búsqueda de cliente, obra o código (insensible a mayúsculas, tildes y puntos)
  const muestrasFiltradas = useMemo(() => {
    if (!busquedaCliente.trim()) {
      return muestrasProbetas;
    }
    return muestrasProbetas.filter((m) => {
      const cli = m.datosEntrada?.cliente || m.resultado?.cliente || '';
      const obra = m.datosEntrada?.elementosAFundir || m.datosEntrada?.obra || '';
      const cod = m.datosEntrada?.codigoMuestra || m.identificador || '';
      const dosifCod = m.datosEntrada?.codigoDosificacion || '';
      return coincideTextoBusqueda(`${cli} ${obra} ${cod} ${dosifCod}`, busquedaCliente);
    });
  }, [muestrasProbetas, busquedaCliente]);

  const sugerenciasMuestras = useMemo<AutocompleteSuggestion[]>(() => {
    const clientesMap = new Map<string, { label: string; count: number }>();
    const obrasMap = new Map<string, { label: string; count: number }>();
    const codSugs: AutocompleteSuggestion[] = [];

    muestrasProbetas.forEach((m) => {
      const d = m.datosEntrada || m.resultado || {};
      const cli = (d.cliente || '').trim();
      const obra = (d.elementosAFundir || d.obra || '').trim();
      const cod = (d.codigoMuestra || m.identificador.split('•')[0] || '').trim();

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
          id: `r_cod_${m.id}`,
          value: cod,
          label: cod,
          tipo: 'Código',
          secondaryText: cli || obra,
          payload: m,
        });
      }
    });

    const cliSugs: AutocompleteSuggestion[] = Array.from(clientesMap.entries())
      .map(([k, v]) => ({
        id: `r_cli_${k}`,
        value: v.label,
        label: v.label,
        tipo: 'Cliente',
        count: v.count,
        countSuffix: v.count === 1 ? 'lote' : 'lotes',
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    const obraSugs: AutocompleteSuggestion[] = Array.from(obrasMap.entries())
      .map(([k, v]) => ({
        id: `r_obra_${k}`,
        value: v.label,
        label: v.label,
        tipo: 'Obra',
        count: v.count,
        countSuffix: v.count === 1 ? 'lote' : 'lotes',
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    return [...cliSugs, ...obraSugs, ...codSugs];
  }, [muestrasProbetas]);

  // Restaurar muestra seleccionada y sus inputs si existe en el borrador
  useEffect(() => {
    if (muestraSeleccionadaId && !muestraSeleccionada && muestrasProbetas.length > 0) {
      const encontrada = muestrasProbetas.find((m) => m.id === muestraSeleccionadaId);
      if (encontrada) {
        setMuestraSeleccionada(encontrada);
        if (Object.keys(probetasInputs).length === 0) {
          const datos = encontrada.datosEntrada || encontrada.resultado || {};
          const cant = Number(datos.cantidadProbetas) || 2;
          const codMuestra = datos.codigoMuestra || encontrada.identificador.split('•')[0].trim();
          const hoyStr = new Date().toISOString().split('T')[0];
          const inicialInputs: Record<string, EstadoProbetaInput> = {};
          for (let i = 0; i < cant; i++) {
            const letra = String.fromCharCode(65 + (i % 26));
            const pId = `${codMuestra}-${letra}`;
            inicialInputs[pId] = {
              probetaId: pId,
              edadDias: cant >= 2 && i === 0 ? '7' : cant >= 3 && i === 1 ? '14' : '28',
              fechaRotura: hoyStr,
              cargaKn: '',
              resistenciaKgCm2: '',
              tipoFalla: 'Tipo 1 (Cono)',
              observaciones: '',
              ensayada: RoturasStorage.estaProbetaRoturada(pId),
            };
          }
          setProbetasInputs(inicialInputs);
        }
      }
    }
  }, [muestraSeleccionadaId, muestraSeleccionada, muestrasProbetas]);

  // Manejar selección de muestra de probetas
  const seleccionarMuestra = (item: HistoryItem<MoldeoProbetasData>) => {
    setMuestraSeleccionada(item);
    setMuestraSeleccionadaId(item.id);
    setErrorMsg(null);
    setEditandoId(null);
    setMensajeEdicion(null);

    const datos = item.datosEntrada || item.resultado || {};
    const cant = Number(datos.cantidadProbetas) || 2;
    const codMuestra = datos.codigoMuestra || item.identificador.split('•')[0].trim();
    const hoyStr = new Date().toISOString().split('T')[0];

    // Intentar calcular edad según fecha de moldeo
    let edadSugerida = 28;
    if (datos.fechaHora) {
      const m = datos.fechaHora.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
      if (m) {
        let anio = parseInt(m[3], 10);
        if (anio < 100) anio += 2000;
        const fechaM = new Date(anio, parseInt(m[2], 10) - 1, parseInt(m[1], 10));
        const diff = Math.floor((new Date().getTime() - fechaM.getTime()) / (1000 * 60 * 60 * 24));
        if (diff >= 0) edadSugerida = diff;
      }
    }

    const inicialInputs: Record<string, EstadoProbetaInput> = {};
    for (let i = 0; i < cant; i++) {
      const letra = String.fromCharCode(65 + (i % 26));
      const pId = `${codMuestra}-${letra}`;
      // Si la muestra tiene 3 probetas, edades comunes: 7d, 14d, 28d
      let edadP = edadSugerida;
      if (cant >= 2 && i === 0 && edadSugerida > 7) edadP = 7;
      if (cant >= 3 && i === 1 && edadSugerida > 14) edadP = 14;
      if (i === cant - 1 && edadSugerida >= 28) edadP = 28;

      inicialInputs[pId] = {
        probetaId: pId,
        edadDias: String(edadP || 28),
        fechaRotura: hoyStr,
        cargaKn: '',
        resistenciaKgCm2: '',
        tipoFalla: 'Tipo 1 (Cono)',
        observaciones: '',
        ensayada: RoturasStorage.estaProbetaRoturada(pId),
      };
    }
    setProbetasInputs(inicialInputs);
  };

  // Parsear número de resistencia de diseño en kg/cm²
  const obtenerFcDisenoNum = (fcTexto: string | undefined): number => {
    if (!fcTexto) return 210;
    const m = fcTexto.match(/(\d+)/);
    return m ? parseFloat(m[1]) : 210;
  };

  // Marcar / desmarcar probeta como ensayada sincronizando inmediatamente con Tiempo
  const toggleProbetaEnsayada = (pId: string) => {
    const actualVal = Boolean(probetasInputs[pId]?.ensayada);
    const nextVal = !actualVal;
    RoturasStorage.setProbetaRoturada(pId, nextVal);
    setProbetasInputs((prev) => {
      const actual = prev[pId];
      if (!actual) return prev;
      return {
        ...prev,
        [pId]: {
          ...actual,
          ensayada: nextVal,
        },
      };
    });
  };

  // Actualizar campos de cada probeta (sincronización bidireccional Carga kN <-> f'c kg/cm²)
  const actualizarInputProbeta = (
    pId: string,
    campo: keyof EstadoProbetaInput,
    valor: string
  ) => {
    const areaCm2 = normalizarTipoCilindro(
      muestraSeleccionada?.datosEntrada?.tipoCilindro || muestraSeleccionada?.resultado?.tipoCilindro
    ).areaCm2;

    setProbetasInputs((prev) => {
      const actual = prev[pId] || {
        probetaId: pId,
        edadDias: '28',
        fechaRotura: new Date().toISOString().split('T')[0],
        cargaKn: '',
        resistenciaKgCm2: '',
        tipoFalla: 'Tipo 1 (Cono)',
        observaciones: '',
        ensayada: RoturasStorage.estaProbetaRoturada(pId),
      };

      const nuevo: EstadoProbetaInput = { ...actual, [campo]: valor };
      if (campo === 'cargaKn') {
        const kn = parseFloat(valor);
        if (!isNaN(kn) && kn > 0) {
          nuevo.resistenciaKgCm2 = ((kn * 101.97162) / areaCm2).toFixed(1);
          nuevo.ensayada = true;
        } else if (!valor.trim()) {
          nuevo.resistenciaKgCm2 = '';
        }
      } else if (campo === 'resistenciaKgCm2') {
        const kg = parseFloat(valor);
        if (!isNaN(kg) && kg > 0) {
          nuevo.cargaKn = ((kg * areaCm2) / 101.97162).toFixed(1);
          nuevo.ensayada = true;
        } else if (!valor.trim()) {
          nuevo.cargaKn = '';
        }
      }
      return { ...prev, [pId]: nuevo };
    });
  };

  const nuevoCodigo = () => {
    setCodigoEnsayo(generarCodigoMuestra('ROT'));
    setFotos([]);
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  const limpiarFormulario = () => {
    setEditandoId(null);
    setMensajeEdicion(null);
    setBusquedaCliente('');
    setMuestraSeleccionada(null);
    setMuestraSeleccionadaId(null);
    setProbetasInputs({});
    setFotos([]);
    setObservacionesGenerales('');
    setUltimoResultadoGuardado(null);
    setErrorMsg(null);
    setGuardadoExitosoMsg(null);
    setCodigoEnsayo(generarCodigoMuestra('ROT'));
  };

  useAutoDateRefresh({
    codigoActual: codigoEnsayo,
    isEditing: Boolean(editandoId),
    onDayChanged: () => {
      limpiarBorradoresModulo('roturas', ['elaboradorTipo', 'elaboradorPersonalizado']);
      limpiarFormulario();
    },
  });

  const cancelarEdicion = () => {
    limpiarFormulario();
  };

  // Guardar ensayo de roturas
  const guardarRoturas = async () => {
    if (!muestraSeleccionada) {
      setErrorMsg('Debe seleccionar primero una muestra de probetas del cliente.');
      return;
    }

    const dMuestra = muestraSeleccionada.datosEntrada || muestraSeleccionada.resultado || {};
    const fcDiseno = obtenerFcDisenoNum(dMuestra.resistenciaDiseno);
    const tipoCil = dMuestra.tipoCilindro || '15x30 cm';
    const infoCil = normalizarTipoCilindro(tipoCil);
    const diamMm = infoCil.diametroMm;
    const altMm = infoCil.alturaMm;

    const probetasResultados: ProbetaRoturaResultado[] = [];
    const probetasParaMarcarEnsayadas: string[] = [];
    let sumaFc = 0;
    let cantConFc = 0;

    for (const [pId, input] of Object.entries(probetasInputs)) {
      const resKg = parseFloat(input.resistenciaKgCm2) || 0;
      if (resKg <= 0) {
        if (input.ensayada) {
          probetasParaMarcarEnsayadas.push(pId);
        }
        continue;
      }

      const resMpa = resKg / 10.197162;
      const porc = fcDiseno > 0 ? (resKg / fcDiseno) * 100 : 0;
      const edadNum = parseInt(input.edadDias, 10) || 28;

      // Criterio normativo: a 28 días >= 100%, a 7 días >= 65%, a 14 días >= 85%
      let umbral = 100;
      if (edadNum <= 7) umbral = 65;
      else if (edadNum <= 14) umbral = 85;

      const cumple = porc >= umbral;

      sumaFc += resKg;
      cantConFc++;
      probetasParaMarcarEnsayadas.push(pId);

      const cargaNum = parseFloat(input.cargaKn || '');
      const cargaKnFinal =
        !isNaN(cargaNum) && cargaNum > 0
          ? Number(cargaNum.toFixed(2))
          : Number(((resKg * infoCil.areaCm2) / 101.97162).toFixed(2));

      probetasResultados.push({
        probetaId: pId,
        edadDias: edadNum,
        fechaRotura: input.fechaRotura,
        diametroMm: diamMm,
        alturaMm: altMm,
        cargaKn: cargaKnFinal,
        resistenciaCalculadaKgCm2: resKg,
        resistenciaCalculadaMpa: resMpa,
        resistenciaDisenoKgCm2: fcDiseno,
        porcentajeCumplimiento: porc,
        tipoFalla: input.tipoFalla,
        cumple,
        observaciones: input.observaciones,
      });
    }

    if (cantConFc === 0) {
      setErrorMsg('Debe ingresar la carga (kN) o resistencia a compresión (kg/cm²) de al menos una probeta.');
      return;
    }

    if (fotos.length > 0) {
      await HistoryStorage.guardarFotosEnIndexedDb(fotos);
    }

    const promKg = sumaFc / cantConFc;
    const promMpa = promKg / 10.197162;
    const promPorc = fcDiseno > 0 ? (promKg / fcDiseno) * 100 : 0;

    const cliente = dMuestra.cliente || 'Cliente General';
    const elementos = dMuestra.elementosAFundir || dMuestra.obra || 'Estructural';
    const codigoMuestraProbeta = dMuestra.codigoMuestra || muestraSeleccionada.identificador.split('•')[0].trim();

    // Resolver cadena completa de trazabilidad desde Probeta o historiales vinculados
    let dosifSnap = dMuestra.trazabilidadDosificacion;
    if (!dosifSnap && dMuestra.codigoDosificacion) {
      const dosifs = HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion');
      const dMatch = dosifs.find(
        (d) => (d.datosEntrada?.codigoMuestra || d.identificador.split('•')[0].trim()) === dMuestra.codigoDosificacion
      );
      dosifSnap = construirDosifSnapshot(dMatch);
    }

    const abramsSnap = resolverAbramsSeguroParaEnsayo(
      {
        ...dMuestra,
        codigoDosificacion: dMuestra.codigoDosificacion || dosifSnap?.codigoDosificacion,
      },
      muestraSeleccionada.resultado || {}
    );

    const trazHumedad = dMuestra.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad;

    let dictamen = '';
    if (promPorc >= 100) {
      dictamen = `CONFORME: El hormigón ensayado cumple y supera la resistencia especificada f'c = ${fcDiseno} kg/cm² (${promPorc.toFixed(1)}%).`;
    } else if (promPorc >= 85) {
      dictamen = `CONTROL TÉCNICO: Resistencia alcanzada del ${promPorc.toFixed(1)}% respecto al diseño especificado de ${fcDiseno} kg/cm².`;
    } else {
      dictamen = `NO CONFORME: La resistencia obtenida (${promKg.toFixed(1)} kg/cm²) es inferior al valor requerido de ${fcDiseno} kg/cm² (${promPorc.toFixed(1)}%).`;
    }

    const registroPrevio = editandoId
      ? HistoryStorage.obtenerHistorial<RoturasEnsayoData>('roturas').find((h) => h.id === editandoId)
      : undefined;
    const fechaEnsayoOriginal =
      registroPrevio?.createdAt || registroPrevio?.resultado?.fechaEnsayo || new Date().toISOString();

    const dataEnsayo: RoturasEnsayoData = {
      codigoEnsayo,
      codigoMuestraProbeta,
      cliente,
      ubicacionObra: dMuestra.ubicacionObra || undefined,
      obra: elementos,
      elementosAFundir: elementos,
      volumenM3: dosifSnap?.volumenTotalObraM3 ?? dMuestra.volumenRequeridoM3,
      tipoCilindro: tipoCil,
      fechaMoldeo: dMuestra.fechaHora || formatearFechaDMY(new Date()),
      fechaEnsayo: fechaEnsayoOriginal,
      mixer: normalizarNombreConductor(dMuestra.mixer || dosifSnap?.mixer),
      resistenciaDiseno: dMuestra.resistenciaDiseno || `${fcDiseno} kg/cm²`,
      codigoDosificacion: dMuestra.codigoDosificacion || dosifSnap?.codigoDosificacion,
      tipoGrava: dMuestra.tipoGrava || dosifSnap?.tipoGrava,
      materialesDosificacion: dMuestra.materialesDosificacion,
      dosificacionResumen: dMuestra.dosificacionResumen,
      probetas: probetasResultados,
      promedioResistenciaKgCm2: promKg,
      promedioResistenciaMpa: promMpa,
      promedioPorcentajeCumplimiento: promPorc,
      dictamenCalidad: dictamen,
      elaboradoPor,
      empresa: 'Hormiloja',
      observaciones: observacionesGenerales.trim(),
      fotos: fotos.length > 0 ? [...fotos] : undefined,
      codigoAbrams: abramsSnap?.codigoAbrams || dMuestra.codigoAbrams,
      trazabilidadHumedad: trazHumedad,
      trazabilidadDosificacion: dosifSnap,
      trazabilidadAbrams: abramsSnap,
    };

    // Guardar en HistoryStorage
    const dosifText = dMuestra.codigoDosificacion ? ` | Dosificación: ${dMuestra.codigoDosificacion}` : '';
    const gravaText = dMuestra.tipoGrava ? ` (${dMuestra.tipoGrava})` : '';

    const itemData = {
      identificador: `${codigoEnsayo} • ${cliente} • f'c ${promKg.toFixed(1)} kg/cm² (${promPorc.toFixed(1)}%)`,
      resumenPrincipal: `Promedio = ${promKg.toFixed(1)} kg/cm² (${promPorc.toFixed(1)}% de ${fcDiseno} kg/cm²)`,
      resumenSecundario: `Cliente: ${cliente} | Muestra: ${codigoMuestraProbeta} | Elementos: ${elementos}${dosifText}${gravaText} | ${cantConFc} cilindros ensayados`,
      datosEntrada: {
        ...dataEnsayo,
        codigo: codigoEnsayo,
      },
      resultado: dataEnsayo,
      fotos: fotos.length > 0 ? [...fotos] : undefined,
    };

    let fueActualizacion = false;
    let registroGuardado: HistoryItem<RoturasEnsayoData> | undefined;
    if (editandoId) {
      const actualizado = HistoryStorage.actualizarItem<RoturasEnsayoData>('roturas', editandoId, itemData);
      if (actualizado) {
        fueActualizacion = true;
        registroGuardado = HistoryStorage.obtenerHistorial<RoturasEnsayoData>('roturas').find(
          (h) => h.id === editandoId
        );
      } else {
        registroGuardado = HistoryStorage.guardarItem<RoturasEnsayoData>('roturas', itemData);
      }
    } else {
      registroGuardado = HistoryStorage.guardarItem<RoturasEnsayoData>('roturas', itemData);
    }

    // Sincronizar probetas ensayadas automáticamente en Tiempo: Control de Edades y Curado
    probetasParaMarcarEnsayadas.forEach((pId) => {
      RoturasStorage.setProbetaRoturada(pId, true);
    });

    const dataParaReporte: RoturasEnsayoData = {
      ...dataEnsayo,
      fechaEnsayo: registroGuardado?.createdAt || dataEnsayo.fechaEnsayo,
      modificaciones: registroGuardado?.modificaciones,
    };

    refrescarDatos();
    setUltimoResultadoGuardado(dataParaReporte);
    setErrorMsg(null);
    setEditandoId(null);
    setMensajeEdicion(null);

    // Exportar PDF automático siempre al guardar/actualizar
    void CivilLabExporter.exportarRoturasPdf(dataParaReporte, fotos, elaboradoPor, 'Hormiloja');

    // Limpiar campos y regenerar código para nuevo ensayo
    setBusquedaCliente('');
    setMuestraSeleccionada(null);
    setMuestraSeleccionadaId(null);
    setProbetasInputs({});
    setFotos([]);
    setObservacionesGenerales('');
    setCodigoEnsayo(generarCodigoMuestra('ROT'));

    setGuardadoExitosoMsg(
      fueActualizacion
        ? '¡Ensayo de roturas actualizado, probetas sincronizadas en Tiempo y Certificado Oficial PDF generado!'
        : '¡Roturas registradas, probetas marcadas como Ensayadas en Tiempo y Certificado PDF descargado!'
    );
    setTimeout(() => setGuardadoExitosoMsg(null), 4500);
  };

  const cargarDesdeHistorial = (item: HistoryItem<RoturasEnsayoData>) => {
    if (item.resultado) {
      setEditandoId(item.id);
      setUltimoResultadoGuardado(item.resultado);
      setCodigoEnsayo(item.resultado.codigoEnsayo || item.identificador.split('•')[0].trim());
      setBusquedaCliente(item.resultado.cliente || '');
      setObservacionesGenerales(item.resultado.observaciones || '');

      const resp = item.datosEntrada?.elaboradoPor || item.resultado.elaboradoPor;
      if (resp) {
        if (resp === 'Ing. Juan F. Carrera') {
          setElaboradorTipo('Ing. Juan F. Carrera');
        } else {
          setElaboradorTipo('otro');
          setElaboradorPersonalizado(resp);
        }
      }

      // Buscar la muestra de probetas asociada (o reconstruir respaldo si ya no está en el historial de Probetas)
      const matchMuestra = muestrasProbetas.find((m) =>
        (m.datosEntrada?.codigoMuestra || m.identificador).includes(item.resultado.codigoMuestraProbeta)
      );
      const muestraResuelta: HistoryItem<MoldeoProbetasData> = matchMuestra || {
        id: `fallback_${item.id}`,
        modulo: 'compresion',
        identificador: `${item.resultado.codigoMuestraProbeta || item.resultado.codigoEnsayo} • ${item.resultado.cliente}`,
        fecha: item.resultado.fechaMoldeo || item.fecha,
        resumenPrincipal: `${item.resultado.probetas.length} probetas (${item.resultado.tipoCilindro})`,
        resumenSecundario: item.resumenSecundario,
        datosEntrada: {
          codigoMuestra: item.resultado.codigoMuestraProbeta,
          cliente: item.resultado.cliente,
          ubicacionObra: item.resultado.ubicacionObra,
          obra: item.resultado.obra || item.resultado.elementosAFundir,
          elementosAFundir: item.resultado.elementosAFundir,
          volumenRequeridoM3: item.resultado.volumenM3,
          tipoCilindro: item.resultado.tipoCilindro,
          cantidadProbetas: item.resultado.probetas.length || 2,
          fechaHora: item.resultado.fechaMoldeo,
          mixer: item.resultado.mixer,
          resistenciaDiseno: item.resultado.resistenciaDiseno,
          codigoDosificacion: item.resultado.codigoDosificacion,
          tipoGrava: item.resultado.tipoGrava,
          materialesDosificacion: item.resultado.materialesDosificacion,
          dosificacionResumen: item.resultado.dosificacionResumen,
          codigoAbrams: item.resultado.codigoAbrams,
          trazabilidadHumedad: item.resultado.trazabilidadHumedad,
          trazabilidadDosificacion: item.resultado.trazabilidadDosificacion,
          trazabilidadAbrams: item.resultado.trazabilidadAbrams,
        },
        resultado: {
          codigoMuestra: item.resultado.codigoMuestraProbeta,
          cliente: item.resultado.cliente,
          ubicacionObra: item.resultado.ubicacionObra,
          elementosAFundir: item.resultado.elementosAFundir,
          mixer: item.resultado.mixer,
          tipoCilindro: item.resultado.tipoCilindro,
          cantidadProbetas: item.resultado.probetas.length || 2,
          resistenciaDiseno: item.resultado.resistenciaDiseno,
          fechaHora: item.resultado.fechaMoldeo,
        },
      };

      setMuestraSeleccionada(muestraResuelta);
      setMuestraSeleccionadaId(muestraResuelta.id);

      // Reconstruir probetasInputs combinando todas las probetas del lote + los datos guardados
      const areaCm2 = normalizarTipoCilindro(item.resultado.tipoCilindro).areaCm2;
      const inputsRecuperados: Record<string, EstadoProbetaInput> = {};
      const hoyStr = new Date().toISOString().split('T')[0];

      if (matchMuestra) {
        const dM = matchMuestra.datosEntrada || matchMuestra.resultado || {};
        const cant = Number(dM.cantidadProbetas) || 2;
        const codM = dM.codigoMuestra || matchMuestra.identificador.split('•')[0].trim();
        for (let i = 0; i < cant; i++) {
          const letra = String.fromCharCode(65 + (i % 26));
          const pId = `${codM}-${letra}`;
          inputsRecuperados[pId] = {
            probetaId: pId,
            edadDias: cant >= 2 && i === 0 ? '7' : cant >= 3 && i === 1 ? '14' : '28',
            fechaRotura: hoyStr,
            cargaKn: '',
            resistenciaKgCm2: '',
            tipoFalla: 'Tipo 1 (Cono)',
            observaciones: '',
            ensayada: RoturasStorage.estaProbetaRoturada(pId),
          };
        }
      }

      item.resultado.probetas.forEach((p) => {
        const knCalc =
          p.cargaKn && p.cargaKn > 0
            ? p.cargaKn.toFixed(1)
            : p.resistenciaCalculadaKgCm2 > 0
              ? ((p.resistenciaCalculadaKgCm2 * areaCm2) / 101.97162).toFixed(1)
              : '';
        inputsRecuperados[p.probetaId] = {
          probetaId: p.probetaId,
          edadDias: String(p.edadDias),
          fechaRotura: p.fechaRotura,
          cargaKn: knCalc,
          resistenciaKgCm2: p.resistenciaCalculadaKgCm2 > 0 ? String(p.resistenciaCalculadaKgCm2) : '',
          tipoFalla: p.tipoFalla || 'Tipo 1 (Cono)',
          observaciones: p.observaciones || '',
          ensayada: p.resistenciaCalculadaKgCm2 > 0 || RoturasStorage.estaProbetaRoturada(p.probetaId),
        };
      });
      setProbetasInputs(inputsRecuperados);

      setFotos(item.fotos ? [...item.fotos] : []);

      setMensajeEdicion(`Editando ensayo de roturas ${item.identificador}. Corrige los datos y presiona Actualizar para sobrescribir este registro.`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const eliminarDeHistorial = (id: string) => {
    HistoryStorage.eliminarItem('roturas', id);
    if (editandoId === id) {
      setEditandoId(null);
      setMensajeEdicion(null);
    }
    refrescarDatos();
  };

  const vaciarHistorialModulo = () => {
    HistoryStorage.vaciarHistorial('roturas');
    setEditandoId(null);
    setMensajeEdicion(null);
    refrescarDatos();
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-orange-500 text-white flex items-center justify-center shadow-xs">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center space-x-2">
              <span>Roturas: Resistencia a Compresión</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-mono font-bold border border-rose-200">
                ASTM C39 / ACI 318
              </span>
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              CivilLab JF • Correlación de Resistencia vs Dosificación Utilizada • Hormiloja
            </p>
          </div>
        </div>

        {/* Generador de código aleatorio */}
        <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 rounded-lg border border-slate-200">
          <span className="text-[11px] text-slate-500 font-medium">Ensayo:</span>
          <span className="text-xs font-bold font-mono text-rose-950">{codigoEnsayo}</span>
          <button
            type="button"
            onClick={nuevoCodigo}
            className="p-1 text-slate-400 hover:text-rose-700 hover:bg-slate-200 rounded transition-colors cursor-pointer"
            title="Generar nuevo código de ensayo"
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

      {/* Selector de Responsable */}
      <ResponsableEnsayoSelector
        elaboradorTipo={elaboradorTipo}
        setElaboradorTipo={setElaboradorTipo}
        elaboradorPersonalizado={elaboradorPersonalizado}
        setElaboradorPersonalizado={setElaboradorPersonalizado}
        empresa="Hormiloja"
      />

      {/* SECCIÓN 1: BUSCADOR DE CLIENTE Y SELECCIÓN DE PROBETAS */}
      <div className="bg-white rounded-2xl border-2 border-rose-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
              <Search className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                1. Buscar Cliente y Seleccionar Muestra de Probetas
              </h2>
              <p className="text-[11px] text-slate-500 font-medium">
                Escribe el nombre del cliente para ver sus probetas y la dosificación con la que fueron elaboradas.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
            <span className="text-[10px] bg-rose-50 text-rose-800 font-bold px-2 py-0.5 rounded-full border border-rose-200 font-mono">
              {muestrasFiltradas.length} Lotes disponibles
            </span>
            <LimpiarDatosButton onClick={limpiarFormulario} />
          </div>
        </div>

        {/* Input de Búsqueda tipo Google */}
        <GoogleAutocompleteInput
          value={busquedaCliente}
          onChange={setBusquedaCliente}
          onSelectSuggestion={(sug) => {
            if (sug.payload) {
              seleccionarMuestra(sug.payload);
            }
            setBusquedaCliente(sug.value);
          }}
          onClear={() => setBusquedaCliente('')}
          suggestions={sugerenciasMuestras}
          placeholder="Buscar por cliente, obra o código de probeta..."
          inputClassName="w-full pl-9 pr-9 py-2.5 text-sm bg-slate-50 border-2 border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-rose-500 focus:bg-white font-semibold text-slate-900 shadow-2xs"
          iconClassName="text-rose-600"
          accentHighlightClassName="bg-rose-50 text-rose-950"
          emptyMessage="No se encontraron lotes de probetas que coincidan."
        />

        {/* Chips de Clientes Rápidos */}
        {clientesDisponibles.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
              Clientes:
            </span>
            {clientesDisponibles.map((cli) => (
              <button
                key={cli}
                type="button"
                onClick={() => setBusquedaCliente(cli)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  normalizarTextoBusqueda(busquedaCliente) === normalizarTextoBusqueda(cli)
                    ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                }`}
              >
                {cli}
              </button>
            ))}
          </div>
        )}

        {/* Lista de Muestras del Cliente */}
        <div className="space-y-2 pt-2">
          <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wide block">
            Selecciona el lote de probetas a ensayar:
          </label>

          {muestrasFiltradas.length === 0 ? (
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-center text-slate-500">
              No se encontraron muestras de probetas para &quot;{busquedaCliente}&quot;. Registra probetas en el módulo Probetas primero.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {muestrasFiltradas.map((item) => {
                const d = item.datosEntrada || item.resultado || {};
                const isSelected = muestraSeleccionada?.id === item.id;
                const cod = d.codigoMuestra || item.identificador.split('•')[0].trim();
                const cli = d.cliente || 'Cliente General';
                const elem = d.elementosAFundir || d.obra || 'General';
                const cant = d.cantidadProbetas || 2;
                const fc = d.resistenciaDiseno || '210 kg/cm²';

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => seleccionarMuestra(item)}
                    className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer relative flex flex-col justify-between ${
                      isSelected
                        ? 'bg-rose-50 border-rose-600 shadow-md ring-2 ring-rose-400/40'
                        : 'bg-white border-slate-200 hover:border-rose-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">
                          {cod}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 font-mono">
                          {cant} cil.
                        </span>
                      </div>
                      <p className="text-xs font-black text-slate-900 line-clamp-1">{cli}</p>
                      <p className="text-[11px] font-medium text-slate-600 line-clamp-1">{elem}</p>
                    </div>

                    <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px]">
                      <span className="font-bold text-rose-800 font-mono">f&apos;c {fc}</span>
                      <span className="text-slate-400">{d.fechaHora ? d.fechaHora.split(',')[0] : ''}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Ficha Completa de la Muestra Seleccionada y Trazabilidad de la Dosificación */}
        {muestraSeleccionada && (
          <div className="mt-4 p-4 bg-gradient-to-br from-emerald-50 via-teal-50 to-slate-50 rounded-xl border-2 border-emerald-300 text-xs shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1 border-b border-emerald-200/80 pb-2">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <h3 className="font-black text-emerald-950 text-sm">
                  Lote Seleccionado: {muestraSeleccionada.datosEntrada?.cliente} ({muestraSeleccionada.datosEntrada?.codigoMuestra || muestraSeleccionada.identificador.split('•')[0].trim()})
                </h3>
              </div>
              <span className="text-[10px] font-bold bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded">
                Moldeo: {muestraSeleccionada.datosEntrada?.fechaHora || '-'}
              </span>
            </div>

            {/* Datos Básicos */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="bg-white/80 p-2 rounded-lg border border-emerald-200">
                <span className="text-slate-500 block text-[10px]">Elementos Fundidos:</span>
                <strong className="text-slate-900 block truncate">
                  {muestraSeleccionada.datosEntrada?.elementosAFundir || muestraSeleccionada.datosEntrada?.obra}
                </strong>
              </div>
              <div className="bg-white/80 p-2 rounded-lg border border-emerald-200">
                <span className="text-slate-500 block text-[10px]">Resistencia f&apos;c Diseño:</span>
                <strong className="text-rose-900 block font-mono">
                  {muestraSeleccionada.datosEntrada?.resistenciaDiseno || '210 kg/cm²'}
                </strong>
              </div>
              <div className="bg-white/80 p-2 rounded-lg border border-emerald-200">
                <span className="text-slate-500 block text-[10px]">Volumen y Mixer:</span>
                <strong className="text-slate-900 block font-mono">
                  {muestraSeleccionada.datosEntrada?.volumenRequeridoM3 || '-'} m³ • {normalizarNombreConductor(muestraSeleccionada.datosEntrada?.mixer)}
                </strong>
              </div>
              <div className="bg-white/80 p-2 rounded-lg border border-emerald-200">
                <span className="text-slate-500 block text-[10px]">Molde Cilíndrico:</span>
                <strong className="text-emerald-950 block font-bold">
                  {normalizarTipoCilindro(muestraSeleccionada.datosEntrada?.tipoCilindro).etiqueta}
                </strong>
              </div>
            </div>

            {/* Trazabilidad: Dosificación Utilizada */}
            <div className="p-3 bg-white rounded-xl border border-emerald-300 shadow-2xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-black text-emerald-950 flex items-center space-x-1.5">
                  <FlaskConical className="w-4 h-4 text-emerald-700" />
                  <span>DOSIFICACIÓN ASIGNADA A ESTAS PROBETAS:</span>
                  <span className="font-mono text-emerald-900 font-bold bg-emerald-100 px-2 py-0.5 rounded">
                    {muestraSeleccionada.datosEntrada?.codigoDosificacion || 'Fórmula Oficial'}
                  </span>
                </span>
                {muestraSeleccionada.datosEntrada?.materialesDosificacion?.relacionAguaCemento && (
                  <span className="font-mono font-bold text-emerald-900 bg-emerald-100/70 px-2 py-0.5 rounded border border-emerald-200">
                    a/c = {muestraSeleccionada.datosEntrada?.materialesDosificacion.relacionAguaCemento}
                  </span>
                )}
              </div>

              {muestraSeleccionada.datosEntrada?.materialesDosificacion ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 text-[11px] font-mono pt-1">
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block text-[9px] uppercase">Cemento</span>
                    <strong className="text-slate-900">{muestraSeleccionada.datosEntrada.materialesDosificacion.cementoKg} kg</strong>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block text-[9px] uppercase">Arena</span>
                    <strong className="text-slate-900">{muestraSeleccionada.datosEntrada.materialesDosificacion.arenaKg} kg</strong>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <span className="text-slate-500 block text-[9px] uppercase truncate" title={muestraSeleccionada.datosEntrada.tipoGrava}>
                      Grava ({muestraSeleccionada.datosEntrada.tipoGrava || '3/4"'})
                    </span>
                    <strong className="text-slate-900">{muestraSeleccionada.datosEntrada.materialesDosificacion.gravaKg} kg</strong>
                  </div>
                  <div className="bg-sky-50 p-2 rounded-lg border border-sky-200">
                    <span className="text-sky-700 block text-[9px] uppercase">Agua</span>
                    <strong className="text-sky-950">{muestraSeleccionada.datosEntrada.materialesDosificacion.aguaLitros} L</strong>
                  </div>
                  <div className="bg-amber-50 p-2 rounded-lg border border-amber-200">
                    <span className="text-amber-700 block text-[9px] uppercase">Plastificante</span>
                    <strong className="text-amber-950">{muestraSeleccionada.datosEntrada.materialesDosificacion.plastificanteCc || 0} cc</strong>
                  </div>
                  <div className="bg-amber-50 p-2 rounded-lg border border-amber-200">
                    <span className="text-amber-700 block text-[9px] uppercase">Retardante</span>
                    <strong className="text-amber-950">{muestraSeleccionada.datosEntrada.materialesDosificacion.retardanteCc || 0} cc</strong>
                  </div>
                  <div className="bg-amber-50 p-2 rounded-lg border border-amber-200">
                    <span className="text-amber-700 block text-[9px] uppercase">Impermeab.</span>
                    <strong className="text-amber-950">{muestraSeleccionada.datosEntrada.materialesDosificacion.impermeabilizanteCc || 0} cc</strong>
                  </div>
                </div>
              ) : muestraSeleccionada.datosEntrada?.dosificacionResumen ? (
                <p className="text-[11px] font-mono text-emerald-950 bg-emerald-50/60 p-2 rounded-lg">
                  {muestraSeleccionada.datosEntrada.dosificacionResumen}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500 italic">
                  Fórmula base de planta Hormiloja asignada para contraste en rotura.
                </p>
              )}

              {(() => {
                const dM = muestraSeleccionada.datosEntrada || {};
                const snap =
                  dM.trazabilidadDosificacion ||
                  buscarDosificacionSnapshotPorCodigo(dM.codigoDosificacion, dM.cliente);
                const hum = dM.trazabilidadHumedad || snap?.trazabilidadHumedad;
                const humArena = hum?.arena?.humedadPct ?? snap?.laboratorio?.humedadArenaPct;
                const humGrava = hum?.grava?.humedadPct ?? snap?.laboratorio?.humedadGravaPct;
                const abr = resolverAbramsSeguroParaEnsayo(
                  {
                    ...dM,
                    codigoDosificacion: dM.codigoDosificacion || snap?.codigoDosificacion,
                  },
                  muestraSeleccionada.resultado || {}
                );
                if (!snap && humArena === undefined && humGrava === undefined && !abr) return null;
                return (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-100 text-[10px]">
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
                    {snap && (
                      <span className="px-2 py-0.5 rounded bg-rose-50 border border-rose-300 text-rose-800 font-black flex items-center gap-1 font-mono">
                        <Droplets className="w-3 h-3" />
                        Agua Ingresada en Máquina: {snap.aguaRealMaquinaL.toFixed(1)} L/m³
                      </span>
                    )}
                    {abr ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold font-mono">
                        Asentamiento Obtenido: {abr.asentamientoObtenidoCm.toFixed(1)} cm ({abr.consistencia})
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-semibold font-mono">
                        Slump: No registrado
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* SECCIÓN 2: INGRESO DE RESISTENCIA DE CADA PROBETA */}
      {muestraSeleccionada && (
        <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide flex items-center space-x-2">
                <span>2. Ingresar la Resistencia Obtenida para Cada Probeta</span>
              </h2>
              <p className="text-[11px] text-slate-500 font-medium">
                Escribe directamente la resistencia en kg/cm² de cada probeta.
              </p>
            </div>
            <span className="text-xs font-bold text-rose-800 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200 font-mono">
              Diseño f&apos;c: {muestraSeleccionada.datosEntrada?.resistenciaDiseno || '210 kg/cm²'}
            </span>
          </div>

          {/* Tabla de Cilindros */}
          <div className="space-y-3">
            {Object.entries(probetasInputs).map(([pId, input], index) => {
              const fcDiseno = obtenerFcDisenoNum(muestraSeleccionada.datosEntrada?.resistenciaDiseno);
              const rKg = parseFloat(input.resistenciaKgCm2) || 0;
              const porc = fcDiseno > 0 ? (rKg / fcDiseno) * 100 : 0;
              const rMpa = rKg / 10.197162;

              return (
                <div
                  key={pId}
                  className="p-4 bg-slate-50 rounded-xl border-2 border-slate-200 hover:border-slate-300 transition-all space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-slate-900 text-white font-mono font-bold text-xs flex items-center justify-center">
                        {index + 1}
                      </span>
                      <span className="font-mono font-black text-sm text-slate-900">{pId}</span>
                      <span className="text-xs text-slate-500 font-medium">
                        (Cilindro {muestraSeleccionada.datosEntrada?.tipoCilindro || '15 cm'})
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleProbetaEnsayada(pId)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                          input.ensayada
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                        }`}
                        title="Sincroniza este estado con el módulo Tiempo: Control de Edades y Curado"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(input.ensayada)}
                          readOnly
                          className="w-3 h-3 rounded text-emerald-600 pointer-events-none"
                        />
                        <span>{input.ensayada ? 'Ensayada (Sincronizada en Tiempo)' : 'Marcar como ensayada'}</span>
                      </button>
                    </div>

                    {/* Badge de Porcentaje de Cumplimiento en tiempo real */}
                    {rKg > 0 && (
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-mono font-bold text-slate-700">
                          {rMpa.toFixed(1)} MPa
                        </span>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-black font-mono border ${
                            porc >= 100
                              ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                              : porc >= 85
                              ? 'bg-amber-100 text-amber-950 border-amber-300'
                              : 'bg-rose-100 text-rose-950 border-rose-300'
                          }`}
                        >
                          {porc.toFixed(1)}% del diseño
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 text-xs">
                    {/* Edad de Ensayo */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Edad de Ensayo (días)
                      </label>
                      <select
                        value={input.edadDias}
                        onChange={(e) =>
                          actualizarInputProbeta(
                            pId,
                            'edadDias',
                            e.target.value
                          )
                        }
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg font-bold text-slate-800"
                      >
                        <option value="3">3 días (Control Rápido)</option>
                        <option value="7">7 días (Edad ASTM)</option>
                        <option value="14">14 días (Intermedio)</option>
                        <option value="28">28 días (Normativo 100%)</option>
                        <option value="56">56 días (Largo Plazo)</option>
                      </select>
                    </div>

                    {/* Carga Máxima en Prensa (kN) */}
                    <div>
                      <label className="block text-[11px] font-bold text-sky-900 mb-1">
                        Carga Máx. (kN)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={input.cargaKn || ''}
                        onChange={(e) =>
                          actualizarInputProbeta(
                            pId,
                            'cargaKn',
                            e.target.value
                          )
                        }
                        placeholder="ej: 425.0"
                        className="w-full px-3 py-2 bg-white border-2 border-sky-200 rounded-lg font-mono font-bold text-sky-950 text-sm focus:border-sky-500"
                      />
                    </div>

                    {/* Resistencia f'c alcanzada (kg/cm²) */}
                    <div>
                      <label className="block text-[11px] font-black text-rose-900 mb-1">
                        Resistencia f&apos;c (kg/cm²) *
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={input.resistenciaKgCm2}
                        onChange={(e) =>
                          actualizarInputProbeta(
                            pId,
                            'resistenciaKgCm2',
                            e.target.value
                          )
                        }
                        placeholder="ej: 245.0"
                        className="w-full px-3 py-2 bg-white border-2 border-rose-300 rounded-lg font-mono font-black text-rose-950 text-sm focus:border-rose-500"
                      />
                    </div>

                    {/* Tipo de Falla ASTM C39 */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Tipo de Falla (ASTM)
                      </label>
                      <select
                        value={input.tipoFalla}
                        onChange={(e) =>
                          actualizarInputProbeta(
                            pId,
                            'tipoFalla',
                            e.target.value
                          )
                        }
                        className="w-full px-2 py-2 bg-white border border-slate-300 rounded-lg text-[11px] font-medium text-slate-800"
                      >
                        <option value="Tipo 1 (Cono)">Tipo 1: Cono</option>
                        <option value="Tipo 2 (Cono y Hendidura)">Tipo 2: Cono y Hendidura</option>
                        <option value="Tipo 3 (Cono y Corte)">Tipo 3: Cono y Corte</option>
                        <option value="Tipo 4 (Cizalla)">Tipo 4: Cizalla</option>
                        <option value="Tipo 5 (Columna)">Tipo 5: Columna</option>
                        <option value="Tipo 6 (Esquila Lateral)">Tipo 6: Esquila Lateral</option>
                      </select>
                    </div>

                    {/* Fecha de Rotura */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Fecha de Rotura
                      </label>
                      <input
                        type="date"
                        value={input.fechaRotura}
                        onChange={(e) =>
                          actualizarInputProbeta(
                            pId,
                            'fechaRotura',
                            e.target.value
                          )
                        }
                        className="w-full px-2 py-2 bg-white border border-slate-300 rounded-lg font-mono text-xs text-slate-800"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Captura de Fotos de las probetas rotas */}
          <FotoCapturaCard
            subtitulo="Carga fotos desde tu dispositivo; si la foto es de otro detalle, ingresa una descripción"
            fotos={fotos}
            onChange={setFotos}
            categoriasSugeridas={[
              'Cilindro en Prensa Hidráulica',
            ]}
            colorTema="amber"
          />

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Botón Principal Guardar */}
          <button
            type="button"
            onClick={guardarRoturas}
            className="w-full py-4 px-6 bg-gradient-to-r from-rose-700 via-rose-600 to-orange-600 hover:from-rose-600 hover:to-orange-500 text-white font-black text-sm uppercase tracking-wider rounded-xl shadow-xl hover:shadow-2xl hover:scale-[1.005] active:scale-[0.995] transition-all flex items-center justify-center space-x-3 border-2 border-rose-400 ring-4 ring-rose-500/20 cursor-pointer"
          >
            <Save className="w-5 h-5 text-rose-100" />
            <span>{editandoId ? 'ACTUALIZAR ROTURAS Y GENERAR INFORME PDF (ASTM C39)' : 'GUARDAR ROTURAS Y GENERAR INFORME OFICIAL PDF (ASTM C39)'}</span>
          </button>

          {guardadoExitosoMsg && (
            <div className="p-3 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
              <span>{guardadoExitosoMsg}</span>
            </div>
          )}
        </div>
      )}

      {/* SECCIÓN 3: RESULTADOS TÉCNICOS Y CORRELACIÓN RESISTENCIA VS DOSIFICACIÓN */}
      {ultimoResultadoGuardado && (
        <div className="space-y-4">
          <div className="rounded-2xl p-5 border-2 border-emerald-400 bg-emerald-50/70 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Award className="w-6 h-6 text-emerald-800 shrink-0" />
                <div>
                  <h3 className="font-black text-base text-emerald-950 tracking-tight">
                    Dictamen Técnico de Calidad • {ultimoResultadoGuardado.cliente}
                  </h3>
                  <p className="text-xs text-emerald-800 font-medium">
                    Correlación de Resistencia Obtenida vs Dosificación Utilizada en Planta
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() =>
                    CivilLabExporter.exportarRoturasPdf(
                      ultimoResultadoGuardado,
                      ultimoResultadoGuardado.fotos,
                      elaboradoPor,
                      'Hormiloja'
                    )
                  }
                  className="px-3.5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded-lg transition-colors flex items-center space-x-1.5 shadow-sm cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Descargar Informe PDF</span>
                </button>
              </div>
            </div>

            {/* Métricas Principales */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block font-medium">Resistencia de Diseño</span>
                <span className="text-xl font-black font-mono text-slate-900 block mt-0.5">
                  {ultimoResultadoGuardado.resistenciaDiseno}
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Especificada</span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block font-medium">Resistencia Promedio Real</span>
                <span className="text-xl font-black font-mono text-emerald-900 block mt-0.5">
                  {ultimoResultadoGuardado.promedioResistenciaKgCm2.toFixed(1)} kg/cm²
                </span>
                <span className="text-[10px] text-emerald-700 block font-bold mt-0.5">
                  {ultimoResultadoGuardado.promedioResistenciaMpa.toFixed(1)} MPa
                </span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block font-medium">% de Cumplimiento</span>
                <span
                  className={`text-xl font-black font-mono block mt-0.5 ${
                    ultimoResultadoGuardado.promedioPorcentajeCumplimiento >= 100
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {ultimoResultadoGuardado.promedioPorcentajeCumplimiento.toFixed(1)}%
                </span>
                <span className="text-[10px] text-slate-500 block mt-0.5">Respecto a diseño</span>
              </div>

              <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
                <span className="text-[11px] text-slate-500 block font-medium">Dosificación Utilizada</span>
                <span className="text-sm font-black font-mono text-emerald-950 block mt-1 truncate">
                  {ultimoResultadoGuardado.codigoDosificacion || 'Fórmula Planta'}
                </span>
                <span className="text-[10px] text-slate-600 block mt-0.5 truncate" title={ultimoResultadoGuardado.tipoGrava}>
                  {ultimoResultadoGuardado.tipoGrava || 'Grava 3/4"'}
                </span>
              </div>
            </div>

            {/* Correlación Resumen */}
            <div className="p-3 bg-white rounded-xl border border-emerald-300 text-xs text-slate-700 space-y-1">
              <span className="font-bold text-slate-900 block">Dictamen Final:</span>
              <p className="font-medium text-slate-800">{ultimoResultadoGuardado.dictamenCalidad}</p>
              {ultimoResultadoGuardado.materialesDosificacion && (
                <p className="text-[11px] font-mono text-emerald-950 bg-emerald-50 p-2 rounded border border-emerald-200 mt-1">
                  Cemento HE: {ultimoResultadoGuardado.materialesDosificacion.cementoKg} kg/m³ | Arena:{' '}
                  {(ultimoResultadoGuardado.trazabilidadDosificacion?.arenaHumedaKgM3 ?? ultimoResultadoGuardado.materialesDosificacion.arenaKg)} kg | Grava:{' '}
                  {(ultimoResultadoGuardado.trazabilidadDosificacion?.gravaHumedaKgM3 ?? ultimoResultadoGuardado.materialesDosificacion.gravaKg)} kg ({ultimoResultadoGuardado.tipoGrava}) |{' '}
                  Agua Ingresada en Máquina:{' '}
                  {(() => {
                    const aguaVal =
                      ultimoResultadoGuardado.trazabilidadDosificacion?.aguaRealMaquinaL ??
                      ultimoResultadoGuardado.materialesDosificacion.aguaLitros;
                    return aguaVal !== undefined ? `${aguaVal.toFixed(1)} L/m³` : '--';
                  })()}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Historial de Ensayos de Roturas */}
      <HistorialCalculosCard<RoturasEnsayoData>
        moduloNombre="Rotura de Probetas"
        items={historialRoturas}
        onCargar={cargarDesdeHistorial}
        onEliminar={eliminarDeHistorial}
        onVaciar={vaciarHistorialModulo}
        onExportarPdf={async (item) => {
          const base = item.resultado;
          const dosifSnap =
            base.trazabilidadDosificacion ||
            buscarDosificacionSnapshotPorCodigo(base.codigoDosificacion, base.cliente);
          const abramsSnap = resolverAbramsSeguroParaEnsayo(
            {
              ...((item.datosEntrada || {}) as Record<string, any>),
              codigoDosificacion: base.codigoDosificacion || dosifSnap?.codigoDosificacion,
            },
            base as Record<string, any>
          );
          await CivilLabExporter.exportarRoturasPdf(
            {
              ...base,
              fechaEnsayo: item.createdAt || base.fechaEnsayo || item.fecha,
              modificaciones: item.modificaciones || base.modificaciones,
              trazabilidadDosificacion: dosifSnap,
              trazabilidadHumedad: base.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
              trazabilidadAbrams: abramsSnap,
              codigoAbrams: abramsSnap?.codigoAbrams,
            },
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
            {
              ...((item.datosEntrada || {}) as Record<string, any>),
              codigoDosificacion: base.codigoDosificacion || dosifSnap?.codigoDosificacion,
            },
            base as Record<string, any>
          );
          CivilLabExporter.exportarRoturasCsv({
            ...base,
            fechaEnsayo: item.createdAt || base.fechaEnsayo || item.fecha,
            modificaciones: item.modificaciones || base.modificaciones,
            trazabilidadDosificacion: dosifSnap,
            trazabilidadHumedad: base.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
            trazabilidadAbrams: abramsSnap,
          });
        }}
        badgeColorClass="bg-rose-100 text-rose-800 border-rose-200"
      />
    </div>
  );
};
