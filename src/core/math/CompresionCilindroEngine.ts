/**
 * CivilLab - Módulo 3: Resistencia a Compresión de Cilindros de Hormigón (ASTM C39 / ACI 318)
 * fc = P / A  |  A = (π × D²) / 4  |  fc (MPa) = [P (kN) × 1000] / A (mm²)
 */

export interface CompresionInput {
  diametroMm: number;
  cargaMaxKn: number;
  fcEspecificadoMpa: number;
  edadDias: number;
  longitudMm?: number; // Opcional, para verificación de esbeltez L/D (default 2*D)
}

export interface CompresionResult {
  areaMm2: number;
  fcCalculadoMpa: number;
  factorCorreccionEsbeltez: number;
  fcCorregidoMpa: number;
  porcentajeFc: number;
  diferenciaMpa: number;
  detalleCalculo: string;
}

export class CompresionCilindroEngine {
  static calcular(input: CompresionInput): { ok: true; value: CompresionResult } | { ok: false; error: string } {
    if (isNaN(input.diametroMm) || input.diametroMm <= 0.0) {
      return { ok: false, error: 'El diámetro debe ser mayor que cero.' };
    }
    if (isNaN(input.cargaMaxKn) || input.cargaMaxKn <= 0.0) {
      return { ok: false, error: 'La carga máxima debe ser mayor que cero.' };
    }
    if (isNaN(input.fcEspecificadoMpa) || input.fcEspecificadoMpa <= 0.0) {
      return { ok: false, error: 'La resistencia especificada f\'c debe ser mayor que cero.' };
    }
    if (isNaN(input.edadDias) || input.edadDias < 0) {
      return { ok: false, error: 'La edad del espécimen debe ser un valor entero no negativo.' };
    }

    const area = (Math.PI * input.diametroMm * input.diametroMm) / 4.0;
    const cargaN = input.cargaMaxKn * 1000.0;
    const fcMpa = cargaN / area;

    // Corrección por esbeltez ASTM C39 (si longitud provista y L/D < 1.75)
    let factorEsbeltez = 1.0;
    const L = input.longitudMm && input.longitudMm > 0 ? input.longitudMm : input.diametroMm * 2;
    const relacionLD = L / input.diametroMm;

    if (relacionLD < 1.75 && relacionLD >= 1.0) {
      // Interpolación lineal según ASTM C39:
      // 1.75 -> 0.98, 1.50 -> 0.96, 1.25 -> 0.93, 1.00 -> 0.87
      if (relacionLD >= 1.50) {
        factorEsbeltez = 0.96 + ((relacionLD - 1.50) / 0.25) * (0.98 - 0.96);
      } else if (relacionLD >= 1.25) {
        factorEsbeltez = 0.93 + ((relacionLD - 1.25) / 0.25) * (0.96 - 0.93);
      } else {
        factorEsbeltez = 0.87 + ((relacionLD - 1.00) / 0.25) * (0.93 - 0.87);
      }
    }

    const fcFinalMpa = fcMpa * factorEsbeltez;
    const porcentaje = (fcFinalMpa / input.fcEspecificadoMpa) * 100.0;
    const diferencia = fcFinalMpa - input.fcEspecificadoMpa;

    const detalleLines = [
      '1. Área Transversal: A = (π × D²) / 4',
      `   - D = ${input.diametroMm.toFixed(2)} mm`,
      `   - A = (${Math.PI} × ${input.diametroMm.toFixed(2)}²) / 4 = ${area.toFixed(2)} mm²`,
      '2. Resistencia a Compresión: fc = [P (kN) × 1000] / A (mm²)',
      `   - P = ${input.cargaMaxKn.toFixed(2)} kN (${cargaN.toFixed(2)} N)`,
      `   - fc nominal = ${cargaN.toFixed(2)} N / ${area.toFixed(2)} mm² = ${fcMpa.toFixed(2)} MPa`,
    ];

    if (factorEsbeltez < 1.0) {
      detalleLines.push(
        `   - Relación L/D = ${relacionLD.toFixed(2)} (Factor de corrección ASTM C39 = ${factorEsbeltez.toFixed(3)})`,
        `   - fc corregido = ${fcFinalMpa.toFixed(2)} MPa`
      );
    }

    detalleLines.push(
      '3. Comparativa con f\'c Especificado:',
      `   - f'c Especificado = ${input.fcEspecificadoMpa.toFixed(2)} MPa`,
      `   - Resistencia Obtenida = ${fcFinalMpa.toFixed(2)} MPa`,
      `   - Porcentaje respecto a f'c = ${porcentaje.toFixed(2)} %`,
      `   - Diferencia = ${diferencia >= 0 ? '+' : ''}${diferencia.toFixed(2)} MPa`,
      `   - Edad del espécimen = ${input.edadDias} días`,
      '',
      'NOTA: La aceptación o rechazo definitivo del lote de hormigón requiere evaluar el conjunto de especímenes según norma aplicable.'
    );

    return {
      ok: true,
      value: {
        areaMm2: area,
        fcCalculadoMpa: fcFinalMpa,
        factorCorreccionEsbeltez: factorEsbeltez,
        fcCorregidoMpa: fcFinalMpa,
        porcentajeFc: porcentaje,
        diferenciaMpa: diferencia,
        detalleCalculo: detalleLines.join('\n'),
      },
    };
  }
}
