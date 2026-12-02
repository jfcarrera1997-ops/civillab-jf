/**
 * CivilLab - Módulo 2: Análisis Granulométrico (ASTM C136 / ACI)
 * Control estricto de balance de masa y tamices descendentes
 */

export interface TamizEntrada {
  id?: string;
  nombre: string;
  aberturaMm: number;
  pesoRetenidoG: number;
}

export interface TamizResultado {
  nombre: string;
  aberturaMm: number;
  pesoRetenidoG: number;
  porcentajeRetenidoInd: number;
  porcentajeRetenidoAcum: number;
  porcentajePasa: number;
}

export interface BalanceMasa {
  pesoInicialSeco: number;
  pesoTotalRecuperado: number;
  diferenciaMasa: number;
  porcentajeRecuperacion: number;
  porcentajePerdida: number;
  advertencias: string[];
}

export type TipoAridoGranulometria = 'Arena' | 'Grava' | 'Base / Mixto';

export interface ValidacionModuloFinura {
  estado: 'cumple' | 'fina' | 'gruesa';
  mensajeUi: string;
  mensajePdf: string;
}

export interface GranulometriaResult {
  tamicesProcesados: TamizResultado[];
  pesoFondoG: number;
  balance: BalanceMasa;
  detalleCalculo: string;
  tipoArido?: TipoAridoGranulometria;
  moduloFinura?: number;
  moduloFinuraEvaluacion?: ValidacionModuloFinura;
  alertaPerdidaMasa?: boolean;
  // Parámetros característicos opcionales
  d10?: number;
  d30?: number;
  d60?: number;
  cu?: number; // Coeficiente de uniformidad
  cc?: number; // Coeficiente de curvatura
}

// ÚNICAMENTE los 10 tamices estándar del Módulo de Finura (ASTM C125 / C136 / NTE INEN 696):
// 3" (75 mm), 1½" (37.5 mm), ¾" (19 mm), 3/8" (9.5 mm), N° 4 (4.75 mm),
// N° 8 (2.36 mm), N° 16 (1.18 mm), N° 30 (0.60 mm), N° 50 (0.30 mm), N° 100 (0.15 mm)
// NUNCA incluye N° 200 (0.075 mm), intermedios (2", 1", 1/2", N° 10, N° 20, N° 40), ni Fondo.
const TAMICES_MODULO_FINURA_MM = [75.0, 37.5, 19.0, 9.5, 4.75, 2.36, 1.18, 0.60, 0.30, 0.15];

export function validarModuloFinuraAstmc33(mf: number): ValidacionModuloFinura {
  if (mf < 2.30) {
    return {
      estado: 'fina',
      mensajeUi: '⚠️ Arena muy fina (< 2.30)',
      mensajePdf: 'AVISO: Arena muy fina (< 2.30)',
    };
  }
  if (mf > 3.10) {
    return {
      estado: 'gruesa',
      mensajeUi: '⚠️ Arena muy gruesa (> 3.10)',
      mensajePdf: 'AVISO: Arena muy gruesa (> 3.10)',
    };
  }
  return {
    estado: 'cumple',
    mensajeUi: '✅ Cumple ASTM C33 / INEN 872 (2.30 – 3.10)',
    mensajePdf: 'Cumple ASTM C33 / INEN 872 (2.30 - 3.10)',
  };
}

function normalizarClaveTamiz(nombre: string): string {
  return nombre
    .trim()
    .toLowerCase()
    .replace(/°|º/g, '')
    .replace(/^#/, 'n')
    .replace(/^no\.?/, 'n')
    .replace(/\s+/g, '');
}

export class GranulometriaEngine {
  static deduplicarTamices(tamices: TamizEntrada[]): TamizEntrada[] {
    const unicos: TamizEntrada[] = [];
    for (const t of tamices) {
      const claveNom = normalizarClaveTamiz(t.nombre);
      const idxExistente = unicos.findIndex(
        (u) =>
          Math.abs(u.aberturaMm - t.aberturaMm) < 0.005 ||
          normalizarClaveTamiz(u.nombre) === claveNom
      );
      if (idxExistente === -1) {
        const nombreCanonico =
          Math.abs(t.aberturaMm - 0.6) < 0.005 || claveNom === 'n30' ? 'N° 30' : t.nombre;
        unicos.push({ ...t, nombre: nombreCanonico });
      } else if (unicos[idxExistente].pesoRetenidoG === 0 && t.pesoRetenidoG > 0) {
        unicos[idxExistente] = {
          ...unicos[idxExistente],
          pesoRetenidoG: t.pesoRetenidoG,
        };
      }
    }
    return unicos.sort((a, b) => b.aberturaMm - a.aberturaMm);
  }

  static calcular(
    pesoInicialSeco: number,
    tamicesEntrada: TamizEntrada[],
    pesoFondoG: number,
    tipoArido?: TipoAridoGranulometria
  ): { ok: true; value: GranulometriaResult } | { ok: false; error: string } {
    if (isNaN(pesoInicialSeco) || pesoInicialSeco <= 0.0) {
      return { ok: false, error: 'El peso inicial seco debe ser mayor que cero.' };
    }
    if (isNaN(pesoFondoG) || pesoFondoG < 0.0) {
      return { ok: false, error: 'El peso del fondo no puede ser negativo.' };
    }
    if (tamicesEntrada.some((t) => isNaN(t.pesoRetenidoG) || t.pesoRetenidoG < 0.0)) {
      return { ok: false, error: 'No se permiten pesos retenidos negativos.' };
    }

    // Deduplicación + ordenamiento estricto por abertura numérica descendente (mm)
    const tamicesOrdenados = this.deduplicarTamices(tamicesEntrada);

    const sumaRetenidoTamices = tamicesOrdenados.reduce((sum, t) => sum + t.pesoRetenidoG, 0);
    const pesoTotalRecuperado = sumaRetenidoTamices + pesoFondoG;
    const diferenciaMasa = pesoInicialSeco - pesoTotalRecuperado;
    const porcentajeRecuperacion = (pesoTotalRecuperado / pesoInicialSeco) * 100.0;
    const porcentajePerdida = ((pesoInicialSeco - pesoTotalRecuperado) / pesoInicialSeco) * 100.0;

    const advertencias: string[] = [];
    if (diferenciaMasa < 0.0) {
      advertencias.push(
        `ADVERTENCIA: El peso recuperado (${pesoTotalRecuperado.toFixed(2)} g) supera al peso inicial seco (${pesoInicialSeco.toFixed(2)} g).`
      );
    }
    const alertaPerdidaMasa = porcentajePerdida > 0.30;
    if (alertaPerdidaMasa) {
      advertencias.push(
        '⚠️ Pérdida de masa > 0.3% (Revisar balanza/tamizado según ASTM C136)'
      );
    }

    let acumulado = 0.0;
    const resultadosTamices: TamizResultado[] = [];
    const detalleLines: string[] = [
      'DETALLE DE CÁLCULO GRANULOMÉTRICO:',
      `1. Peso inicial seco (Pi) = ${pesoInicialSeco.toFixed(2)} g`,
      `2. Peso Total Recuperado (Pr) = Σ Pri + Fondo = ${sumaRetenidoTamices.toFixed(2)} + ${pesoFondoG.toFixed(2)} = ${pesoTotalRecuperado.toFixed(2)} g`,
      `3. Diferencia de masa = Pi - Pr = ${diferenciaMasa.toFixed(2)} g`,
      `4. Recuperación = (${pesoTotalRecuperado.toFixed(2)} / ${pesoInicialSeco.toFixed(2)}) * 100 = ${porcentajeRecuperacion.toFixed(2)} %`,
      `5. Pérdida = (${diferenciaMasa.toFixed(2)} / ${pesoInicialSeco.toFixed(2)}) * 100 = ${porcentajePerdida.toFixed(2)} %`,
      '',
      'DESGLOSE POR TAMIZ (Ordenado por abertura descendente):'
    ];

    for (const t of tamicesOrdenados) {
      const rInd = (t.pesoRetenidoG / pesoInicialSeco) * 100.0;
      acumulado += rInd;
      const pasa = 100.0 - acumulado;

      if (pasa < 0.0) {
        advertencias.push(
          `ADVERTENCIA: % pasa en tamiz ${t.nombre} es negativo (${pasa.toFixed(2)}%). Acumulado supera peso inicial.`
        );
      }

      resultadosTamices.push({
        nombre: t.nombre,
        aberturaMm: t.aberturaMm,
        pesoRetenidoG: t.pesoRetenidoG,
        porcentajeRetenidoInd: rInd,
        porcentajeRetenidoAcum: acumulado,
        porcentajePasa: pasa,
      });

      detalleLines.push(
        ` - ${t.nombre} (${t.aberturaMm.toFixed(3)} mm): Ret Ind = ${rInd.toFixed(2)} % | Ret Acum = ${acumulado.toFixed(2)} % | Pasa = ${pasa.toFixed(2)} %`
      );
    }

    // Módulo de Finura (MF) para Arena (agregado fino) según ASTM C125 / C136 / NTE INEN 696:
    // Suma de % retenido acumulado ÚNICAMENTE de los 10 tamices estándar (3", 1½", ¾", 3/8", N°4, N°8, N°16, N°30, N°50, N°100) / 100
    let moduloFinura: number | undefined;
    let moduloFinuraEvaluacion: ValidacionModuloFinura | undefined;
    if (tipoArido === 'Arena') {
      let sumaAcumMf = 0.0;
      for (const stdMm of TAMICES_MODULO_FINURA_MM) {
        const tol = Math.max(0.015, stdMm * 0.02);
        const encontrado = resultadosTamices.find((t) => Math.abs(t.aberturaMm - stdMm) <= tol);
        if (encontrado) {
          sumaAcumMf += encontrado.porcentajeRetenidoAcum;
        }
      }
      moduloFinura = Number((sumaAcumMf / 100.0).toFixed(2));
      moduloFinuraEvaluacion = validarModuloFinuraAstmc33(moduloFinura);
      detalleLines.push('');
      detalleLines.push('MÓDULO DE FINURA (ASTM C125 / C136 / NTE INEN 696 - Arena):');
      detalleLines.push(
        ` - Σ(% Ret. Acum. [3", 1½", ¾", 3/8", N°4, N°8, N°16, N°30, N°50, N°100]) / 100 = ${sumaAcumMf.toFixed(2)} / 100 = ${moduloFinura.toFixed(2)}`
      );
      detalleLines.push(` - Validación ASTM C33 / INEN 872: ${moduloFinuraEvaluacion.mensajeUi}`);
    }

    if (alertaPerdidaMasa) {
      detalleLines.push('');
      detalleLines.push('VERIFICACIÓN DE PÉRDIDA DE MASA (ASTM C136):');
      detalleLines.push(
        ` - ⚠️ Pérdida de masa > 0.3% (${porcentajePerdida.toFixed(2)}%). Revisar balanza/tamizado según ASTM C136.`
      );
    }

    // Cálculo opcional de D10, D30, D60 (interpolación semilogarítmica de diámetros)
    const d10 = this.interpolardx(resultadosTamices, 10);
    const d30 = this.interpolardx(resultadosTamices, 30);
    const d60 = this.interpolardx(resultadosTamices, 60);

    let cu: number | undefined;
    let cc: number | undefined;
    if (d10 && d60 && d10 > 0) {
      cu = d60 / d10;
    }
    if (d10 && d30 && d60 && d10 * d60 > 0) {
      cc = (d30 * d30) / (d60 * d10);
    }

    if (d10 && d30 && d60) {
      detalleLines.push('');
      detalleLines.push('PARÁMETROS CARACTERÍSTICOS (Curva Semilog):');
      detalleLines.push(` - D10 = ${d10.toFixed(3)} mm | D30 = ${d30.toFixed(3)} mm | D60 = ${d60.toFixed(3)} mm`);
      if (cu) detalleLines.push(` - Coef. Uniformidad (Cu = D60/D10) = ${cu.toFixed(2)}`);
      if (cc) detalleLines.push(` - Coef. Curvatura (Cc = D30² / (D60·D10)) = ${cc.toFixed(2)}`);
    }

    return {
      ok: true,
      value: {
        tamicesProcesados: resultadosTamices,
        pesoFondoG,
        balance: {
          pesoInicialSeco,
          pesoTotalRecuperado,
          diferenciaMasa,
          porcentajeRecuperacion,
          porcentajePerdida,
          advertencias,
        },
        detalleCalculo: detalleLines.join('\n'),
        tipoArido,
        moduloFinura,
        moduloFinuraEvaluacion,
        alertaPerdidaMasa,
        d10,
        d30,
        d60,
        cu,
        cc,
      },
    };
  }

  // Interpolación logarítmica para obtener el diámetro para un porcentaje dado de pasa (log10(abertura) vs % pasa)
  private static interpolardx(tamices: TamizResultado[], targetPasa: number): number | undefined {
    // Buscar puntos adyacentes
    for (let i = 0; i < tamices.length - 1; i++) {
      const p1 = tamices[i];     // mayor abertura, mayor % pasa
      const p2 = tamices[i + 1]; // menor abertura, menor % pasa
      if ((p1.porcentajePasa >= targetPasa && p2.porcentajePasa <= targetPasa) ||
          (p1.porcentajePasa <= targetPasa && p2.porcentajePasa >= targetPasa)) {
        if (p1.porcentajePasa === p2.porcentajePasa) return p1.aberturaMm;
        const logD1 = Math.log10(p1.aberturaMm);
        const logD2 = Math.log10(p2.aberturaMm);
        const fraction = (targetPasa - p2.porcentajePasa) / (p1.porcentajePasa - p2.porcentajePasa);
        const logDx = logD2 + fraction * (logD1 - logD2);
        return Math.pow(10, logDx);
      }
    }
    return undefined;
  }
}
