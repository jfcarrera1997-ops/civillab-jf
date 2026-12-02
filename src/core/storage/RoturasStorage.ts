/**
 * CivilLab - Servicio de Control de Curado y Agenda de Roturas
 * Extrae la información DIRECTAMENTE desde el historial del módulo "Probetas" (ASTM C31)
 * Ordenamiento de MENOR A MAYOR TIEMPO (las probetas más recientes de 0, 1, 2 días primero, las de mayor edad abajo).
 */

import { HistoryStorage, HistoryItem, FotoRegistro } from './HistoryStorage';
import { MoldeoProbetasData } from '../export/CivilLabExporter';
import { formatearFechaDMY } from '../utils/dateFormatter';
import { normalizarNombreConductor } from '../utils/conductoresMixer';

export interface ProbetaDetalle {
  id: string; // ej: PROB-7821-A
  letra: string; // "A", "B", "C"
  roturada: boolean;
  fechaRotura?: string;
}

export interface MuestraProbetaCurado {
  id: string; // ID en HistoryStorage
  codigoMuestra: string;
  cliente: string; // Nombre del Cliente
  obra: string;
  elementosAFundir: string;
  elementoEstructural: string;
  cantidadProbetas: number;
  tipoCilindro: string;
  resistenciaDiseno: string;
  mixer: string;
  fechaMoldeoTexto: string; // Fecha en la que se hizo la probeta
  fechaMoldeoDate: Date;
  edadDias: number; // Tiempo que lleva la probeta (0 días, 1 día, 2 días...)
  probetas: ProbetaDetalle[];
  fotos?: FotoRegistro[];
  volumenRequeridoM3?: string | number;
  codigoDosificacion?: string;
  dosificacionResumen?: string;
  tipoGrava?: string;
  materialesDosificacion?: {
    cementoKg?: number;
    arenaKg?: number;
    gravaKg?: number;
    tipoGrava?: string;
    aguaLitros?: number;
    plastificanteCc?: number;
    retardanteCc?: number;
    relacionAguaCemento?: string;
  };
  trazabilidadHumedad?: any;
  trazabilidadDosificacion?: any;
  trazabilidadAbrams?: any;
}

const STORAGE_KEY_ESTADO_ROTURAS = 'civillab_roturas_estados_probetas_v2';

/**
 * Parsea una fecha en texto o timestamp para determinar la fecha exacta de moldeo
 */
export function extraerFechaMoldeo(item: HistoryItem<MoldeoProbetasData>): Date {
  const datos = item.datosEntrada || item.resultado || {};
  const fechaHoraStr = datos.fechaHora || item.fecha;

  if (fechaHoraStr) {
    // Formato DD/MM/YYYY o DD/MM/YYYY, HH:MM
    const matchDmy = fechaHoraStr.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (matchDmy) {
      let anio = parseInt(matchDmy[3], 10);
      if (anio < 100) anio += 2000;
      const mes = parseInt(matchDmy[2], 10) - 1;
      const dia = parseInt(matchDmy[1], 10);
      return new Date(anio, mes, dia);
    }

    // Formato YYYY-MM-DD
    const matchYmd = fechaHoraStr.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (matchYmd) {
      return new Date(parseInt(matchYmd[1], 10), parseInt(matchYmd[2], 10) - 1, parseInt(matchYmd[3], 10));
    }

    const parsed = new Date(fechaHoraStr);
    if (!isNaN(parsed.getTime())) {
      return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
    }
  }

  // Fallback con timestamp del ID
  const parts = item.id.split('_');
  if (parts.length >= 2) {
    const ts = parseInt(parts[1], 10);
    if (!isNaN(ts) && ts > 1000000000) {
      const d = new Date(ts);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
  }

  const hoy = new Date();
  return new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
}

/**
 * Calcula los días transcurridos desde el moldeo hasta el día de hoy
 */
export function calcularEdadDias(fechaMoldeo: Date): number {
  const hoy = new Date();
  const hoyCero = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const moldeoCero = new Date(fechaMoldeo.getFullYear(), fechaMoldeo.getMonth(), fechaMoldeo.getDate());

  const diffMs = hoyCero.getTime() - moldeoCero.getTime();
  const dias = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(0, dias);
}

/**
 * Retorna etiqueta y estilo visual según los días de curado
 */
export function obtenerEtiquetaEdad(dias: number): {
  texto: string;
  colorClass: string;
  badgeType: string;
} {
  if (dias === 0) {
    return {
      texto: '⏱️ 0 días (Moldeada Hoy)',
      colorClass: 'bg-sky-100 text-sky-800 border-sky-300 font-bold',
      badgeType: 'hoy',
    };
  }
  if (dias === 1) {
    return {
      texto: '⏱️ 1 día de curado (Desmolde)',
      colorClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold',
      badgeType: '1d',
    };
  }
  if (dias === 2) {
    return {
      texto: '⏱️ 2 días de curado',
      colorClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold',
      badgeType: '2d',
    };
  }
  if (dias === 3) {
    return {
      texto: '⚠️ 3 días (Ensayo Rápido)',
      colorClass: 'bg-amber-100 text-amber-900 border-amber-400 font-black animate-pulse',
      badgeType: '3d',
    };
  }
  if (dias === 7) {
    return {
      texto: '🔴 7 días HOY (Edad Crítica ASTM C39)',
      colorClass: 'bg-rose-100 text-rose-900 border-rose-400 font-black ring-2 ring-rose-400/40 animate-pulse',
      badgeType: '7d',
    };
  }
  if (dias === 14) {
    return {
      texto: '🟡 14 días (Control Intermedio)',
      colorClass: 'bg-amber-100 text-amber-900 border-amber-400 font-bold',
      badgeType: '14d',
    };
  }
  if (dias === 28) {
    return {
      texto: '🚨 28 días HOY (Resistencia Normativa 100%)',
      colorClass: 'bg-purple-100 text-purple-950 border-purple-400 font-black ring-2 ring-purple-400/50 animate-pulse',
      badgeType: '28d',
    };
  }
  if (dias > 28) {
    return {
      texto: `⏳ ${dias} días (Curado Completo)`,
      colorClass: 'bg-slate-200 text-slate-700 border-slate-300',
      badgeType: 'completado',
    };
  }
  return {
    texto: `⏱️ ${dias} días de curado`,
    colorClass: 'bg-slate-100 text-slate-800 border-slate-300',
    badgeType: 'normal',
  };
}

export class RoturasStorage {
  /**
   * Obtiene el mapa de estados de rotura de probetas (si ya fue ensayada/roturada)
   */
  private static obtenerEstadosRotura(): Record<string, boolean> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_ESTADO_ROTURAS);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  /**
   * Consulta si una probeta específica ya fue marcada como ensayada/roturada
   */
  static estaProbetaRoturada(probetaId: string): boolean {
    const estados = this.obtenerEstadosRotura();
    return Boolean(estados[probetaId]);
  }

  /**
   * Guarda el estado de rotura para una probeta específica y notifica a los módulos sincronizados
   */
  static setProbetaRoturada(probetaId: string, roturada: boolean): void {
    try {
      const estados = this.obtenerEstadosRotura();
      if (roturada) {
        estados[probetaId] = true;
      } else {
        delete estados[probetaId];
      }
      localStorage.setItem(STORAGE_KEY_ESTADO_ROTURAS, JSON.stringify(estados));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('civillab_history_updated', {
            detail: { modulo: 'roturas_estado', probetaId, roturada },
          })
        );
      }
    } catch (e) {
      console.error('Error al guardar estado de probeta:', e);
    }
  }

  /**
   * Elimina una muestra de probetas tanto del historial como de la agenda de roturas
   */
  static eliminarMuestra(id: string): void {
    HistoryStorage.eliminarItem('compresion', id);
  }

  /**
   * Obtiene la lista completa de probetas traídas DIRECTAMENTE desde el historial de probetas
   * ORDENADAS DE MENOR A MAYOR TIEMPO (0 días, 1 día, 2 días primero; 28+ días abajo).
   */
  static obtenerProbetasDesdeHistorialCompresion(): MuestraProbetaCurado[] {
    const historialCompresion = HistoryStorage.obtenerHistorial<MoldeoProbetasData>('compresion');
    const estadosRotura = this.obtenerEstadosRotura();

    const resultado: MuestraProbetaCurado[] = [];

    for (const item of historialCompresion) {
      const datos: Record<string, any> = item.datosEntrada || item.resultado || {};

      // 1. Nombre del Cliente (extraído de datos o del identificador)
      let cliente = 'Cliente General';
      if (datos.cliente && typeof datos.cliente === 'string' && datos.cliente.trim()) {
        cliente = datos.cliente.trim();
      } else if (item.identificador && item.identificador.includes('•')) {
        const parts = item.identificador.split('•').map((p) => p.trim());
        if (parts.length >= 3) {
          cliente = parts[1];
        } else if (parts.length === 2 && parts[1].includes(' - ')) {
          cliente = parts[1].split(' - ')[0].trim();
        } else {
          cliente = parts[1];
        }
      } else if (datos.obra && typeof datos.obra === 'string' && datos.obra.includes(' - ')) {
        cliente = datos.obra.split(' - ')[0].trim();
      } else if (datos.obra) {
        cliente = datos.obra;
      }

      // 2. Elementos a fundir / Obra
      const elementosAFundir = datos.elementosAFundir || datos.obra || 'Elementos de Hormigonado';
      const obra = elementosAFundir;
      const elemento = datos.observaciones || 'Hormigonado General';

      // 3. Código de Muestra
      const codigoMuestra = datos.codigoMuestra || item.identificador.split('•')[0].trim();

      // 4. Cantidad de Probetas
      const cant = Number(datos.cantidadProbetas) || 2;

      // 5. Fecha de Moldeo y Edad en Días (Estrictamente Día/Mes/Año)
      const fechaMoldeoDate = extraerFechaMoldeo(item);
      const edadDias = calcularEdadDias(fechaMoldeoDate);
      const fechaMoldeoTexto = formatearFechaDMY(fechaMoldeoDate);

      // 6. Probetas individuales (-A, -B, etc.)
      const probetas: ProbetaDetalle[] = Array.from({ length: cant }, (_, i) => {
        const letra = String.fromCharCode(65 + (i % 26));
        const probetaId = `${codigoMuestra}-${letra}`;
        const roturada = Boolean(estadosRotura[probetaId]);
        return {
          id: probetaId,
          letra,
          roturada,
        };
      });

      resultado.push({
        id: item.id,
        codigoMuestra,
        cliente,
        obra,
        elementosAFundir,
        elementoEstructural: elemento,
        cantidadProbetas: cant,
        tipoCilindro: datos.tipoCilindro || '15 cm',
        resistenciaDiseno: datos.resistenciaDiseno || '210 kg/cm²',
        mixer: normalizarNombreConductor(datos.mixer),
        fechaMoldeoTexto,
        fechaMoldeoDate,
        edadDias,
        probetas,
        fotos: item.fotos,
        volumenRequeridoM3: datos.volumenRequeridoM3,
        codigoDosificacion: datos.codigoDosificacion,
        dosificacionResumen: datos.dosificacionResumen,
        tipoGrava: datos.tipoGrava || datos.materialesDosificacion?.tipoGrava,
        materialesDosificacion: datos.materialesDosificacion,
        trazabilidadHumedad: datos.trazabilidadHumedad,
        trazabilidadDosificacion: datos.trazabilidadDosificacion,
        trazabilidadAbrams: datos.trazabilidadAbrams,
      });
    }

    // =========================================================================
    // ORDENAMIENTO ESTRICTO DE MENOR A MAYOR TIEMPO:
    // Menor edad (0 días, 1 día, 2 días) PRIMERITO en la parte superior.
    // Mayor edad (7 días, 14 días, 28 días...) más abajo.
    // =========================================================================
    resultado.sort((a, b) => {
      if (a.edadDias !== b.edadDias) {
        return a.edadDias - b.edadDias; // DE MENOR A MAYOR TIEMPO
      }
      return b.fechaMoldeoDate.getTime() - a.fechaMoldeoDate.getTime();
    });

    return resultado;
  }
}
