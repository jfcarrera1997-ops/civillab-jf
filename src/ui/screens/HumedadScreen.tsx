import React, { useState, useEffect } from 'react';
import { useDraftState } from '../hooks/useDraftState';
import { useAutoDateRefresh } from '../hooks/useAutoDateRefresh';
import { HumedadEngine, HumedadResult } from '../../core/math/HumedadEngine';
import { CivilLabExporter } from '../../core/export/CivilLabExporter';
import { HistoryStorage, HistoryItem, FotoRegistro } from '../../core/storage/HistoryStorage';
import { generarCodigoMuestra, limpiarBorradoresModulo } from '../../core/utils/codeGenerator';
import { DetalleCalculoCard } from '../components/DetalleCalculoCard';
import { HistorialCalculosCard } from '../components/HistorialCalculosCard';
import { FotoCapturaCard } from '../components/FotoCapturaCard';
import { ResponsableEnsayoSelector } from '../components/ResponsableEnsayoSelector';
import { LimpiarDatosButton } from '../components/LimpiarDatosButton';
import { formatearFechaHoraDMY } from '../../core/utils/dateFormatter';
import {
  Droplet,
  CheckCircle2,
  Dices,
  Save,
  Pencil,
  X,
  Warehouse,
  CloudSun,
} from 'lucide-react';

const STORAGE_KEY_AGREGADOS_LAB = 'civillab_dosif_agregados_lab_v2';
const ABSORCION_LAB_DEFAULT = {
  Arena: '1.01',
  Grava: '0.82',
} as const;
const ACOPIO_PROCEDENCIA_RAPIDA = 'Hormiloja - Petminsur';
const CONDICIONES_CLIMATICAS_RAPIDAS = [
  'Soleado',
  'Nublado',
  'Llovizna',
  'Lluvia fuerte',
  'Parcialmente nublado',
] as const;

function obtenerAbsorcionLabDosificacion(tipo: 'Arena' | 'Grava'): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AGREGADOS_LAB);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        absorcionArenaPct?: string;
        absorcionGravaPct?: string;
      };
      if (tipo === 'Arena' && parsed.absorcionArenaPct && parsed.absorcionArenaPct.trim() !== '') {
        return parsed.absorcionArenaPct;
      }
      if (tipo === 'Grava' && parsed.absorcionGravaPct && parsed.absorcionGravaPct.trim() !== '') {
        return parsed.absorcionGravaPct;
      }
    }
  } catch {
    // ignore
  }
  return ABSORCION_LAB_DEFAULT[tipo];
}

export const HumedadScreen: React.FC = () => {
  // Código aleatorio automático con fecha al final
  const [codigoMuestra, setCodigoMuestra] = useDraftState<string>('humedad:codigoMuestra', () => generarCodigoMuestra('HUM'));
  // Selector directo entre Arena y Grava
  const [tipoArido, setTipoArido] = useDraftState<'Arena' | 'Grava'>('humedad:tipoArido', 'Arena');
  // Campos operativos de planta (siempre vacíos por defecto)
  const [acopioProcedencia, setAcopioProcedencia] = useDraftState<string>('humedad:acopioProcedencia_v4', '');
  const [condicionClimatica, setCondicionClimatica] = useDraftState<string>('humedad:condicionClimatica_v2', '');
  const [absorcionRefInput, setAbsorcionRefInput] = useDraftState<string>(
    'humedad:absorcionRefInput',
    () => obtenerAbsorcionLabDosificacion('Arena')
  );
  const [phInput, setPhInput] = useDraftState<string>('humedad:phInput', '');
  const [psInput, setPsInput] = useDraftState<string>('humedad:psInput', '');

  // Responsable y Empresa Hormiloja
  const [elaboradorTipo, setElaboradorTipo] = useDraftState<'Ing. Juan F. Carrera' | 'otro'>('humedad:elaboradorTipo', 'Ing. Juan F. Carrera');
  const [elaboradorPersonalizado, setElaboradorPersonalizado] = useDraftState<string>('humedad:elaboradorPersonalizado', '');

  const [resultado, setResultado] = useState<HumedadResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fechaRegistro, setFechaRegistro] = useState<string>('');
  const [guardadoExitosoMsg, setGuardadoExitosoMsg] = useState<string | null>(null);
  const [mensajeEdicion, setMensajeEdicion] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useDraftState<string | null>('humedad:editandoId', null);
  const [historial, setHistorial] = useState<HistoryItem<HumedadResult>[]>([]);

  // Registro fotográfico: foto muestra húmeda, muestra seca en horno, balanza, etc.
  const [fotos, setFotos] = useDraftState<FotoRegistro[]>('humedad:fotos', []);

  const elaboradoPor =
    elaboradorTipo === 'otro'
      ? (elaboradorPersonalizado.trim() || 'Ing. Juan F. Carrera')
      : 'Ing. Juan F. Carrera';

  useEffect(() => {
    try {
      [
        'civillab_draft_v1:humedad:acopioProcedencia',
        'civillab_draft_v1:humedad:acopioProcedencia_v2',
        'civillab_draft_v1:humedad:acopioProcedencia_v3',
        'civillab_draft_v1:humedad:condicionClimatica',
      ].forEach((legacyKey) => window.localStorage.removeItem(legacyKey));
    } catch {
      // ignore
    }
    setHistorial(HistoryStorage.obtenerHistorial<HumedadResult>('humedad'));
  }, []);

  useEffect(() => {
    if (!editandoId) {
      setAbsorcionRefInput(obtenerAbsorcionLabDosificacion(tipoArido));
    }
  }, [tipoArido, editandoId]);

  useEffect(() => {
    const syncLabAbsorcion = () => {
      if (!editandoId) {
        setAbsorcionRefInput(obtenerAbsorcionLabDosificacion(tipoArido));
      }
    };
    window.addEventListener('civillab_lab_updated', syncLabAbsorcion);
    window.addEventListener('storage', syncLabAbsorcion);
    return () => {
      window.removeEventListener('civillab_lab_updated', syncLabAbsorcion);
      window.removeEventListener('storage', syncLabAbsorcion);
    };
  }, [tipoArido, editandoId]);

  const refrescarHistorial = () => {
    setHistorial(HistoryStorage.obtenerHistorial<HumedadResult>('humedad'));
  };

  const nuevoCodigoAleatorio = () => {
    setCodigoMuestra(generarCodigoMuestra('HUM'));
    setFotos([]);
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  const limpiarFormulario = () => {
    setEditandoId(null);
    setMensajeEdicion(null);
    setAcopioProcedencia('');
    setCondicionClimatica('');
    setTipoArido('Arena');
    setAbsorcionRefInput(obtenerAbsorcionLabDosificacion('Arena'));
    setPhInput('');
    setPsInput('');
    setFotos([]);
    setResultado(null);
    setErrorMsg(null);
    setGuardadoExitosoMsg(null);
    setCodigoMuestra(generarCodigoMuestra('HUM'));
  };

  useAutoDateRefresh({
    codigoActual: codigoMuestra,
    isEditing: Boolean(editandoId),
    onDayChanged: () => {
      limpiarBorradoresModulo('humedad', ['elaboradorTipo', 'elaboradorPersonalizado']);
      limpiarFormulario();
    },
  });

  const cancelarEdicion = () => {
    limpiarFormulario();
  };

  const calcular = (guardar = true) => {
    const ph = parseFloat(phInput);
    const ps = parseFloat(psInput);
    const absRef = absorcionRefInput.trim() !== '' ? parseFloat(absorcionRefInput) : undefined;

    if (isNaN(ph) || isNaN(ps)) {
      setErrorMsg('Ingrese valores numéricos válidos para peso húmedo y seco del árido.');
      setResultado(null);
      return;
    }
    if (absRef !== undefined && (isNaN(absRef) || absRef < 0)) {
      setErrorMsg('La absorción de referencia (%) debe ser un valor válido mayor o igual a 0.');
      setResultado(null);
      return;
    }

    const res = HumedadEngine.calcular({
      pesoHumedoNeto: ph,
      pesoSecoNeto: ps,
      absorcionReferenciaPct: absRef,
    });

    if (res.ok) {
      setResultado(res.value);
      const fechaNow = formatearFechaHoraDMY(new Date());
      setFechaRegistro(fechaNow);
      setErrorMsg(null);
      setMensajeEdicion(null);

      if (guardar) {
        const acopioFinal = acopioProcedencia.trim() || 'Acopio Principal de Planta';
        const climaFinal = condicionClimatica.trim() || '';
        const libreTxt =
          res.value.humedadSuperficialLibrePct !== undefined
            ? ` | Agua Libre=${res.value.humedadSuperficialLibrePct >= 0 ? '+' : ''}${res.value.humedadSuperficialLibrePct.toFixed(2)}%`
            : '';

        const registroPrevio = editandoId
          ? HistoryStorage.obtenerHistorial<HumedadResult>('humedad').find((h) => h.id === editandoId)
          : undefined;
        const fechaOriginalDato = registroPrevio?.datosEntrada?.fechaHora || registroPrevio?.fecha || fechaNow;

        const itemData = {
          identificador: `${codigoMuestra} • ${tipoArido} • ${acopioFinal}`,
          resumenPrincipal: `${tipoArido}: w = ${res.value.contenidoHumedadFormatted}${libreTxt}`,
          resumenSecundario: `Acopio: ${acopioFinal}${climaFinal ? ` (${climaFinal})` : ''} | Ph=${ph.toFixed(2)}g | Ps=${ps.toFixed(2)}g | Pa=${res.value.masaAgua.toFixed(2)}g`,
          datosEntrada: {
            ph: phInput,
            ps: psInput,
            absorcionReferenciaPct: absRef !== undefined ? absorcionRefInput : undefined,
            codigoMuestra,
            acopioProcedencia: acopioFinal,
            condicionClimatica: climaFinal,
            tipoArido,
            elaboradoPor,
            empresa: 'Hormiloja',
            fechaHora: fechaOriginalDato,
          },
          resultado: res.value,
          fotos: fotos.length > 0 ? [...fotos] : undefined,
        };

        let fueActualizacion = false;
        let registroGuardado: HistoryItem<HumedadResult> | undefined;
        if (editandoId) {
          const actualizado = HistoryStorage.actualizarItem<HumedadResult>('humedad', editandoId, itemData);
          if (actualizado) {
            fueActualizacion = true;
            registroGuardado = HistoryStorage.obtenerHistorial<HumedadResult>('humedad').find(
              (h) => h.id === editandoId
            );
          } else {
            registroGuardado = HistoryStorage.guardarItem<HumedadResult>('humedad', itemData);
          }
        } else {
          registroGuardado = HistoryStorage.guardarItem<HumedadResult>('humedad', itemData);
        }
        refrescarHistorial();

        const fechaParaReporte = registroGuardado?.createdAt || registroGuardado?.fecha || fechaNow;
        void CivilLabExporter.exportarHumedadPdf(
          res.value,
          fechaParaReporte,
          codigoMuestra,
          acopioFinal,
          fotos,
          tipoArido,
          elaboradoPor,
          'Hormiloja',
          undefined,
          undefined,
          climaFinal || undefined,
          {
            acopioProcedencia: acopioFinal,
            condicionClimatica: climaFinal || undefined,
            pesoHumedoG: ph,
            pesoSecoG: ps,
            absorcionReferenciaPct: absRef,
            modificaciones: registroGuardado?.modificaciones,
          }
        );

        // Limpiar inputs manteniendo lista la pantalla para nuevo ensayo (y manteniendo Absorción de Lab)
        setEditandoId(null);
        setAcopioProcedencia('');
        setCondicionClimatica('');
        setAbsorcionRefInput(obtenerAbsorcionLabDosificacion(tipoArido));
        setPhInput('');
        setPsInput('');
        setFotos([]);
        setCodigoMuestra(generarCodigoMuestra('HUM'));

        setGuardadoExitosoMsg(
          fueActualizacion
            ? `¡Humedad de ${tipoArido} actualizada y disponible para todas las dosificaciones!`
            : `¡Humedad de ${tipoArido} guardada, respaldada en PDF y vigente en Planta para múltiples clientes!`
        );
        setTimeout(() => setGuardadoExitosoMsg(null), 5000);
      }
    } else {
      setErrorMsg(res.error);
      setResultado(null);
    }
  };

  const setPresetHormigon = (ph: string, ps: string, tipo: 'Arena' | 'Grava') => {
    setPhInput(ph);
    setPsInput(ps);
    setTipoArido(tipo);
    setAbsorcionRefInput(obtenerAbsorcionLabDosificacion(tipo));
    setErrorMsg(null);
    setResultado(null);
    setEditandoId(null);
    setMensajeEdicion(null);
  };

  const cargarDesdeHistorial = (item: HistoryItem<HumedadResult>) => {
    setEditandoId(item.id);
    if (item.datosEntrada) {
      const tipoRecuperado = String(item.datosEntrada.tipoArido || item.resumenPrincipal || '').includes('Grava') ? 'Grava' : 'Arena';
      setTipoArido(tipoRecuperado);
      setPhInput(item.datosEntrada.ph ?? '');
      setPsInput(item.datosEntrada.ps ?? '');
      setAbsorcionRefInput(
        item.datosEntrada.absorcionReferenciaPct !== undefined && String(item.datosEntrada.absorcionReferenciaPct).trim() !== ''
          ? String(item.datosEntrada.absorcionReferenciaPct)
          : obtenerAbsorcionLabDosificacion(tipoRecuperado)
      );
      setCodigoMuestra(item.datosEntrada.codigoMuestra ?? item.identificador.split('•')[0].trim());
      setAcopioProcedencia(
        item.datosEntrada.acopioProcedencia ??
          item.datosEntrada.elementosAFundir ??
          item.datosEntrada.obra ??
          ''
      );
      setCondicionClimatica(item.datosEntrada.condicionClimatica ?? item.datosEntrada.ubicacionObra ?? '');

      if (item.datosEntrada.elaboradoPor) {
        if (item.datosEntrada.elaboradoPor === 'Ing. Juan F. Carrera') {
          setElaboradorTipo('Ing. Juan F. Carrera');
        } else {
          setElaboradorTipo('otro');
          setElaboradorPersonalizado(item.datosEntrada.elaboradoPor);
        }
      }
    }
    if (item.fotos) {
      setFotos(item.fotos);
    } else {
      setFotos([]);
    }
    setResultado(item.resultado);
    setFechaRegistro(formatearFechaHoraDMY(item.createdAt || item.fecha));
    setErrorMsg(null);
    setMensajeEdicion(`Editando muestra ${item.identificador}. Corrige los datos y presiona Actualizar para sobrescribir este registro.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const eliminarDeHistorial = (id: string) => {
    HistoryStorage.eliminarItem('humedad', id);
    if (editandoId === id) {
      setEditandoId(null);
      setMensajeEdicion(null);
    }
    refrescarHistorial();
  };

  const vaciarHistorialModulo = () => {
    HistoryStorage.vaciarHistorial('humedad');
    setEditandoId(null);
    setMensajeEdicion(null);
    refrescarHistorial();
  };

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shadow-xs">
            <Droplet className="w-5 h-5 fill-current" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Humedad de Planta (Control General de Acopios)
            </h1>
            <p className="text-xs text-slate-500 font-medium">
              CivilLab JF • ASTM D2216 / ACI 211 • Vigente para todos los clientes del día • Hormiloja
            </p>
          </div>
        </div>

        {/* Generador de código automático */}
        <div className="flex items-center space-x-2">
          <div className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 rounded-lg border border-slate-200">
            <span className="text-[11px] text-slate-500 font-medium">Código:</span>
            <span className="text-xs font-bold font-mono text-sky-900">{codigoMuestra}</span>
            <button
              type="button"
              onClick={nuevoCodigoAleatorio}
              className="p-1 text-slate-400 hover:text-sky-700 hover:bg-slate-200 rounded transition-colors cursor-pointer"
              title="Generar nuevo código"
            >
              <Dices className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Nota informativa de vigencia general */}
      <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-900 flex items-center space-x-2">
        <Warehouse className="w-4 h-4 text-sky-700 shrink-0" />
        <span>
          <strong>Control General de Planta:</strong> Las humedades de <strong>Arena</strong> y <strong>Grava</strong> registradas aquí no dependen de un cliente ni caducan por hora; quedan disponibles para vincularse en múltiples dosificaciones.
        </span>
      </div>

      {/* Banner de Edición si se cargó una muestra para corregir */}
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

      {/* Selector de Empresa Hormiloja y Responsable */}
      <ResponsableEnsayoSelector
        elaboradorTipo={elaboradorTipo}
        setElaboradorTipo={setElaboradorTipo}
        elaboradorPersonalizado={elaboradorPersonalizado}
        setElaboradorPersonalizado={setElaboradorPersonalizado}
        empresa="Hormiloja"
      />

      {/* Selector de Presets de Áridos de Hormigón */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">
          Áridos de Hormigón:
        </span>
        <button
          type="button"
          onClick={() => setPresetHormigon('530.00', '500.00', 'Arena')}
          className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-900 font-medium transition-colors cursor-pointer"
        >
          Arena Lavada (w ≈ 6.0%)
        </button>
        <button
          type="button"
          onClick={() => setPresetHormigon('1020.00', '1000.00', 'Grava')}
          className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-900 font-medium transition-colors cursor-pointer"
        >
          Grava 3/4&quot; (w ≈ 2.0%)
        </button>
        <button
          type="button"
          onClick={() => setPresetHormigon('522.50', '500.00', 'Arena')}
          className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-900 font-medium transition-colors cursor-pointer"
        >
          Arena Triturada (w ≈ 4.5%)
        </button>
      </div>

      {/* Formulario */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex justify-end">
          <LimpiarDatosButton onClick={limpiarFormulario} />
        </div>

        {/* Campos Operativos Opcionales de Planta */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <Warehouse className="w-3.5 h-3.5 text-sky-600" />
              <span>Acopio / Procedencia <span className="text-slate-400 font-normal">(Opcional)</span></span>
            </label>
            <input
              type="text"
              value={acopioProcedencia}
              onChange={(e) => setAcopioProcedencia(e.target.value)}
              placeholder="ej: Acopio Principal / Tolva 1 / Mina Catamayo"
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500 font-medium"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(() => {
                const activo =
                  acopioProcedencia.trim().toLowerCase() === ACOPIO_PROCEDENCIA_RAPIDA.toLowerCase();
                return (
                  <button
                    type="button"
                    aria-pressed={activo}
                    onClick={() =>
                      setAcopioProcedencia(activo ? '' : ACOPIO_PROCEDENCIA_RAPIDA)
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      activo
                        ? 'bg-sky-600 text-white border-sky-700 shadow-xs'
                        : 'bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-900 border-slate-300'
                    }`}
                  >
                    {ACOPIO_PROCEDENCIA_RAPIDA}
                  </button>
                );
              })()}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
              <CloudSun className="w-3.5 h-3.5 text-amber-600" />
              <span>Condición Climática / Observación <span className="text-slate-400 font-normal">(Opcional)</span></span>
            </label>
            <input
              type="text"
              value={condicionClimatica}
              onChange={(e) => setCondicionClimatica(e.target.value)}
              placeholder="ej: Soleado / Nublado / Acopio cubierto"
              className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500 font-medium"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CONDICIONES_CLIMATICAS_RAPIDAS.map((opcion) => {
                const activo = condicionClimatica.trim().toLowerCase() === opcion.toLowerCase();
                return (
                  <button
                    key={opcion}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => setCondicionClimatica(activo ? '' : opcion)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      activo
                        ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                        : 'bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-900 border-slate-300'
                    }`}
                  >
                    {opcion}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Tipo de Árido para Hormigón <span className="text-rose-500">*</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTipoArido('Arena')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border flex items-center justify-center space-x-1.5 cursor-pointer ${
                tipoArido === 'Arena'
                  ? 'bg-sky-700 text-white border-sky-800 shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <span>🏖️</span>
              <span>Arena (Árido Fino)</span>
            </button>
            <button
              type="button"
              onClick={() => setTipoArido('Grava')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border flex items-center justify-center space-x-1.5 cursor-pointer ${
                tipoArido === 'Grava'
                  ? 'bg-amber-700 text-white border-amber-800 shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <span>🪨</span>
              <span>Grava (Árido Grueso)</span>
            </button>
          </div>
        </div>

        {/* Campos de pesos Ph y Ps */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Masa de Muestra Húmeda Neta (Ph) [g] <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.01"
                min="0"
                value={phInput}
                onChange={(e) => setPhInput(e.target.value)}
                placeholder="ej: 530.00"
                className="w-full pl-3 pr-8 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500 font-mono font-bold"
              />
              <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono">g</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Masa de Muestra Seca al Horno Neta (Ps) [g] <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.01"
                min="0"
                value={psInput}
                onChange={(e) => setPsInput(e.target.value)}
                placeholder="ej: 500.00"
                className="w-full pl-3 pr-8 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500 font-mono font-bold"
              />
              <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono">g</span>
            </div>
          </div>
        </div>

        {/* Absorción de Referencia desde Laboratorio de Dosificación */}
        <div className="pt-1">
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold text-slate-700">
              Absorción de Referencia (%) <span className="text-slate-400 font-normal">(Para Agua Libre)</span>
            </label>
            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
              Lab. Dosificación ({tipoArido}: {obtenerAbsorcionLabDosificacion(tipoArido)}%)
            </span>
          </div>
          <div className="relative">
            <input
              type="number"
              step="0.01"
              min="0"
              value={absorcionRefInput}
              onChange={(e) => setAbsorcionRefInput(e.target.value)}
              placeholder={tipoArido === 'Arena' ? '1.01' : '0.82'}
              className="w-full pl-3 pr-8 py-2.5 text-sm bg-emerald-50/50 border border-emerald-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500 font-mono font-bold text-slate-900"
            />
            <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-mono">%</span>
          </div>
        </div>

        {/* Captura Fotográfica */}
        <FotoCapturaCard
          subtitulo="Carga fotos desde tu dispositivo e ingresa una descripción opcional"
          fotos={fotos}
          onChange={setFotos}
          categoriasSugeridas={[
            'Muestra Húmeda',
            'Muestra Seca',
          ]}
          colorTema="sky"
        />

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => calcular(true)}
          className="w-full py-4 px-6 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm uppercase tracking-wider rounded-xl shadow-xl hover:shadow-2xl hover:scale-[1.01] active:scale-[0.99] transition-all flex items-center justify-center space-x-3 border-2 border-emerald-300 ring-4 ring-emerald-400/30 cursor-pointer"
        >
          <Save className="w-5 h-5 text-emerald-100" />
          <span>{editandoId ? 'ACTUALIZAR HUMEDAD Y GENERAR PDF' : 'CALCULAR, GUARDAR Y RESPALDAR PDF'}</span>
        </button>

        {guardadoExitosoMsg && (
          <div className="p-3 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center space-x-2 shadow-md">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-200" />
            <span>{guardadoExitosoMsg}</span>
          </div>
        )}
      </div>

      {/* Tarjeta de Resultados */}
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
                  Humedad {tipoArido === 'Grava' ? 'Grava (Árido Grueso)' : 'Arena (Árido Fino)'}: {resultado.contenidoHumedadFormatted}
                </h3>
              </div>
              <div className="flex items-center space-x-2 text-xs text-emerald-900 font-mono">
                <span className="bg-emerald-200/80 px-2 py-0.5 rounded font-bold">{codigoMuestra}</span>
                <span className="px-2 py-0.5 rounded bg-emerald-300/80 text-emerald-950 font-bold uppercase">{tipoArido}</span>
                <span>{fechaRegistro}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-200 text-xs text-emerald-950">
              <div className="bg-white/60 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">Masa de Agua (Pa)</span>
                <span className="text-base font-bold font-mono">
                  {resultado.masaAgua.toFixed(2)} g
                </span>
              </div>
              <div className="bg-white/60 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">Valor Exacto</span>
                <span className="text-base font-bold font-mono">
                  {resultado.contenidoHumedad.toFixed(4)} %
                </span>
              </div>
              <div className="bg-white/60 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">Agua Libre (w - Abs)</span>
                <span className="text-base font-bold font-mono text-sky-900">
                  {resultado.humedadSuperficialLibrePct !== undefined
                    ? `${resultado.humedadSuperficialLibrePct >= 0 ? '+' : ''}${resultado.humedadSuperficialLibrePct.toFixed(2)} %`
                    : 'Sin Abs. ref.'}
                </span>
              </div>
              <div className="bg-white/60 p-2.5 rounded-lg">
                <span className="text-emerald-800 block text-[11px]">Acopio / Procedencia</span>
                <span className="text-xs font-bold text-emerald-950 block truncate">
                  {acopioProcedencia.trim() || 'Acopio Principal'}
                </span>
              </div>
            </div>
          </div>

          {/* Detalle Matemático SSOT */}
          <DetalleCalculoCard detalleText={resultado.detalleCalculo} />
        </div>
      )}

      {/* Historial con iconos de Ojo (ver) y Lápiz (editar) */}
      <HistorialCalculosCard<HumedadResult>
        moduloNombre="Contenido de Humedad de Planta"
        items={historial}
        onCargar={cargarDesdeHistorial}
        onEliminar={eliminarDeHistorial}
        onVaciar={vaciarHistorialModulo}
        onExportarPdf={async (item) => {
          const tipo = (item.datosEntrada?.tipoArido as string) || (item.resumenPrincipal.includes('Grava') ? 'Grava' : 'Arena');
          const resp = (item.datosEntrada?.elaboradoPor as string) || 'Ing. Juan F. Carrera';
          const acopio =
            (item.datosEntrada?.acopioProcedencia as string) ||
            (item.datosEntrada?.elementosAFundir as string) ||
            (item.datosEntrada?.obra as string) ||
            'Acopio Principal de Planta';
          const clima =
            (item.datosEntrada?.condicionClimatica as string) ||
            (item.datosEntrada?.ubicacionObra as string) ||
            undefined;
          const phNum = item.datosEntrada?.ph ? parseFloat(item.datosEntrada.ph) : item.resultado?.pesoHumedoNetoG;
          const psNum = item.datosEntrada?.ps ? parseFloat(item.datosEntrada.ps) : item.resultado?.pesoSecoNetoG;
          const absNum =
            item.datosEntrada?.absorcionReferenciaPct !== undefined
              ? parseFloat(item.datosEntrada.absorcionReferenciaPct)
              : item.resultado?.absorcionReferenciaPct;

          await CivilLabExporter.exportarHumedadPdf(
            item.resultado,
            item.createdAt || item.fecha,
            item.datosEntrada?.codigoMuestra || item.identificador.split('•')[0].trim(),
            acopio,
            item.fotos,
            tipo,
            resp,
            'Hormiloja',
            item.datosEntrada?.volumenFundicion,
            item.datosEntrada?.cliente,
            clima,
            {
              acopioProcedencia: acopio,
              condicionClimatica: clima,
              pesoHumedoG: !isNaN(Number(phNum)) ? Number(phNum) : undefined,
              pesoSecoG: !isNaN(Number(psNum)) ? Number(psNum) : undefined,
              absorcionReferenciaPct: !isNaN(Number(absNum)) ? Number(absNum) : undefined,
              modificaciones: item.modificaciones,
            }
          );
        }}
        onExportarCsv={(item) => {
          const tipo = (item.datosEntrada?.tipoArido as string) || (item.resumenPrincipal.includes('Grava') ? 'Grava' : 'Arena');
          const resp = (item.datosEntrada?.elaboradoPor as string) || 'Ing. Juan F. Carrera';
          const acopio =
            (item.datosEntrada?.acopioProcedencia as string) ||
            (item.datosEntrada?.elementosAFundir as string) ||
            (item.datosEntrada?.obra as string) ||
            'Acopio Principal de Planta';
          const clima =
            (item.datosEntrada?.condicionClimatica as string) ||
            (item.datosEntrada?.ubicacionObra as string) ||
            undefined;
          CivilLabExporter.exportarHumedadCsv(
            item.resultado,
            item.createdAt || item.fecha,
            item.datosEntrada?.codigoMuestra || item.identificador.split('•')[0].trim(),
            acopio,
            tipo,
            resp,
            'Hormiloja',
            undefined,
            clima,
            {
              acopioProcedencia: acopio,
              condicionClimatica: clima,
              modificaciones: item.modificaciones,
            }
          );
        }}
      />
    </div>
  );
};

