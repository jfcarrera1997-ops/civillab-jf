/**
 * CivilLab - Módulo 1: Contenido de Humedad (ASTM D2216)
 * w (%) = [(Ph - Ps) / Ps] × 100
 */

export interface HumedadInput {
  pesoHumedoNeto: number; // Ph (g)
  pesoSecoNeto: number;   // Ps (g)
  pesoTaraG?: number;     // Tara del recipiente (opcional)
  absorcionReferenciaPct?: number; // % absorción de referencia para calcular agua libre
}

export interface HumedadResult {
  pesoHumedoNetoG?: number;
  pesoSecoNetoG?: number;
  pesoTaraG?: number;
  masaAgua: number;
  contenidoHumedad: number;
  contenidoHumedadFormatted: string;
  absorcionReferenciaPct?: number;
  humedadSuperficialLibrePct?: number;
  detalleCalculo: string;
}

export class HumedadEngine {
  static calcular(input: HumedadInput): { ok: true; value: HumedadResult } | { ok: false; error: string } {
    const ph = input.pesoHumedoNeto;
    const ps = input.pesoSecoNeto;

    if (isNaN(ph) || ph <= 0.0) {
      return { ok: false, error: 'El peso húmedo (Ph) debe ser mayor que cero.' };
    }
    if (isNaN(ps) || ps <= 0.0) {
      return { ok: false, error: 'El peso seco (Ps) debe ser mayor que cero.' };
    }
    if (ph < ps) {
      return { ok: false, error: 'El peso húmedo no puede ser inferior al peso seco.' };
    }

    const taraVal =
      input.pesoTaraG !== undefined && !isNaN(input.pesoTaraG) && input.pesoTaraG >= 0
        ? input.pesoTaraG
        : undefined;
    const absRef =
      input.absorcionReferenciaPct !== undefined &&
      !isNaN(input.absorcionReferenciaPct) &&
      input.absorcionReferenciaPct >= 0
        ? input.absorcionReferenciaPct
        : undefined;

    const masaAgua = ph - ps;
    const humedad = (masaAgua / ps) * 100.0;
    const humedadRedondeada = humedad.toFixed(2);
    const humedadSuperficialLibre =
      absRef !== undefined ? humedad - absRef : undefined;

    const detalleLines = [
      '1. Fórmula general: w (%) = [(Ph - Ps) / Ps] × 100',
      '2. Sustitución de valores:',
      ...(taraVal !== undefined ? [`   - Peso recipiente / Tara = ${taraVal.toFixed(2)} g`] : []),
      `   - Peso húmedo neto (Ph) = ${ph.toFixed(2)} g`,
      `   - Peso seco neto (Ps) = ${ps.toFixed(2)} g`,
      '3. Cálculo de Masa de Agua (Pa):',
      `   Pa = ${ph.toFixed(2)} - ${ps.toFixed(2)} = ${masaAgua.toFixed(2)} g`,
      '4. Cálculo de Humedad Total (w):',
      `   w = (${masaAgua.toFixed(2)} / ${ps.toFixed(2)}) × 100 = ${humedad.toFixed(4)} %`,
      `5. Resultado final: ${humedadRedondeada} %`,
    ];

    if (absRef !== undefined && humedadSuperficialLibre !== undefined) {
      detalleLines.push(
        '6. Humedad Superficial / Agua Libre (respecto a absorción):',
        `   - Absorción de referencia = ${absRef.toFixed(2)} %`,
        `   - Agua libre = ${humedad.toFixed(2)} % - ${absRef.toFixed(2)} % = ${humedadSuperficialLibre >= 0 ? '+' : ''}${humedadSuperficialLibre.toFixed(2)} %`
      );
    }

    return {
      ok: true,
      value: {
        pesoHumedoNetoG: ph,
        pesoSecoNetoG: ps,
        pesoTaraG: taraVal,
        masaAgua,
        contenidoHumedad: humedad,
        contenidoHumedadFormatted: `${humedadRedondeada} %`,
        absorcionReferenciaPct: absRef,
        humedadSuperficialLibrePct: humedadSuperficialLibre,
        detalleCalculo: detalleLines.join('\n'),
      },
    };
  }
}
