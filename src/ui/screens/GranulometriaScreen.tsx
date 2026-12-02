import React, { useState, useEffect, useRef } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import { useAutoDateRefresh } from '../hooks/useAutoDateRefresh';
import {
  GranulometriaEngine,
  GranulometriaResult,
  TamizEntrada,
  TipoAridoGranulometria,
  validarModuloFinuraAstmc33,
} from '../../core/math/GranulometriaEngine';
import { CivilLabExporter } from '../../core/export/CivilLabExporter';
import { HistoryStorage, HistoryItem, FotoRegistro } from '../../core/storage/HistoryStorage';
import { generarCodigoMuestra, limpiarBorradoresModulo } from '../../core/utils/codeGenerator';
import { DetalleCalculoCard } from '../components/DetalleCalculoCard';
import { GranulometriaChart } from '../components/GranulometriaChart';
import { HistorialCalculosCard } from '../components/HistorialCalculosCard';
import { FotoCapturaCard } from '../components/FotoCapturaCard';
import { LimpiarDatosButton } from '../components/LimpiarDatosButton';
import {
  Layers,
  Plus,
  Trash2,
  RotateCcw,
  ArrowDownUp,
  Scale,
  CheckCircle2,
  AlertTriangle,
  Dices,
  Save,
  Pencil,
  X,
} from 'lucide-react';
import { ResponsableEnsayoSelector } from '../components/ResponsableEnsayoSelector';
import { formatearFechaHoraDMY } from '../../core/utils/dateFormatter';

// Catálogo completo estándar de tamices ASTM (ordenados por abertura descendente)
export interface SieveCatalogItem {
  nombre: string;
  aberturaMm: number;
  tipo: 'grueso' | 'fino';
}

const CATALOGO_TAMICES_ASTM: SieveCatalogItem[] = [
  { nombre: '4"', aberturaMm: 100.0, tipo: 'grueso' },
  { nombre: '3 1/2"', aberturaMm: 90.0, tipo: 'grueso' },
  { nombre: '3"', aberturaMm: 75.0, tipo: 'grueso' },
  { nombre: '2 1/2"', aberturaMm: 63.0, tipo: 'grueso' },
  { nombre: '2"', aberturaMm: 50.0, tipo: 'grueso' },
  { nombre: '1 1/2"', aberturaMm: 37.5, tipo: 'grueso' },
  { nombre: '1"', aberturaMm: 25.0, tipo: 'grueso' },
  { nombre: '3/4"', aberturaMm: 19.0, tipo: 'grueso' },
  { nombre: '1/2"', aberturaMm: 12.5, tipo: 'grueso' },
  { nombre: '3/8"', aberturaMm: 9.50, tipo: 'grueso' },
  { nombre: '5/16"', aberturaMm: 8.00, tipo: 'grueso' },
  { nombre: '1/4"', aberturaMm: 6.30, tipo: 'grueso' },
  { nombre: 'N° 4', aberturaMm: 4.75, tipo: 'fino' },
  { nombre: 'N° 8', aberturaMm: 2.36, tipo: 'fino' },
  { nombre: 'N° 10', aberturaMm: 2.00, tipo: 'fino' },
  { nombre: 'N° 16', aberturaMm: 1.18, tipo: 'fino' },
  { nombre: 'N° 20', aberturaMm: 0.850, tipo: 'fino' },
  { nombre: 'N° 30', aberturaMm: 0.600, tipo: 'fino' },
  { nombre: 'N° 40', aberturaMm: 0.425, tipo: 'fino' },
  { nombre: 'N° 50', aberturaMm: 0.300, tipo: 'fino' },
  { nombre: 'N° 60', aberturaMm: 0.250, tipo: 'fino' },
  { nombre: 'N° 80', aberturaMm: 0.180, tipo: 'fino' },
  { nombre: 'N° 100', aberturaMm: 0.150, tipo: 'fino' },
  { nombre: 'N° 140', aberturaMm: 0.106, tipo: 'fino' },
  { nombre: 'N° 200', aberturaMm: 0.075, tipo: 'fino' },
  { nombre: 'N° 270', aberturaMm: 0.053, tipo: 'fino' },
  { nombre: 'N° 400', aberturaMm: 0.038, tipo: 'fino' },
];

// Secuencia exacta de los 18 botones visibles en "Selección Rápida de Tamiz" (izquierda a derecha, arriba a abajo)
const BOTONES_RAPIDOS_TAMICES = [
  { id: '3"', label: '3"', aberturaMm: 75.0 },
  { id: '2"', label: '2"', aberturaMm: 50.0 },
  { id: '1 1/2"', label: '1 1/2"', aberturaMm: 37.5 },
  { id: '1"', label: '1"', aberturaMm: 25.0 },
  { id: '3/4"', label: '3/4"', aberturaMm: 19.0 },
  { id: '1/2"', label: '1/2"', aberturaMm: 12.5 },
  { id: '3/8"', label: '3/8"', aberturaMm: 9.5 },
  { id: 'N° 4', label: 'N° 4', aberturaMm: 4.75 },
  { id: 'N° 8', label: 'N° 8', aberturaMm: 2.36 },
  { id: 'N° 10', label: 'N° 10', aberturaMm: 2.0 },
  { id: 'N° 16', label: 'N° 16', aberturaMm: 1.18 },
  { id: 'N° 20', label: 'N° 20', aberturaMm: 0.85 },
  { id: 'N° 30', label: 'N° 30', aberturaMm: 0.6 },
  { id: 'N° 40', label: 'N° 40', aberturaMm: 0.425 },
  { id: 'N° 50', label: 'N° 50', aberturaMm: 0.3 },
  { id: 'N° 100', label: 'N° 100', aberturaMm: 0.15 },
  { id: 'N° 200', label: 'N° 200', aberturaMm: 0.075 },
  { id: 'Fondo (Charola)', label: '🍽️ Fondo (Charola)', aberturaMm: 0 },
] as const;

export const GranulometriaScreen: React.FC = () => {
  // Parámetros de la muestra
  const [piInput, setPiInput] = useDraftState<string>('gran:piInput', '');
  const [fondoInput, setFondoInput] = useDraftState<string>('gran:fondoInput', '');
  const [muestraId, setMuestraId] = useDraftState<string>('gran:muestraId', () => generarCodigoMuestra('GRAN'));
  const [tipoArido, setTipoArido] = useDraftState<TipoAridoGranulometria>('gran:tipoArido', 'Arena');
  const [editandoId, setEditandoId] = useDraftState<string | null>('gran:editandoId', null);

  // Responsable y Empresa Hormiloja
  const [elaboradorTipo, setElaboradorTipo] = useDraftState<'Ing. Juan F. Carrera' | 'otro'>('gran:elaboradorTipo', 'Ing. Juan F. Carrera');
  const [elaboradorPersonalizado, setElaboradorPersonalizado] = useDraftState<string>('gran:elaboradorPersonalizado', '');
  const [mensajeEdicion, setMensajeEdicion] = useState<string | null>(null);

  const elaboradoPor =
    elaboradorTipo === 'otro'
      ? (elaboradorPersonalizado.trim() || 'Ing. Juan F. Carrera')
      : 'Ing. Juan F. Carrera';

  // Modo de ingreso en balanza:
  // 'individual': el técnico tara la balanza para cada tamiz y registra el peso retenido neto
  // 'acumulado': el técnico coloca un recipiente con tara única en la balanza y va vertiendo tamiz tras tamiz
  const [modoPesaje, setModoPesaje] = useDraftState<'individual' | 'acumulado'>('gran:modoPesaje', 'individual');
  const [pesoBalanzaAnterior, setPesoBalanzaAnterior] = useDraftState<number>('gran:pesoBalanzaAnterior', 0);

  // Formulario para ingreso dato por dato
  const [tamizSeleccionado, setTamizSeleccionado] = useDraftState<string>('gran:tamizSeleccionado', 'N° 4');
  const [tamizAberturaInput, setTamizAberturaInput] = useDraftState<string>('gran:tamizAberturaInput', '4.75');
  const [tamizPesoInput, setTamizPesoInput] = useDraftState<string>('gran:tamizPesoInput', '');
  const [esTamizPersonalizado, setEsTamizPersonalizado] = useDraftState<boolean>('gran:esTamizPersonalizado', false);

  // Lista dinámica de tamices ingresados (Inicia vacía para que aparezcan conforme se agregan)
  const [listaTamices, setListaTamices] = useDraftState<TamizEntrada[]>('gran:listaTamices', []);

  const [resultado, setResultado] = useState<GranulometriaResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardadoExitosoMsg, setGuardadoExitosoMsg] = useState<string | null>(null);
  const [historial, setHistorial] = useState<HistoryItem<GranulometriaResult>[]>([]);

  // Registro fotográfico del ensayo granulométrico
  const [fotos, setFotos] = useDraftState<FotoRegistro[]>('gran:fotos', []);

  const inputPesoRef = useRef<HTMLInputElement>(null);

  // Al montar, recargar historial y sanear posibles duplicados (#30 / N° 30) heredados en el borrador
  useEffect(() => {
    setHistorial(HistoryStorage.obtenerHistorial<GranulometriaResult>('granulometria'));
    if (tipoArido !== 'Arena' && tipoArido !== 'Grava') {
      setTipoArido('Arena');
    }
    setListaTamices((prev) => {
      const saneados = GranulometriaEngine.deduplicarTamices(prev);
      if (
        saneados.length !== prev.length ||
        saneados.some((t, i) => t.nombre !== prev[i]?.nombre || t.aberturaMm !== prev[i]?.aberturaMm)
      ) {
        return saneados;
      }
      return prev;
    });
  }, []);

  const refrescarHistorial = () => {
    setHistorial(HistoryStorage.obtenerHistorial<GranulometriaResult>('granulometria'));
  };

  // Recalcular automáticamente si hay datos y Pi válido
  useEffect(() => {
    ejecutarCalculo(false);
  }, [listaTamices, fondoInput, piInput, tipoArido]);

  // Manejar cambio de tamiz en el selector
  const handleSeleccionarTamiz = (nombre: string) => {
    if (nombre === '__custom__') {
      setEsTamizPersonalizado(true);
      setTamizSeleccionado('');
      setTamizAberturaInput('');
      return;
    }

    if (nombre === 'Fondo (Charola)' || nombre === 'Fondo') {
      setEsTamizPersonalizado(false);
      setTamizSeleccionado('Fondo (Charola)');
      setTamizAberturaInput('0');
      return;
    }

    setEsTamizPersonalizado(false);
    setTamizSeleccionado(nombre);
    const encontrado = CATALOGO_TAMICES_ASTM.find((t) => t.nombre === nombre);
    if (encontrado) {
      setTamizAberturaInput(encontrado.aberturaMm.toString());
    }
  };

  // AGREGAR TAMIZ DATO POR DATO
  const agregarTamizDatoPorDato = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const nombre = esTamizPersonalizado ? tamizSeleccionado.trim() : tamizSeleccionado;
    const abertura = parseFloat(tamizAberturaInput);
    const pesoLeido = parseFloat(tamizPesoInput);

    if (!nombre) {
      setErrorMsg('Debe indicar el nombre o número de tamiz.');
      return;
    }

    const esFondo = nombre === 'Fondo (Charola)' || nombre === 'Fondo' || abertura === 0;

    if (!esFondo && (isNaN(abertura) || abertura <= 0)) {
      setErrorMsg('La abertura en mm debe ser un número mayor a cero.');
      return;
    }
    if (isNaN(pesoLeido) || pesoLeido < 0) {
      setErrorMsg('El peso registrado debe ser un número mayor o igual a cero.');
      return;
    }

    // Cálculo del peso retenido neto según el modo de pesaje en balanza
    let pesoNetoG = pesoLeido;
    if (modoPesaje === 'acumulado') {
      if (pesoLeido < pesoBalanzaAnterior) {
        setErrorMsg(
          `En modo acumulado, la lectura actual (${pesoLeido} g) no puede ser menor a la anterior (${pesoBalanzaAnterior} g).`
        );
        return;
      }
      pesoNetoG = pesoLeido - pesoBalanzaAnterior;
      setPesoBalanzaAnterior(pesoLeido);
    }

    // Si es el Fondo (Charola), se registra directamente como el fondo de la balanza
    if (esFondo) {
      setFondoInput(pesoNetoG.toFixed(2));
      setTamizPesoInput('');
      setErrorMsg(null);
      requestAnimationFrame(() => inputPesoRef.current?.focus());
      return;
    }

    // Insertar el nuevo tamiz o actualizar si ya existe con esa abertura (deduplicando también alias #30 / N° 30)
    setListaTamices((prev) => {
      const claveNueva = nombre
        .trim()
        .toLowerCase()
        .replace(/°|º/g, '')
        .replace(/^#/, 'n')
        .replace(/^no\.?/, 'n')
        .replace(/\s+/g, '');
      const nombreCanon =
        Math.abs(abertura - 0.6) < 0.005 || claveNueva === 'n30' ? 'N° 30' : nombre;
      const sinDuplicado = prev.filter((t) => {
        const claveT = t.nombre
          .trim()
          .toLowerCase()
          .replace(/°|º/g, '')
          .replace(/^#/, 'n')
          .replace(/^no\.?/, 'n')
          .replace(/\s+/g, '');
        return Math.abs(t.aberturaMm - abertura) >= 0.005 && claveT !== claveNueva;
      });
      return GranulometriaEngine.deduplicarTamices([
        ...sinDuplicado,
        { nombre: nombreCanon, aberturaMm: abertura, pesoRetenidoG: pesoNetoG },
      ]);
    });

    // Limpiar campo de peso y preparar el siguiente ingreso manteniendo foco en el input de peso
    setTamizPesoInput('');
    setErrorMsg(null);

    // Avanzar automáticamente al siguiente tamiz inmediato en orden granulométrico estándar
    avanzarSiguienteTamiz(nombre, abertura);
    requestAnimationFrame(() => inputPesoRef.current?.focus());
  };

  // Ayudante: avanzar automáticamente siguiendo estrictamente los 18 botones rápidos visibles
  const avanzarSiguienteTamiz = (tamizActual: string, aberturaActualMm?: number) => {
    const idNormalizado = tamizActual === 'Fondo' ? 'Fondo (Charola)' : tamizActual;
    const idxBoton = BOTONES_RAPIDOS_TAMICES.findIndex((b) => b.id === idNormalizado);
    let siguiente: (typeof BOTONES_RAPIDOS_TAMICES)[number] | undefined;

    if (idxBoton !== -1) {
      if (idxBoton < BOTONES_RAPIDOS_TAMICES.length - 1) {
        siguiente = BOTONES_RAPIDOS_TAMICES[idxBoton + 1];
      }
    } else if (aberturaActualMm !== undefined && aberturaActualMm > 0) {
      siguiente = BOTONES_RAPIDOS_TAMICES.find((b) => b.aberturaMm < aberturaActualMm - 0.0001);
    }

    if (!siguiente) return;

    setTamizSeleccionado(siguiente.id);
    setTamizAberturaInput(siguiente.aberturaMm.toString());
    setEsTamizPersonalizado(false);
  };

  // Modificar peso retenido directamente en la tabla
  const actualizarPesoTamiz = (index: number, nuevoPesoStr: string) => {
    const val = parseFloat(nuevoPesoStr);
    setListaTamices((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], pesoRetenidoG: isNaN(val) ? 0 : val };
      return copy;
    });
  };

  // Eliminar un tamiz individual
  const eliminarTamiz = (index: number) => {
    setListaTamices((prev) => prev.filter((_, i) => i !== index));
  };

  // Vaciar toda la tabla
  const limpiarTabla = () => {
    setListaTamices([]);
    setResultado(null);
    setPesoBalanzaAnterior(0);
    setErrorMsg(null);
  };

  // Cargar presets de laboratorio
  const cargarPreset = (tipo: 'arena_c33' | 'grava_67') => {
    if (tipo === 'arena_c33') {
      setTipoArido('Arena');
      setPiInput('500');
      setFondoInput('8.5');
      setMuestraId('Arena Lavada C33');
      setListaTamices([
        { nombre: '3/8"', aberturaMm: 9.5, pesoRetenidoG: 0.0 },
        { nombre: 'N° 4', aberturaMm: 4.75, pesoRetenidoG: 12.0 },
        { nombre: 'N° 8', aberturaMm: 2.36, pesoRetenidoG: 65.0 },
        { nombre: 'N° 16', aberturaMm: 1.18, pesoRetenidoG: 120.0 },
        { nombre: 'N° 30', aberturaMm: 0.60, pesoRetenidoG: 140.0 },
        { nombre: 'N° 50', aberturaMm: 0.30, pesoRetenidoG: 88.0 },
        { nombre: 'N° 100', aberturaMm: 0.15, pesoRetenidoG: 48.0 },
        { nombre: 'N° 200', aberturaMm: 0.075, pesoRetenidoG: 18.0 },
      ]);
    } else {
      setTipoArido('Grava');
      setPiInput('2500');
      setFondoInput('35.0');
      setMuestraId('Grava Triturada N°67');
      setListaTamices([
        { nombre: '1"', aberturaMm: 25.0, pesoRetenidoG: 0.0 },
        { nombre: '3/4"', aberturaMm: 19.0, pesoRetenidoG: 240.0 },
        { nombre: '1/2"', aberturaMm: 12.5, pesoRetenidoG: 1250.0 },
        { nombre: '3/8"', aberturaMm: 9.5, pesoRetenidoG: 680.0 },
        { nombre: 'N° 4', aberturaMm: 4.75, pesoRetenidoG: 245.0 },
        { nombre: 'N° 8', aberturaMm: 2.36, pesoRetenidoG: 50.0 },
      ]);
    }
    setErrorMsg(null);
  };

  const limpiarFormulario = () => {
    setEditandoId(null);
    setMensajeEdicion(null);
    setPiInput('');
    setFondoInput('');
    setTamizPesoInput('');
    setPesoBalanzaAnterior(0);
    setEsTamizPersonalizado(false);
    setTamizSeleccionado('N° 4');
    setTamizAberturaInput('4.75');
    setListaTamices([]);
    setFotos([]);
    setResultado(null);
    setErrorMsg(null);
    setGuardadoExitosoMsg(null);
    setMuestraId(generarCodigoMuestra('GRAN'));
  };

  useAutoDateRefresh({
    codigoActual: muestraId,
    isEditing: Boolean(editandoId),
    onDayChanged: () => {
      limpiarBorradoresModulo('gran', ['elaboradorTipo', 'elaboradorPersonalizado']);
      limpiarFormulario();
    },
  });

  const cancelarEdicion = () => {
    limpiarFormulario();
  };

  // Función de cálculo
  const ejecutarCalculo = (guardarEnHistorial = false) => {
    const pi = parseFloat(piInput);
    const fondo = parseFloat(fondoInput) || 0.0;

    if (isNaN(pi) || pi <= 0) {
      if (guardarEnHistorial) setErrorMsg('Ingrese un peso inicial seco (Pi) válido mayor a cero.');
      return;
    }

    if (listaTamices.length === 0) {
      setResultado(null);
      if (guardarEnHistorial) setErrorMsg('Agregue al menos un tamiz a la tabla antes de guardar.');
      return;
    }

    const res = GranulometriaEngine.calcular(pi, listaTamices, fondo, tipoArido);
    if (res.ok) {
      setResultado(res.value);
      setErrorMsg(null);

      if (guardarEnHistorial) {
        const fechaNow = formatearFechaHoraDMY(new Date());
        const mfResumen =
          res.value.moduloFinura !== undefined ? ` | MF: ${res.value.moduloFinura.toFixed(2)}` : '';
        const itemData = {
          identificador: `${muestraId.trim() || 'GRAN'} • ${tipoArido}`,
          resumenPrincipal: `Rec: ${res.value.balance.porcentajeRecuperacion.toFixed(1)}% | Pérd: ${res.value.balance.porcentajePerdida.toFixed(1)}%${mfResumen}`,
          resumenSecundario: `${tipoArido} | Pi=${pi.toFixed(1)}g | Pr=${res.value.balance.pesoTotalRecuperado.toFixed(1)}g`,
          datosEntrada: {
            pi: piInput,
            fondo: fondoInput,
            muestraId,
            tipoArido,
            elaboradoPor,
            empresa: 'Hormiloja',
            listaTamices: GranulometriaEngine.deduplicarTamices(listaTamices),
          },
          resultado: res.value,
          fotos: fotos.length > 0 ? [...fotos] : undefined,
        };

        const esEdicion = Boolean(editandoId);
        let registroGuardado: HistoryItem<GranulometriaResult> | undefined;
        if (editandoId) {
          const actualizado = HistoryStorage.actualizarItem<GranulometriaResult>(
            'granulometria',
            editandoId,
            itemData
          );
          if (actualizado) {
            registroGuardado = HistoryStorage.obtenerHistorial<GranulometriaResult>('granulometria').find(
              (h) => h.id === editandoId
            );
          } else {
            registroGuardado = HistoryStorage.guardarItem<GranulometriaResult>('granulometria', itemData);
          }
        } else {
          registroGuardado = HistoryStorage.guardarItem<GranulometriaResult>('granulometria', itemData);
        }
        refrescarHistorial();

        // Respaldo automático en PDF descargado directamente con curva logarítmica
        void CivilLabExporter.exportarGranulometriaPdf(
          res.value,
          registroGuardado?.createdAt || registroGuardado?.fecha || fechaNow,
          muestraId.trim() || 'Muestra-01',
          fotos,
          elaboradoPor,
          'Hormiloja',
          registroGuardado?.modificaciones
        );

        // Limpiar inputs y estado de edición para dejar listo para nuevo ensayo
        setEditandoId(null);
        setMensajeEdicion(null);
        setPiInput('');
        setFondoInput('');
        setListaTamices((prev) => prev.map((t) => ({ ...t, pesoRetenidoG: 0 })));
        setFotos([]);
        setMuestraId(generarCodigoMuestra('GRAN'));

        setGuardadoExitosoMsg(
          esEdicion
            ? '¡Granulometría actualizada en historial y respaldada en PDF! Campos listos para nuevo ensayo.'
            : '¡Granulometría guardada y respaldada en PDF! Campos limpios y listos para nuevo ensayo.'
        );
        setTimeout(() => setGuardadoExitosoMsg(null), 4000);
      }
    } else {
      if (guardarEnHistorial) setErrorMsg(res.error);
    }
  };

  // Ajustar Pi automáticamente con la suma de tamices + fondo
  const fijarPiConSumaRecuperada = () => {
    const sumaTamices = listaTamices.reduce((acc, t) => acc + t.pesoRetenidoG, 0);
    const fondo = parseFloat(fondoInput) || 0;
    const total = (sumaTamices + fondo).toFixed(2);
    setPiInput(total);
  };

  // Manejo de carga de historial (Edición con Lápiz)
  const cargarDesdeHistorial = (item: HistoryItem<GranulometriaResult>) => {
    setEditandoId(item.id);
    if (item.datosEntrada) {
      setPiInput(item.datosEntrada.pi ?? '5000');
      setFondoInput(item.datosEntrada.fondo ?? '0');
      const mId = item.datosEntrada.muestraId ?? item.identificador.split('•')[0].trim();
      setMuestraId(mId);
      const tipoGuardadoRaw =
        item.datosEntrada.tipoArido ||
        item.resultado?.tipoArido ||
        (String(mId).toLowerCase().includes('grava') ? 'Grava' : 'Arena');
      const tipoGuardado: TipoAridoGranulometria =
        tipoGuardadoRaw === 'Grava' ? 'Grava' : 'Arena';
      setTipoArido(tipoGuardado);

      if (item.datosEntrada.elaboradoPor) {
        if (item.datosEntrada.elaboradoPor === 'Ing. Juan F. Carrera') {
          setElaboradorTipo('Ing. Juan F. Carrera');
        } else {
          setElaboradorTipo('otro');
          setElaboradorPersonalizado(item.datosEntrada.elaboradoPor);
        }
      }
      if (Array.isArray(item.datosEntrada.listaTamices)) {
        setListaTamices(GranulometriaEngine.deduplicarTamices(item.datosEntrada.listaTamices));
      }
    }
    if (item.fotos) {
      setFotos(item.fotos);
    } else {
      setFotos([]);
    }
    setResultado(item.resultado);
    setErrorMsg(null);
    setMensajeEdicion(`Muestra ${item.identificador} cargada para edición. Al guardar se actualizará este registro.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarDeHistorial = (id: string) => {
    HistoryStorage.eliminarItem('granulometria', id);
    if (editandoId === id) {
      setEditandoId(null);
      setMensajeEdicion(null);
    }
    refrescarHistorial();
  };

  const vaciarHistorialModulo = () => {
    HistoryStorage.vaciarHistorial('granulometria');
    setEditandoId(null);
    setMensajeEdicion(null);
    refrescarHistorial();
  };

  // Sumas en vivo
  const sumaPesosTamices = listaTamices.reduce((acc, t) => acc + (t.pesoRetenidoG || 0), 0);
  const fondoNum = parseFloat(fondoInput) || 0;
  const pesoRecuperadoEnVivo = sumaPesosTamices + fondoNum;
  const piNum = parseFloat(piInput) || 0;
  const recuperacionEnVivo = piNum > 0 ? (pesoRecuperadoEnVivo / piNum) * 100 : 0;
  const perdidaEnVivo = piNum > 0 ? ((piNum - pesoRecuperadoEnVivo) / piNum) * 100 : 0;

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center shadow-xs">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Análisis Granulométrico (ASTM C136 / ACI)
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Captura tamiz por tamiz • Ordenamiento automático de mayor a menor abertura
            </p>
          </div>
        </div>

        {/* Presets rápidos */}
        <div className="flex items-center space-x-1.5 text-xs">
          <span className="text-[11px] text-slate-400 font-medium hidden sm:inline mr-1">
            Plantillas:
          </span>
          <button
            onClick={() => cargarPreset('arena_c33')}
            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium transition-colors"
            title="Cargar serie típica para árido fino (500 g)"
          >
            Arena C33
          </button>
          <button
            onClick={() => cargarPreset('grava_67')}
            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition-colors"
            title="Cargar grava N° 67 (2.5 kg)"
          >
            Grava N°67
          </button>
        </div>
      </div>

      {/* Banner de Edición si se cargó una muestra para corregir */}
      {mensajeEdicion && (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 flex items-center justify-between text-xs font-bold animate-in fade-in">
          <div className="flex items-center space-x-2">
            <Pencil className="w-4 h-4 text-amber-600 shrink-0" />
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

      {/* Selector de Responsable (Ing. Juan F. Carrera o personalizado) y Empresa Hormiloja */}
      <ResponsableEnsayoSelector
        elaboradorTipo={elaboradorTipo}
        setElaboradorTipo={setElaboradorTipo}
        elaboradorPersonalizado={elaboradorPersonalizado}
        setElaboradorPersonalizado={setElaboradorPersonalizado}
        empresa="Hormiloja"
      />

      {/* Parámetros de la muestra */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex justify-end">
          <LimpiarDatosButton onClick={limpiarFormulario} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Código de la Muestra
              </label>
              <button
                type="button"
                onClick={() => {
                  setMuestraId(generarCodigoMuestra('GRAN'));
                  setFotos([]);
                  setEditandoId(null);
                  setMensajeEdicion(null);
                }}
                className="text-[10px] text-teal-700 hover:text-teal-900 font-semibold flex items-center space-x-1 cursor-pointer"
                title="Generar nuevo código aleatorio"
              >
                <Dices className="w-3 h-3" />
                <span>Nuevo Código</span>
              </button>
            </div>
            <div className="relative">
              <input
                type="text"
                value={muestraId}
                onChange={(e) => setMuestraId(e.target.value)}
                placeholder="ej: GRAN-K4829"
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-teal-500 transition-all font-mono font-bold text-teal-950"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Peso inicial seco (Pi) [g] <span className="text-rose-500">*</span>
              </label>
              <button
                type="button"
                onClick={fijarPiConSumaRecuperada}
                className="text-[10px] text-teal-700 hover:text-teal-900 font-medium underline"
                title="Ajustar Pi al peso total recuperado en balanza"
              >
                = Σ Recuperado
              </button>
            </div>
            <div className="relative">
              <input
                type="number"
                step="any"
                value={piInput}
                onChange={(e) => setPiInput(e.target.value)}
                placeholder="ej: 5000"
                className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono font-bold text-slate-900"
              />
              <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-medium">
                g
              </span>
            </div>
            <span className="text-[10px] text-slate-400 mt-0.5 block">
              Masa seca inicial antes del tamizado
            </span>
          </div>
        </div>

        {/* Tipo de Árido (Habilita Módulo de Finura automático para Arena) */}
        <div className="pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Tipo de Árido Ensayado <span className="text-teal-700 font-normal">(Arena calcula Módulo de Finura)</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { val: 'Arena', label: 'Arena (agregado fino)' },
                { val: 'Grava', label: 'Grava (agregado grueso)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setTipoArido(opt.val)}
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  tipoArido === opt.val
                    ? 'bg-teal-700 text-white border-teal-800 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SECCIÓN CLAVE: INGRESO DATO POR DATO EN BALANZA */}
      <div className="bg-gradient-to-br from-teal-50/60 via-white to-emerald-50/40 rounded-xl border-2 border-teal-300/80 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-200/80 pb-3">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 rounded-lg bg-teal-600 text-white shadow-xs">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-teal-950 uppercase tracking-wide">
                Ingreso Dato por Dato • Procedimiento de Balanza
              </h3>
              <p className="text-[11px] text-teal-800">
                Escoge el tamiz en cualquier orden, coloca el peso y presiona Agregar. Se ordenará automáticamente por abertura descendente.
              </p>
            </div>
          </div>

          {/* Selector de modo de pesaje */}
          <div className="flex items-center space-x-1 bg-white p-1 rounded-lg border border-teal-200 text-xs">
            <button
              type="button"
              onClick={() => setModoPesaje('individual')}
              className={`px-2.5 py-1 rounded-md font-semibold text-[11px] transition-all ${
                modoPesaje === 'individual'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="El peso ingresado corresponde al retenido neto individual de cada tamiz"
            >
              Retenido Individual
            </button>
            <button
              type="button"
              onClick={() => setModoPesaje('acumulado')}
              className={`px-2.5 py-1 rounded-md font-semibold text-[11px] transition-all ${
                modoPesaje === 'acumulado'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Recipiente en balanza: se va agregando tamiz tras tamiz y el sistema calcula la diferencia"
            >
              Lectura Acumulada
            </button>
          </div>
        </div>

        {/* Chips rápidos de tamices comunes para selección instantánea en 1 clic */}
        <div>
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
            Selección Rápida de Tamiz:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {BOTONES_RAPIDOS_TAMICES.map((tamizBtn) => {
              const esFondoNom = tamizBtn.id === 'Fondo (Charola)';
              const isSelected = tamizSeleccionado === tamizBtn.id && !esTamizPersonalizado;
              return (
                <button
                  key={tamizBtn.id}
                  type="button"
                  onClick={() => handleSeleccionarTamiz(tamizBtn.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-teal-800 text-white shadow-xs scale-105'
                      : esFondoNom
                      ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold'
                      : 'bg-white hover:bg-teal-100/70 text-slate-700 border border-slate-200'
                  }`}
                >
                  {tamizBtn.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Formulario de captura rápida con Enter */}
        <form onSubmit={agregarTamizDatoPorDato} className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
          {/* Selector desplegable de toda la norma ASTM */}
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tamiz ASTM o Especial
            </label>
            <select
              value={esTamizPersonalizado ? '__custom__' : tamizSeleccionado}
              onChange={(e) => handleSeleccionarTamiz(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 font-semibold text-slate-900"
            >
              <optgroup label="Agregado Grueso (Grava / Piedra)">
                {CATALOGO_TAMICES_ASTM.filter((t) => t.tipo === 'grueso').map((t) => (
                  <option key={t.nombre} value={t.nombre}>
                    {t.nombre} ({t.aberturaMm} mm)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Agregado Fino (Arena / Limos)">
                {CATALOGO_TAMICES_ASTM.filter((t) => t.tipo === 'fino').map((t) => (
                  <option key={t.nombre} value={t.nombre}>
                    {t.nombre} ({t.aberturaMm} mm)
                  </option>
                ))}
              </optgroup>
              <optgroup label="Fondo de la Serie">
                <option value="Fondo (Charola)">🍽️ Fondo (Charola) - Material Pasante</option>
              </optgroup>
              <option value="__custom__">⚙️ Otro Tamiz Personalizado...</option>
            </select>
          </div>

          {/* Campo nombre personalizado si aplica */}
          {esTamizPersonalizado && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre
              </label>
              <input
                type="text"
                value={tamizSeleccionado}
                onChange={(e) => setTamizSeleccionado(e.target.value)}
                placeholder="ej: N° 12"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500"
              />
            </div>
          )}

          {/* Abertura en milímetros */}
          <div className={esTamizPersonalizado ? 'sm:col-span-2' : 'sm:col-span-3'}>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Abertura [mm]
            </label>
            <div className="relative">
              <input
                type="number"
                step="any"
                value={tamizAberturaInput}
                onChange={(e) => setTamizAberturaInput(e.target.value)}
                placeholder="4.75"
                className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-teal-500 font-mono font-medium"
              />
              <span className="absolute right-2.5 top-2 text-xs text-slate-400">mm</span>
            </div>
          </div>

          {/* Peso leído en la balanza */}
          <div className={esTamizPersonalizado ? 'sm:col-span-2' : 'sm:col-span-3'}>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {modoPesaje === 'acumulado' ? 'Lectura en Balanza [g]' : 'Peso Retenido [g]'}
            </label>
            <div className="relative">
              <input
                ref={inputPesoRef}
                type="number"
                step="any"
                value={tamizPesoInput}
                onChange={(e) => {
                  setTamizPesoInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="ej: 720"
                className="w-full pl-3 pr-8 py-2 text-sm bg-white border-2 border-teal-500 rounded-lg focus:ring-2 focus:ring-teal-600 font-mono font-bold text-slate-900"
              />
              <span className="absolute right-2.5 top-2 text-xs text-slate-400 font-medium">g</span>
            </div>
          </div>

          {/* Botón Agregar a la Tabla */}
          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              className="w-full py-2.5 px-3 bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs rounded-lg shadow-sm flex items-center justify-center space-x-1 transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar</span>
            </button>
          </div>
        </form>

        {modoPesaje === 'acumulado' && (
          <div className="text-[11px] text-teal-900 bg-teal-100/70 p-2 rounded-lg flex items-center justify-between">
            <span>
              Modo Acumulativo: La última lectura registrada en balanza fue <strong>{pesoBalanzaAnterior.toFixed(2)} g</strong>. Al ingresar el peso actual, el sistema calculará automáticamente el retenido neto individual.
            </span>
            <button
              type="button"
              onClick={() => setPesoBalanzaAnterior(0)}
              className="text-[10px] text-teal-800 hover:underline font-bold ml-2"
            >
              Reiniciar tara
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* TABLA PRINCIPAL ORDENADA DE MAYOR A MENOR ABERTURA (mm) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden space-y-0">
        <div className="px-4 py-3 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <ArrowDownUp className="w-4 h-4 text-teal-700" />
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Tabla Granulométrica ({listaTamices.length} tamices registrados)
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 font-semibold font-mono">
              Orden Descendente por Abertura (mm)
            </span>
          </div>

          <div className="flex items-center space-x-2 text-xs">
            {listaTamices.length > 0 && (
              <button
                type="button"
                onClick={limpiarTabla}
                className="text-xs text-rose-600 hover:text-rose-800 flex items-center space-x-1 p-1 rounded hover:bg-rose-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Vaciar tabla</span>
              </button>
            )}
          </div>
        </div>

        {listaTamices.length === 0 ? (
          <div className="py-10 text-center text-slate-400 space-y-2">
            <Layers className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-sm font-medium text-slate-600">
              No hay tamices en la tabla todavía.
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Utiliza el formulario superior para agregar tamices uno a uno (ej: N° 4, N° 30, 3&quot;), o carga una plantilla con los botones superiores.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 select-none">
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Tamiz</th>
                  <th className="py-2.5 px-3">Abertura [mm]</th>
                  <th className="py-2.5 px-3">Peso Retenido [g]</th>
                  <th className="py-2.5 px-3">% Ret. Ind.</th>
                  <th className="py-2.5 px-3">% Ret. Acum.</th>
                  <th className="py-2.5 px-3 text-emerald-800 font-bold">% Que Pasa</th>
                  <th className="py-2.5 px-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {/* Los datos procesados por GranulometriaEngine ya están ordenados y con porcentajes exactos */}
                {(resultado ? resultado.tamicesProcesados : listaTamices).map((t, idx) => {
                  const rInd = resultado
                    ? (t as any).porcentajeRetenidoInd
                    : piNum > 0
                    ? ((t.pesoRetenidoG || 0) / piNum) * 100
                    : null;
                  const rAcum = resultado ? (t as any).porcentajeRetenidoAcum : null;
                  const pasa = resultado ? (t as any).porcentajePasa : null;

                  return (
                    <tr key={`${t.nombre}-${t.aberturaMm}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-3 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                      <td className="py-2 px-3 font-bold text-slate-900">{t.nombre}</td>
                      <td className="py-2 px-3 text-slate-700 font-mono font-medium">
                        {t.aberturaMm.toFixed(3)}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          step="any"
                          value={t.pesoRetenidoG}
                          onChange={(e) => actualizarPesoTamiz(idx, e.target.value)}
                          className="w-24 px-2 py-1 text-xs bg-slate-50 border border-slate-300 rounded font-mono font-semibold focus:bg-white focus:ring-1 focus:ring-teal-500"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600">
                        {rInd !== null ? `${rInd.toFixed(2)} %` : '-'}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-600">
                        {rAcum !== null ? `${rAcum.toFixed(2)} %` : '-'}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-emerald-800 bg-emerald-50/40">
                        {pasa !== null ? `${pasa.toFixed(2)} %` : '-'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => eliminarTamiz(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                          title="Eliminar este tamiz"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {/* Fila de Fondo (Charola) */}
                <tr className="bg-slate-100/70 font-semibold border-t-2 border-slate-200">
                  <td className="py-2 px-3 text-slate-400 font-mono">•</td>
                  <td className="py-2 px-3 text-slate-900 font-bold">Fondo (Charola)</td>
                  <td className="py-2 px-3 text-slate-400 font-mono">-</td>
                  <td className="py-2 px-3 font-mono font-bold text-slate-900">
                    {fondoNum.toFixed(2)} g
                  </td>
                  <td className="py-2 px-3 text-slate-400 font-mono">-</td>
                  <td className="py-2 px-3 text-slate-400 font-mono">-</td>
                  <td className="py-2 px-3 text-slate-400 font-mono">-</td>
                  <td className="py-2 px-3 text-right text-[11px] text-slate-400">Base</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Resumen de Balance en Tiempo Real */}
        <div className="p-4 bg-slate-50 border-t border-slate-200">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <span className="text-slate-500 block text-[11px]">Total Recuperado (Pr)</span>
              <span className="text-base font-bold font-mono text-slate-900">
                {pesoRecuperadoEnVivo.toFixed(2)} g
              </span>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <span className="text-slate-500 block text-[11px]">Diferencia (Pi - Pr)</span>
              <span className="text-base font-bold font-mono text-slate-900">
                {(piNum - pesoRecuperadoEnVivo).toFixed(2)} g
              </span>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <span className="text-slate-500 block text-[11px]">% Recuperación</span>
              <span className="text-base font-bold font-mono text-teal-800">
                {recuperacionEnVivo.toFixed(2)} %
              </span>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200">
              <span className="text-slate-500 block text-[11px]">% Pérdida</span>
              <span
                className={`text-base font-bold font-mono ${
                  perdidaEnVivo > 0.30 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {perdidaEnVivo.toFixed(2)} %
              </span>
            </div>
          </div>

          {piNum > 0 && perdidaEnVivo > 0.30 && (
            <div className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>⚠️ Pérdida de masa &gt; 0.3% (Revisar balanza/tamizado según ASTM C136)</span>
            </div>
          )}

          {/* Registro Fotográfico del Ensayo Granulométrico (ANTES DE GUARDAR) */}
          <div className="mt-4 pt-3 border-t border-slate-200">
            <FotoCapturaCard
              titulo="Registro Fotográfico de Granulometría"
              subtitulo="Fotos de la muestra original, serie de tamizado, pesaje en balanza y fondo"
              categoriasSugeridas={[
                'Muestra Original / Tamizado',
                'Balanza / Pesaje',
                'Fondo (Charola)',
                'Curva Granulométrica',
                'Foto Adicional',
              ]}
              fotos={fotos}
              onChange={setFotos}
              colorTema="teal"
            />
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 space-y-2.5">
            <button
              type="button"
              onClick={() => ejecutarCalculo(true)}
              className="w-full py-4 px-6 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm uppercase tracking-wider rounded-xl shadow-xl hover:shadow-2xl hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center space-x-3 border-2 border-emerald-300 ring-4 ring-emerald-400/30 cursor-pointer"
            >
              <Save className="w-5 h-5 text-emerald-100" />
              <span>
                {editandoId
                  ? 'ACTUALIZAR GRANULOMETRÍA Y GENERAR PDF'
                  : 'CALCULAR GRANULOMETRÍA, GUARDAR Y RESPALDAR PDF'}
              </span>
            </button>

            {guardadoExitosoMsg && (
              <div className="p-3 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
                <span>{guardadoExitosoMsg}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tarjeta de Resultados Granulométricos + Módulo de Finura */}
      {resultado && (() => {
        const mfEval =
          resultado.moduloFinura !== undefined
            ? resultado.moduloFinuraEvaluacion || validarModuloFinuraAstmc33(resultado.moduloFinura)
            : null;
        const tieneAlertaPerdida =
          resultado.alertaPerdidaMasa ?? resultado.balance.porcentajePerdida > 0.30;

        return (
          <div
            className="rounded-xl p-5 border border-emerald-300/80 shadow-xs space-y-3"
            style={{ backgroundColor: '#E2F1E7' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-800" />
                <h3 className="font-bold text-base tracking-tight" style={{ color: '#1B4D3E' }}>
                  Resultados Granulométricos ({resultado.tipoArido || tipoArido})
                </h3>
              </div>
              <span className="bg-emerald-200/80 px-2.5 py-0.5 rounded font-mono text-xs font-bold text-emerald-950">
                {muestraId}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-emerald-950">
              <div className="bg-white/75 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">% Recuperación</span>
                <span className="text-base font-bold font-mono">
                  {resultado.balance.porcentajeRecuperacion.toFixed(2)} %
                </span>
              </div>
              <div className="bg-white/75 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">% Pérdida</span>
                <span
                  className={`text-base font-bold font-mono ${
                    tieneAlertaPerdida ? 'text-amber-700' : ''
                  }`}
                >
                  {resultado.balance.porcentajePerdida.toFixed(2)} %
                </span>
              </div>
              {resultado.moduloFinura !== undefined && mfEval ? (
                <div className="col-span-2 bg-white p-2.5 rounded-lg border-2 border-teal-500 shadow-2xs space-y-1">
                  <span className="text-teal-800 block text-[11px] font-bold uppercase tracking-wider">
                    Módulo de Finura (MF) • Arena ASTM C136
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xl font-black font-mono text-teal-900">
                      {resultado.moduloFinura.toFixed(2)}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                        mfEval.estado === 'cumple'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-amber-50 text-amber-800 border-amber-300'
                      }`}
                    >
                      {mfEval.mensajeUi}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="bg-white/75 p-2.5 rounded-lg">
                    <span className="text-emerald-800 block text-[11px]">Peso Recuperado</span>
                    <span className="text-base font-bold font-mono">
                      {resultado.balance.pesoTotalRecuperado.toFixed(1)} g
                    </span>
                  </div>
                  <div className="bg-white/75 p-2.5 rounded-lg">
                    <span className="text-emerald-800 block text-[11px]">D60 / D10</span>
                    <span className="text-sm font-bold font-mono">
                      {resultado.d60 && resultado.d10
                        ? `${resultado.d60.toFixed(2)} / ${resultado.d10.toFixed(2)} mm`
                        : 'N/A'}
                    </span>
                  </div>
                </>
              )}
            </div>

            {tieneAlertaPerdida && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>⚠️ Pérdida de masa &gt; 0.3% (Revisar balanza/tamizado según ASTM C136)</span>
              </div>
            )}
          </div>
        );
      })()}

      {/* Gráfico Semilogarítmico (Curva Granulométrica) */}
      {resultado && (
        <GranulometriaChart
          tamices={resultado.tamicesProcesados}
          d10={resultado.d10}
          d30={resultado.d30}
          d60={resultado.d60}
        />
      )}

      {/* Detalle Matemático SSOT */}
      {resultado && <DetalleCalculoCard detalleText={resultado.detalleCalculo} />}

      {/* Historial de Ensayos Granulométricos en localStorage */}
      <HistorialCalculosCard<GranulometriaResult>
        moduloNombre="Análisis Granulométrico"
        items={historial}
        onCargar={cargarDesdeHistorial}
        onEliminar={eliminarDeHistorial}
        onVaciar={vaciarHistorialModulo}
        onExportarPdf={async (item) =>
          await CivilLabExporter.exportarGranulometriaPdf(
            item.resultado,
            item.createdAt || item.fecha,
            item.datosEntrada?.muestraId || item.identificador,
            item.fotos,
            item.datosEntrada?.elaboradoPor || 'Ing. Juan F. Carrera',
            'Hormiloja',
            item.modificaciones
          )
        }
        onExportarCsv={(item) =>
          CivilLabExporter.exportarGranulometriaCsv(
            item.resultado,
            `Granulometria_${item.datosEntrada?.muestraId || 'Historial'}`,
            item.datosEntrada?.elaboradoPor || 'Ing. Juan F. Carrera',
            'Hormiloja',
            item.createdAt || item.fecha,
            item.modificaciones
          )
        }
        badgeColorClass="bg-teal-100 text-teal-800 border-teal-200"
      />
    </div>
  );
};
