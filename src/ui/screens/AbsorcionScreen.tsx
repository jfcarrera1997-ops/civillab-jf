import React, { useState, useEffect, useMemo } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import { useAutoDateRefresh } from '../hooks/useAutoDateRefresh';
import {
  AbsorcionEngine,
  AbsorcionResult,
  TipoAgregadoAbsorcion,
} from '../../core/math/AbsorcionEngine';
import { CivilLabExporter } from '../../core/export/CivilLabExporter';
import { HistoryStorage, HistoryItem } from '../../core/storage/HistoryStorage';
import { generarCodigoMuestra, limpiarBorradoresModulo } from '../../core/utils/codeGenerator';
import { formatearFechaHoraDMY } from '../../core/utils/dateFormatter';
import { DetalleCalculoCard } from '../components/DetalleCalculoCard';
import { HistorialCalculosCard } from '../components/HistorialCalculosCard';
import { LimpiarDatosButton } from '../components/LimpiarDatosButton';
import {
  Droplets,
  Scale,
  CheckCircle2,
  AlertTriangle,
  Dices,
  Save,
  Pencil,
  X,
} from 'lucide-react';

export const AbsorcionScreen: React.FC = () => {
  const [codigoEnsayo, setCodigoEnsayo] = useDraftState<string>('abs:codigoEnsayo', () =>
    generarCodigoMuestra('ABS')
  );
  const [tipoAgregado, setTipoAgregado] = useDraftState<TipoAgregadoAbsorcion>(
    'abs:tipoAgregado',
    'Arena'
  );
  const [pesoSssInput, setPesoSssInput] = useDraftState<string>('abs:pesoSssInput', '');
  const [pesoSecoInput, setPesoSecoInput] = useDraftState<string>('abs:pesoSecoInput', '');
  const [editandoId, setEditandoId] = useDraftState<string | null>('abs:editandoId', null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardadoExitosoMsg, setGuardadoExitosoMsg] = useState<string | null>(null);
  const [mensajeEdicion, setMensajeEdicion] = useState<string | null>(null);
  const [historial, setHistorial] = useState<HistoryItem<AbsorcionResult>[]>([]);
  const [ultimoEnsayoGuardado, setUltimoEnsayoGuardado] = useState<{
    result: AbsorcionResult;
    fechaHora: string;
    codigoEnsayo: string;
  } | null>(null);

  useEffect(() => {
    setHistorial(HistoryStorage.obtenerHistorial<AbsorcionResult>('absorcion'));
  }, []);

  const refrescarHistorial = () => {
    setHistorial(HistoryStorage.obtenerHistorial<AbsorcionResult>('absorcion'));
  };

  // Cálculo automático en tiempo real cuando ambos pesos están ingresados
  const calculoEnVivo = useMemo(() => {
    if (!pesoSssInput.trim() && !pesoSecoInput.trim()) {
      return { result: null as AbsorcionResult | null, validationError: null as string | null };
    }
    if (!pesoSssInput.trim() || !pesoSecoInput.trim()) {
      const sss = parseFloat(pesoSssInput);
      const seco = parseFloat(pesoSecoInput);
      if (pesoSssInput.trim() && (isNaN(sss) || sss <= 0)) {
        return {
          result: null,
          validationError:
            'El Peso de la muestra saturada superficialmente seca (SSS) debe ser mayor a cero (g).',
        };
      }
      if (pesoSecoInput.trim() && (isNaN(seco) || seco <= 0)) {
        return {
          result: null,
          validationError: 'El Peso de la muestra seca en horno debe ser mayor a cero (g).',
        };
      }
      return { result: null, validationError: null };
    }

    const pesoSssG = parseFloat(pesoSssInput);
    const pesoSecoG = parseFloat(pesoSecoInput);

    const calc = AbsorcionEngine.calcular({
      tipoAgregado,
      pesoSssG,
      pesoSecoG,
    });

    if (calc.ok) {
      return { result: calc.value, validationError: null };
    }
    return { result: null, validationError: calc.error };
  }, [tipoAgregado, pesoSssInput, pesoSecoInput]);

  const resultadoVisible = calculoEnVivo.result ?? ultimoEnsayoGuardado?.result ?? null;
  const codigoVisible = calculoEnVivo.result
    ? codigoEnsayo.trim() || 'ABS-01'
    : ultimoEnsayoGuardado?.codigoEnsayo || codigoEnsayo.trim() || 'ABS-01';
  const fechaVisible = calculoEnVivo.result
    ? formatearFechaHoraDMY(new Date())
    : ultimoEnsayoGuardado?.fechaHora || formatearFechaHoraDMY(new Date());

  const cargarPreset = (tipo: TipoAgregadoAbsorcion) => {
    setTipoAgregado(tipo);
    setEditandoId(null);
    setMensajeEdicion(null);
    setErrorMsg(null);
    if (tipo === 'Arena') {
      setPesoSssInput('500.00');
      setPesoSecoInput('492.50');
    } else {
      setPesoSssInput('2000.00');
      setPesoSecoInput('1978.40');
    }
  };

  const nuevoCodigo = () => {
    setCodigoEnsayo(generarCodigoMuestra('ABS'));
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  const limpiarFormulario = () => {
    setEditandoId(null);
    setMensajeEdicion(null);
    setPesoSssInput('');
    setPesoSecoInput('');
    setErrorMsg(null);
    setGuardadoExitosoMsg(null);
    setUltimoEnsayoGuardado(null);
    setCodigoEnsayo(generarCodigoMuestra('ABS'));
  };

  useAutoDateRefresh({
    codigoActual: codigoEnsayo,
    isEditing: Boolean(editandoId),
    onDayChanged: () => {
      limpiarBorradoresModulo('abs', ['elaboradorTipo', 'elaboradorPersonalizado']);
      limpiarFormulario();
    },
  });

  const cancelarEdicion = () => {
    limpiarFormulario();
  };

  const guardarEnsayo = () => {
    if (!pesoSssInput.trim() || !pesoSecoInput.trim()) {
      setErrorMsg(
        'Debe ingresar ambos pesos (Peso SSS y Peso seco en horno) en gramos antes de guardar.'
      );
      return;
    }

    const pesoSssG = parseFloat(pesoSssInput);
    const pesoSecoG = parseFloat(pesoSecoInput);

    const calc = AbsorcionEngine.calcular({
      tipoAgregado,
      pesoSssG,
      pesoSecoG,
    });

    if (!calc.ok) {
      setErrorMsg(calc.error);
      return;
    }

    const fechaExacta = formatearFechaHoraDMY(new Date());
    const codActual = codigoEnsayo.trim() || generarCodigoMuestra('ABS');
    const res = calc.value;

    const registroPrevio = editandoId
      ? HistoryStorage.obtenerHistorial<AbsorcionResult>('absorcion').find((h) => h.id === editandoId)
      : undefined;
    const fechaOriginalDato = registroPrevio?.datosEntrada?.fechaHoraExacta || registroPrevio?.fecha || fechaExacta;

    const itemData = {
      identificador: `${codActual} • ${res.tipoAgregadoLabel}`,
      resumenPrincipal: `Absorción: ${res.absorcionPct.toFixed(2)} % (${res.normaAplicable})`,
      resumenSecundario: `${res.tipoAgregadoLabel} | SSS=${res.pesoSssG.toFixed(2)} g | Seco=${res.pesoSecoG.toFixed(2)} g | Dif=${res.diferenciaMasaG.toFixed(2)} g`,
      datosEntrada: {
        codigoEnsayo: codActual,
        tipoAgregado: res.tipoAgregado,
        pesoSssG: pesoSssInput,
        pesoSecoG: pesoSecoInput,
        fechaHoraExacta: fechaOriginalDato,
      },
      resultado: res,
    };

    let fueActualizacion = false;
    let registroGuardado: HistoryItem<AbsorcionResult> | undefined;
    if (editandoId) {
      const actualizado = HistoryStorage.actualizarItem<AbsorcionResult>(
        'absorcion',
        editandoId,
        itemData
      );
      if (actualizado) {
        fueActualizacion = true;
        registroGuardado = HistoryStorage.obtenerHistorial<AbsorcionResult>('absorcion').find(
          (h) => h.id === editandoId
        );
      } else {
        registroGuardado = HistoryStorage.guardarItem<AbsorcionResult>('absorcion', itemData);
      }
    } else {
      registroGuardado = HistoryStorage.guardarItem<AbsorcionResult>('absorcion', itemData);
    }

    refrescarHistorial();

    const fechaParaReporte = registroGuardado?.createdAt || registroGuardado?.fecha || fechaExacta;
    // Generar automáticamente el PDF técnico y abrir el menú nativo de Compartir (Android Capacitor / Web)
    CivilLabExporter.exportarAbsorcionPdf(
      res,
      fechaParaReporte,
      codActual,
      registroGuardado?.modificaciones
    );

    setUltimoEnsayoGuardado({
      result: res,
      fechaHora: formatearFechaHoraDMY(fechaParaReporte),
      codigoEnsayo: codActual,
    });

    setErrorMsg(null);
    setEditandoId(null);
    setMensajeEdicion(null);
    setPesoSssInput('');
    setPesoSecoInput('');
    setCodigoEnsayo(generarCodigoMuestra('ABS'));

    setGuardadoExitosoMsg(
      fueActualizacion
        ? `¡Ensayo de absorción (${res.tipoAgregado}) actualizado en historial y respaldado en PDF!`
        : `¡Ensayo de absorción (${res.tipoAgregado}) guardado en historial y respaldado en PDF!`
    );
    setTimeout(() => setGuardadoExitosoMsg(null), 4000);
  };

  const cargarDesdeHistorial = (item: HistoryItem<AbsorcionResult>) => {
    setEditandoId(item.id);
    if (item.datosEntrada) {
      const tipoRec: TipoAgregadoAbsorcion =
        item.datosEntrada.tipoAgregado === 'Grava' || item.resultado?.tipoAgregado === 'Grava'
          ? 'Grava'
          : 'Arena';
      setTipoAgregado(tipoRec);
      setCodigoEnsayo(
        item.datosEntrada.codigoEnsayo ?? item.identificador.split('•')[0].trim()
      );
      setPesoSssInput(
        item.datosEntrada.pesoSssG !== undefined
          ? String(item.datosEntrada.pesoSssG)
          : item.resultado?.pesoSssG !== undefined
          ? String(item.resultado.pesoSssG)
          : ''
      );
      setPesoSecoInput(
        item.datosEntrada.pesoSecoG !== undefined
          ? String(item.datosEntrada.pesoSecoG)
          : item.resultado?.pesoSecoG !== undefined
          ? String(item.resultado.pesoSecoG)
          : ''
      );
    }
    setErrorMsg(null);
    setMensajeEdicion(
      `Editando ensayo ${item.identificador}. Modifica los valores y presiona Actualizar para sobrescribir este registro.`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarDeHistorial = (id: string) => {
    HistoryStorage.eliminarItem('absorcion', id);
    if (editandoId === id) {
      setEditandoId(null);
      setMensajeEdicion(null);
    }
    refrescarHistorial();
  };

  const vaciarHistorialModulo = () => {
    HistoryStorage.vaciarHistorial('absorcion');
    setEditandoId(null);
    setMensajeEdicion(null);
    refrescarHistorial();
  };

  const normaActual = tipoAgregado === 'Arena' ? 'ASTM C128' : 'ASTM C127';
  const avisoError = errorMsg || calculoEnVivo.validationError;

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header (Referencia visual de Granulometría) */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center shadow-xs">
            <Droplets className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Absorción de Agregados (ASTM C128 / ASTM C127)
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              Ensayo de Laboratorio • Determinación del Porcentaje de Absorción
            </p>
          </div>
        </div>

        {/* Plantillas rápidas de laboratorio */}
        <div className="flex items-center space-x-1.5 text-xs">
          <span className="text-[11px] text-slate-400 font-medium hidden sm:inline mr-1">
            Plantillas:
          </span>
          <button
            type="button"
            onClick={() => cargarPreset('Arena')}
            className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-medium transition-colors cursor-pointer"
            title="Cargar ejemplo estándar de Arena (ASTM C128)"
          >
            Arena (C128)
          </button>
          <button
            type="button"
            onClick={() => cargarPreset('Grava')}
            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-medium transition-colors cursor-pointer"
            title="Cargar ejemplo estándar de Grava (ASTM C127)"
          >
            Grava (C127)
          </button>
        </div>
      </div>

      {/* Banner de Edición si se cargó un registro desde el historial */}
      {mensajeEdicion && (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 flex flex-wrap items-center justify-between gap-2 text-xs font-bold animate-in fade-in">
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

      {/* Botón superior Limpiar / Borrar datos */}
      <div className="flex justify-end">
        <LimpiarDatosButton onClick={limpiarFormulario} />
      </div>

      {/* 1. SELECCIÓN DEL MATERIAL Y CÓDIGO DE ENSAYO */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
              1. Selección del Material
            </span>
            <p className="text-[11px] text-slate-500">
              Selecciona el tipo de agregado para aplicar automáticamente la norma correspondiente.
            </p>
          </div>

          <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
            <span className="text-[11px] text-slate-500 font-medium">Ensayo:</span>
            <input
              type="text"
              value={codigoEnsayo}
              onChange={(e) => setCodigoEnsayo(e.target.value)}
              className="w-28 bg-transparent text-xs font-mono font-bold text-teal-950 focus:outline-hidden"
            />
            <button
              type="button"
              onClick={nuevoCodigo}
              className="p-1 text-slate-400 hover:text-teal-700 hover:bg-slate-200 rounded transition-colors cursor-pointer"
              title="Generar nuevo código"
            >
              <Dices className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setTipoAgregado('Arena');
              setErrorMsg(null);
            }}
            className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
              tipoAgregado === 'Arena'
                ? 'bg-teal-700 text-white border-teal-800 shadow-sm'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div>
              <span className="text-sm font-bold block">Arena (agregado fino)</span>
              <span
                className={`text-[11px] ${
                  tipoAgregado === 'Arena' ? 'text-teal-100' : 'text-slate-500'
                }`}
              >
                Norma aplicable: ASTM C128
              </span>
            </div>
            <span
              className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md ${
                tipoAgregado === 'Arena'
                  ? 'bg-teal-900 text-teal-100'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              ASTM C128
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTipoAgregado('Grava');
              setErrorMsg(null);
            }}
            className={`p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer flex items-center justify-between ${
              tipoAgregado === 'Grava'
                ? 'bg-teal-700 text-white border-teal-800 shadow-sm'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div>
              <span className="text-sm font-bold block">Grava (agregado grueso)</span>
              <span
                className={`text-[11px] ${
                  tipoAgregado === 'Grava' ? 'text-teal-100' : 'text-slate-500'
                }`}
              >
                Norma aplicable: ASTM C127
              </span>
            </div>
            <span
              className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-md ${
                tipoAgregado === 'Grava'
                  ? 'bg-teal-900 text-teal-100'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              ASTM C127
            </span>
          </button>
        </div>
      </div>

      {/* 2. CAPTURA DE PESOS EN BALANZA (SOLO 2 CAMPOS EN GRAMOS) */}
      <div className="bg-gradient-to-br from-teal-50/60 via-white to-emerald-50/40 rounded-xl border-2 border-teal-300/80 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-200/80 pb-3">
          <div className="flex items-center space-x-2">
            <div className="p-1.5 rounded-lg bg-teal-600 text-white shadow-xs">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-teal-950 uppercase tracking-wide">
                2. Pesos de la Muestra en Laboratorio ({normaActual})
              </h2>
              <p className="text-[11px] text-teal-800">
                Ingresa únicamente el peso SSS y el peso seco en horno en gramos (g). El cálculo se actualiza en tiempo real.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-teal-100 text-teal-900 border border-teal-200">
            {tipoAgregado === 'Arena' ? 'Arena • ASTM C128' : 'Grava • ASTM C127'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Peso de la muestra saturada superficialmente seca (SSS) (g){' '}
              <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="number"
                step="any"
                min="0"
                value={pesoSssInput}
                onChange={(e) => {
                  setPesoSssInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="ej: 500.00"
                className="w-full pl-3.5 pr-9 py-2.5 text-sm bg-white border-2 border-teal-500 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-teal-600 font-mono font-bold text-slate-900"
              />
              <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono font-semibold">
                g
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Peso de la muestra seca en horno (g) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="number"
                step="any"
                min="0"
                value={pesoSecoInput}
                onChange={(e) => {
                  setPesoSecoInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="ej: 492.50"
                className="w-full pl-3.5 pr-9 py-2.5 text-sm bg-white border-2 border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-teal-500 font-mono font-bold text-slate-900"
              />
              <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono font-semibold">
                g
              </span>
            </div>
          </div>
        </div>

        {/* Resumen rápido en vivo */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
          <div className="bg-white p-3 rounded-lg border border-slate-200">
            <span className="text-slate-500 block text-[11px]">Diferencia de masa (g)</span>
            <span className="text-base font-bold font-mono text-slate-900">
              {calculoEnVivo.result
                ? `${calculoEnVivo.result.diferenciaMasaG.toFixed(2)} g`
                : '0.00 g'}
            </span>
          </div>

          <div className="bg-white p-3 rounded-lg border-2 border-teal-500">
            <span className="text-teal-800 block text-[11px] font-bold uppercase tracking-wider">
              Absorción (%)
            </span>
            <span className="text-xl font-black font-mono text-teal-900">
              {calculoEnVivo.result
                ? `${calculoEnVivo.result.absorcionPct.toFixed(2)} %`
                : '0.00 %'}
            </span>
          </div>

          <div className="bg-white p-3 rounded-lg border border-slate-200">
            <span className="text-slate-500 block text-[11px]">Norma Aplicable</span>
            <span className="text-base font-bold font-mono text-slate-800">
              {normaActual}
            </span>
          </div>
        </div>

        {avisoError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{avisoError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={guardarEnsayo}
          className="w-full py-4 px-6 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm uppercase tracking-wider rounded-xl shadow-xl hover:shadow-2xl hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center space-x-3 border-2 border-emerald-300 ring-4 ring-emerald-400/30 cursor-pointer"
        >
          <Save className="w-5 h-5 text-emerald-100" />
          <span>
            {editandoId
              ? 'ACTUALIZAR Y COMPARTIR INFORME'
              : 'GUARDAR Y COMPARTIR INFORME'}
          </span>
        </button>

        {guardadoExitosoMsg && (
          <div className="p-3 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
            <span>{guardadoExitosoMsg}</span>
          </div>
        )}
      </div>

      {/* TARJETA DE RESULTADOS Y EXPORTACIÓN PDF / EXCEL (SOLO LABORATORIO) */}
      {resultadoVisible && (
        <div className="space-y-4">
          <div
            className="rounded-xl p-5 border border-emerald-300/80 shadow-xs space-y-4"
            style={{ backgroundColor: '#E2F1E7' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-800" />
                <div>
                  <h3 className="font-bold text-base tracking-tight" style={{ color: '#1B4D3E' }}>
                    DETERMINACIÓN DEL PORCENTAJE DE ABSORCIÓN
                  </h3>
                  <p className="text-xs text-emerald-900 font-medium">
                    {resultadoVisible.tipoAgregadoLabel} • {resultadoVisible.normaAplicable} • {fechaVisible}
                  </p>
                </div>
              </div>
              <span className="bg-emerald-200/80 px-2.5 py-0.5 rounded font-mono text-xs font-bold text-emerald-950">
                {codigoVisible}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-emerald-950">
              <div className="bg-white/80 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">Peso SSS</span>
                <span className="text-base font-bold font-mono">
                  {resultadoVisible.pesoSssG.toFixed(2)} g
                </span>
              </div>
              <div className="bg-white/80 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">Peso Seco en Horno</span>
                <span className="text-base font-bold font-mono">
                  {resultadoVisible.pesoSecoG.toFixed(2)} g
                </span>
              </div>
              <div className="bg-white/80 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">Diferencia de masa</span>
                <span className="text-base font-bold font-mono">
                  {resultadoVisible.diferenciaMasaG.toFixed(2)} g
                </span>
              </div>
              <div className="bg-white p-2.5 rounded-lg border-2 border-teal-600 shadow-2xs">
                <span className="text-teal-800 block text-[11px] font-bold uppercase tracking-wider">
                  Absorción (%)
                </span>
                <span className="text-xl font-black font-mono text-teal-900">
                  {resultadoVisible.absorcionPct.toFixed(2)} %
                </span>
              </div>
            </div>
          </div>

          <DetalleCalculoCard detalleText={resultadoVisible.detalleCalculo} />
        </div>
      )}

      {/* HISTORIAL DE ENSAYOS EN LOCALSTORAGE */}
      <HistorialCalculosCard<AbsorcionResult>
        moduloNombre="Absorción de Agregados"
        items={historial}
        onCargar={cargarDesdeHistorial}
        onEliminar={eliminarDeHistorial}
        onVaciar={vaciarHistorialModulo}
        onExportarPdf={(item) =>
          CivilLabExporter.exportarAbsorcionPdf(
            item.resultado,
            item.createdAt || item.datosEntrada?.fechaHoraExacta || item.fecha,
            item.datosEntrada?.codigoEnsayo || item.identificador.split('•')[0].trim(),
            item.modificaciones
          )
        }
        onExportarCsv={(item) =>
          CivilLabExporter.exportarAbsorcionCsv(
            item.resultado,
            item.createdAt || item.datosEntrada?.fechaHoraExacta || item.fecha,
            item.datosEntrada?.codigoEnsayo || item.identificador.split('•')[0].trim(),
            item.modificaciones
          )
        }
        badgeColorClass="bg-teal-100 text-teal-800 border-teal-200"
      />
    </div>
  );
};
