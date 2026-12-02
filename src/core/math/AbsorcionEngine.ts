/**
 * CivilLab - Módulo: Absorción de Agregados (ASTM C128 para Arena / ASTM C127 para Grava)
 * Absorción (%) = [(Peso SSS - Peso seco) / Peso seco] × 100
 */

export type TipoAgregadoAbsorcion = 'Arena' | 'Grava';

export interface AbsorcionInput {
  tipoAgregado: TipoAgregadoAbsorcion;
  pesoSssG: number;
  pesoSecoG: number;
}

export interface AbsorcionResult {
  tipoAgregado: TipoAgregadoAbsorcion;
  tipoAgregadoLabel: string;
  normaAplicable: 'ASTM C128' | 'ASTM C127';
  pesoSssG: number;
  pesoSecoG: number;
  diferenciaMasaG: number;
  absorcionPct: number;
  absorcionFormatted: string;
  formulaTexto: string;
  detalleCalculo: string;
}

export class AbsorcionEngine {
  static calcular(
    input: AbsorcionInput
  ): { ok: true; value: AbsorcionResult } | { ok: false; error: string } {
    const { tipoAgregado, pesoSssG, pesoSecoG } = input;

    if (isNaN(pesoSssG) || pesoSssG <= 0) {
      return {
        ok: false,
        error:
          'El Peso de la muestra saturada superficialmente seca (SSS) debe ser mayor a cero (g).',
      };
    }

    if (isNaN(pesoSecoG) || pesoSecoG <= 0) {
      return {
        ok: false,
        error: 'El Peso de la muestra seca en horno debe ser mayor a cero (g).',
      };
    }

    if (pesoSssG < pesoSecoG) {
      return {
        ok: false,
        error:
          'El Peso SSS no puede ser menor que el Peso de la muestra seca en horno.',
      };
    }

    const diferenciaMasaG = pesoSssG - pesoSecoG;
    const absorcionPct = (diferenciaMasaG / pesoSecoG) * 100.0;
    const absorcionRedondeada = absorcionPct.toFixed(2);

    const esArena = tipoAgregado === 'Arena';
    const normaAplicable: 'ASTM C128' | 'ASTM C127' = esArena ? 'ASTM C128' : 'ASTM C127';
    const tipoAgregadoLabel = esArena
      ? 'Arena (agregado fino)'
      : 'Grava (agregado grueso)';
    const formulaTexto = 'Absorción (%) = [(Peso SSS - Peso seco) / Peso seco] × 100';

    const razon = diferenciaMasaG / pesoSecoG;

    const detalleCalculo = [
      `Material: ${tipoAgregadoLabel}`,
      `Norma Aplicable: ${normaAplicable}`,
      '',
      '1. Fórmula utilizada:',
      `   ${formulaTexto}`,
      '',
      '2. Datos ingresados:',
      `   - Peso SSS = ${pesoSssG.toFixed(2)} g`,
      `   - Peso seco en horno = ${pesoSecoG.toFixed(2)} g`,
      '',
      '3. Sustitución numérica paso a paso:',
      `   - Diferencia de masa (g) = ${pesoSssG.toFixed(2)} g - ${pesoSecoG.toFixed(2)} g = ${diferenciaMasaG.toFixed(2)} g`,
      `   - Absorción (%) = (${diferenciaMasaG.toFixed(2)} g / ${pesoSecoG.toFixed(2)} g) × 100`,
      `   - Absorción (%) = ${razon.toFixed(6)} × 100 = ${absorcionPct.toFixed(4)} %`,
      '',
      '4. Resultado final:',
      `   - Diferencia de masa: ${diferenciaMasaG.toFixed(2)} g`,
      `   - Porcentaje de absorción: ${absorcionRedondeada} %`,
    ].join('\n');

    return {
      ok: true,
      value: {
        tipoAgregado,
        tipoAgregadoLabel,
        normaAplicable,
        pesoSssG,
        pesoSecoG,
        diferenciaMasaG,
        absorcionPct,
        absorcionFormatted: `${absorcionRedondeada} %`,
        formulaTexto,
        detalleCalculo,
      },
    };
  }
}
