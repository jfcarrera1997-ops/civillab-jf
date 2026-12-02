/**
 * CivilLab - Módulo 4: Control de Hormigón Fresco - Cono de Abrams (ASTM C143)
 * Asentamiento (mm) = Asentamiento (cm) × 10
 */

export interface AbramsInput {
  asentamientoCm: number; // Asentamiento medido en planta
  tiempoTransporte?: string; // Tiempo estimado de transporte (ej: 45 min)
  temperaturaHormigonC?: number | null; // Temperatura del hormigón (°C)
  asentamientoObjetivoCm?: string; // Slump objetivo de diseño (ej: 10 ± 2 cm)
  asentamientoMinEspecificadoCm?: number | null;
  asentamientoMaxEspecificadoCm?: number | null;
}

export interface AbramsResult {
  asentamientoCm: number;
  asentamientoMm: number;
  consistencia: string;
  tiempoTransporte?: string;
  temperaturaHormigonC?: number;
  asentamientoObjetivoCm?: string;
  estadoRango: string;
  enRango: boolean | null; // true si está en rango, false si fuera, null si no especificado
  detalleCalculo: string;
}

export class ConoAbramsEngine {
  static clasificarConsistencia(cm: number): string {
    if (cm < 0) return 'Inválido';
    if (cm <= 2.0) return 'Seca';
    if (cm <= 5.0) return 'Plástica';
    if (cm <= 9.0) return 'Blanda';
    if (cm <= 15.0) return 'Fluida';
    return 'Líquida';
  }

  static procesar(input: AbramsInput): { ok: true; value: AbramsResult } | { ok: false; error: string } {
    if (isNaN(input.asentamientoCm) || input.asentamientoCm < 0.0) {
      return { ok: false, error: 'El asentamiento en planta no puede ser negativo.' };
    }
    if (input.asentamientoCm > 30.0) {
      return { ok: false, error: 'El asentamiento no puede superar los 30 cm (altura total del cono de Abrams).' };
    }

    const mm = input.asentamientoCm * 10.0;
    const min = input.asentamientoMinEspecificadoCm;
    const max = input.asentamientoMaxEspecificadoCm;

    let estado = 'Medición de campo registrada.';
    let enRango: boolean | null = null;

    if (min !== undefined && min !== null && max !== undefined && max !== null && !isNaN(min) && !isNaN(max)) {
      if (input.asentamientoCm >= min && input.asentamientoCm <= max) {
        estado = `Rango especificado: ${min.toFixed(1)} - ${max.toFixed(1)} cm`;
        enRango = true;
      } else {
        estado = `Rango especificado: ${min.toFixed(1)} - ${max.toFixed(1)} cm`;
        enRango = false;
      }
    }

    const tempVal =
      input.temperaturaHormigonC !== undefined &&
      input.temperaturaHormigonC !== null &&
      !isNaN(input.temperaturaHormigonC)
        ? input.temperaturaHormigonC
        : undefined;
    const objStr = input.asentamientoObjetivoCm?.trim() || undefined;

    const consistencia = this.clasificarConsistencia(input.asentamientoCm);

    const detalleLines = [
      `1. Asentamiento Obtenido: ${input.asentamientoCm.toFixed(1)} cm (${mm.toFixed(0)} mm) • Consistencia: ${consistencia}`,
    ];

    if (objStr) {
      detalleLines.push(`2. Asentamiento Objetivo de Diseño: ${objStr}`);
    }
    if (tempVal !== undefined) {
      detalleLines.push(`• Temperatura del hormigón: ${tempVal.toFixed(1)} °C`);
    }
    if (input.tiempoTransporte && input.tiempoTransporte.trim()) {
      detalleLines.push(`• Tiempo de transporte: ${input.tiempoTransporte.trim()}`);
    }

    return {
      ok: true,
      value: {
        asentamientoCm: input.asentamientoCm,
        asentamientoMm: mm,
        consistencia,
        tiempoTransporte: input.tiempoTransporte?.trim() || undefined,
        temperaturaHormigonC: tempVal,
        asentamientoObjetivoCm: objStr,
        estadoRango: estado,
        enRango,
        detalleCalculo: detalleLines.join('\n'),
      },
    };
  }
}
