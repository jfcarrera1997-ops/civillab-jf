/**
 * CivilLab JF - Motor de Cálculo para Dosificación de Hormigón
 * Empresa: Hormiloja | Responsable Técnico: Ing. Juan F. Carrera
 * Normativa de Referencia: ACI 211.1 / ASTM C94
 */

import {
  TrazabilidadHumedadRef,
  LaboratorioMaterialesDosif,
} from '../types/Traceability';

export interface DosificacionMateriales {
  cementoKg: number;        // Cemento por m³ (kg)
  arenaKg: number;          // Arena / Árido fino por m³ (kg)
  gravaKg: number;          // Grava / Árido grueso por m³ (kg)
  tipoGrava?: string;       // Tipo de grava
  aguaLitros: number;       // Agua por m³ (Litros)
  plastificanteCc: number;     // Plastificante por m³ (cc o ml)
  retardanteCc: number;        // Retardante por m³ (cc o ml)
  impermeabilizanteCc?: number; // Impermeabilizante por m³ (cc o ml)
  plastificanteRealCc?: number;
  retardanteRealCc?: number;
  impermeabilizanteRealCc?: number;
  absorcionArenaPct?: number;   // Absorción Arena (%)
  densidadSssArena?: number;    // Densidad SSS Arena
  densidadSecaArena?: number;
  moduloFinuraArena?: number;
  pusArena?: number;
  pucArena?: number;
  humedadArenaPct?: number;     // Humedad Natural Arena (%)
  absorcionGravaPct?: number;   // Absorción Grava (%)
  densidadSssGrava?: number;    // Densidad SSS Grava
  densidadSecaGrava?: number;
  tamanoMaxNominalGrava?: string;
  pusGrava?: number;
  pucGrava?: number;
  humedadGravaPct?: number;     // Humedad Natural Grava (%)
  pesoEspecificoCemento?: number;
  acMaxima?: number;            // Relación a/c máxima permitida
}

export interface DosificacionInput {
  codigoMuestra: string;
  cliente: string;
  obra: string;
  ubicacionObra?: string;     // Ubicación de la obra (sector, parroquia, cantón, dirección)
  elementosAFundir: string;
  resistenciaDiseno: string;  // ej: "210 kg/cm²", "280 kg/cm²"
  volumenMezclaM3: number;    // Volumen de referencia del bache (1 m³)
  volumenTotalObraM3?: number; // Volumen total despachado a obra (ej: 11 m³)
  slumpObjetivoCm?: string;   // Asentamiento objetivo de diseño (ej: "10 ± 2 cm")
  tipoGrava: string;          // Tipo de grava utilizado
  mixer?: string;             // Conductor / Camión mixer (ej: Santiago Alvarado, Diego Chicaiza, Fernando Medina)
  materiales: DosificacionMateriales; // Cantidades por 1 m³
  elaboradoPor: string;
  empresa: string;
  observaciones?: string;
  aguaRealMaquinaL?: number;
  trazabilidadHumedad?: TrazabilidadHumedadRef;
  laboratorioMateriales?: LaboratorioMaterialesDosif;
}

export interface DosificacionResult {
  ubicacionObra?: string;
  mixer?: string;

  // Razón Agua / Cemento
  relacionAguaCemento: number;
  relacionAguaCementoFormatted: string;
  evaluacionAc: string;

  // Tipo de grava
  tipoGrava: string;

  // Cemento en sacos
  cementoSacosPorM3: number;
  cementoSacosTotal: number;

  // Cantidades (mantenemos propiedades de compatibilidad)
  cementoTotalKg: number;
  arenaTotalKg: number;
  gravaTotalKg: number;
  aguaTotalLitros: number;
  plastificanteTotalCc: number;
  retardanteTotalCc: number;
  impermeabilizanteTotalCc?: number;

  // Corrección por humedad, absorción, volumen absoluto SSS y límite a/c por 1 m³
  aguaAportadaArenaL?: number;
  aguaAportadaGravaL?: number;
  aguaRealPlantaL?: number;
  aguaRealPlantaTotalL?: number;
  arenaHumedaKgM3?: number;
  arenaHumedaTotalKg?: number;
  gravaHumedaKgM3?: number;
  gravaHumedaTotalKg?: number;
  volAbsArenaM3?: number;
  volAbsGravaM3?: number;
  acMaxima?: number;
  aguaTotalMaxPermitidaL?: number;
  aguaMaxPlantaL?: number;
  aguaMaxPlantaTotalL?: number;
  excedeAcMaxima?: boolean;
  aguaRealMaquinaL?: number;
  variacionAguaMaquinaL?: number;
  aguaTotalEfectivaL?: number;
  relacionAcEfectivaReal?: number;
  excedeAcMaximaReal?: boolean;
  porcentajeArenaAgregadoTotal?: number;

  // Dosis por saco de 50 kg de cemento
  dosisPlastificantePorSacoCc: number;
  dosisRetardantePorSacoCc: number;
  dosisImpermeabilizantePorSacoCc?: number;

  // Proporción gravimétrica (1 : x : y)
  proporcionGravimetrica: string;

  // Peso unitario teórico del hormigón fresco (kg/m³)
  pesoUnitarioTeoricoKgM3: number;
  pesoTotalBatchKg: number;

  // Trazabilidad en cascada
  volumenTotalObraM3?: number;
  slumpObjetivoCm?: string;
  trazabilidadHumedad?: TrazabilidadHumedadRef;
  laboratorioMateriales?: LaboratorioMaterialesDosif;
  plastificanteRealCc?: number;
  retardanteRealCc?: number;
  impermeabilizanteRealCc?: number;

  detalleCalculo: string;
}

export class DosificacionEngine {
  static calcular(input: DosificacionInput): { ok: true; value: DosificacionResult } | { ok: false; error: string } {
    const { materiales, volumenMezclaM3, resistenciaDiseno } = input;
    const {
      cementoKg,
      arenaKg,
      gravaKg,
      aguaLitros,
      plastificanteCc,
      retardanteCc,
      impermeabilizanteCc = 0,
      absorcionArenaPct,
      densidadSssArena,
      humedadArenaPct,
      absorcionGravaPct,
      densidadSssGrava,
      humedadGravaPct,
      acMaxima,
    } = materiales;

    if (isNaN(cementoKg) || cementoKg <= 0) {
      return { ok: false, error: 'La cantidad de cemento debe ser mayor a 0 kg/m³.' };
    }
    if (isNaN(arenaKg) || arenaKg < 0) {
      return { ok: false, error: 'La cantidad de arena no puede ser negativa.' };
    }
    if (isNaN(aguaLitros) || aguaLitros <= 0) {
      return { ok: false, error: 'El agua de mezclado debe ser mayor a 0 Litros/m³.' };
    }
    const vol = isNaN(volumenMezclaM3) || volumenMezclaM3 <= 0 ? 1 : volumenMezclaM3;

    // Corrección por humedad, absorción y volumen absoluto por bache de 1 m³
    const absArena = absorcionArenaPct ?? 0;
    const tieneHumArena = humedadArenaPct !== undefined && !isNaN(humedadArenaPct);
    const humArena = tieneHumArena ? humedadArenaPct! : 0;
    const densArena = densidadSssArena && densidadSssArena > 0 ? densidadSssArena : 2.65;

    const absGrava = absorcionGravaPct ?? 0;
    const tieneHumGrava = humedadGravaPct !== undefined && !isNaN(humedadGravaPct);
    const humGrava = tieneHumGrava ? humedadGravaPct! : 0;
    const densGrava = densidadSssGrava && densidadSssGrava > 0 ? densidadSssGrava : 2.662;

    const tieneCorreccionHumedad = tieneHumArena || tieneHumGrava;

    const aguaAportadaArenaL = tieneHumArena ? arenaKg * ((humArena - absArena) / 100) : 0;
    const aguaAportadaGravaL = tieneHumGrava ? (gravaKg || 0) * ((humGrava - absGrava) / 100) : 0;
    const aguaRealPlantaL = aguaLitros - aguaAportadaArenaL - aguaAportadaGravaL;
    const aguaRealPlantaTotalL = aguaRealPlantaL;

    const arenaHumedaKgM3 = tieneHumArena ? arenaKg * (1 + humArena / 100) : arenaKg;
    const arenaHumedaTotalKg = arenaHumedaKgM3;
    const gravaHumedaKgM3 = tieneHumGrava ? (gravaKg || 0) * (1 + humGrava / 100) : (gravaKg || 0);
    const gravaHumedaTotalKg = gravaHumedaKgM3;

    const volAbsArenaM3 = arenaKg / (densArena * 1000);
    const volAbsGravaM3 = (gravaKg || 0) / (densGrava * 1000);

    // Relación a/c real efectiva
    const ac = (aguaRealPlantaL + aguaAportadaArenaL + aguaAportadaGravaL) / cementoKg;
    const acFormatted = ac.toFixed(3);

    const acMaxVal = acMaxima !== undefined && acMaxima > 0 ? acMaxima : undefined;
    const aguaTotalMaxPermitidaL = acMaxVal !== undefined ? cementoKg * acMaxVal : undefined;
    const aguaMaxPlantaL =
      aguaTotalMaxPermitidaL !== undefined
        ? aguaTotalMaxPermitidaL - aguaAportadaArenaL - aguaAportadaGravaL
        : undefined;
    const aguaMaxPlantaTotalL = aguaMaxPlantaL;
    const excedeAcMaxima =
      aguaMaxPlantaL !== undefined ? aguaRealPlantaL > aguaMaxPlantaL + 1e-6 : false;

    const aguaRealMaquinaL =
      input.aguaRealMaquinaL !== undefined && !isNaN(input.aguaRealMaquinaL)
        ? input.aguaRealMaquinaL
        : aguaRealPlantaL;
    const variacionAguaMaquinaL = aguaRealMaquinaL - aguaRealPlantaL;
    const aguaTotalEfectivaL = aguaRealMaquinaL + aguaAportadaArenaL + aguaAportadaGravaL;
    const relacionAcEfectivaReal = cementoKg > 0 ? aguaTotalEfectivaL / cementoKg : 0;
    const excedeAcMaximaReal =
      acMaxVal !== undefined ? relacionAcEfectivaReal > acMaxVal + 1e-6 : false;
    const totalAgregadosKg = arenaKg + (gravaKg || 0);
    const porcentajeArenaAgregadoTotal =
      totalAgregadosKg > 0 ? (arenaKg / totalAgregadosKg) * 100 : 0;

    let evaluacionAc = 'Estándar estructural ACI';
    if (ac < 0.45) {
      evaluacionAc = 'Alta resistencia / Baja permeabilidad (Durabilidad severa ACI)';
    } else if (ac <= 0.55) {
      evaluacionAc = 'Estructural estándar de calidad (Uso general Hormiloja)';
    } else {
      evaluacionAc = 'Relación a/c elevada. Verificar resistencia a 28 días en rotura';
    }

    // Cemento en sacos de 50 kg
    const sacosPorM3 = cementoKg / 50.0;
    const sacosTotal = sacosPorM3 * vol;

    // Totales por bache de 1 m³ (expresión por 1 m³)
    const cementoTotalKg = cementoKg * vol;
    const arenaTotalKg = arenaKg * vol;
    const gravaTotalKg = (gravaKg || 0) * vol;
    const aguaTotalLitros = aguaLitros * vol;
    const plastificanteTotalCc = (plastificanteCc || 0) * vol;
    const retardanteTotalCc = (retardanteCc || 0) * vol;
    const impermeabilizanteTotalCc = (impermeabilizanteCc || 0) * vol;

    // Dosis de aditivo por saco de cemento
    const dosisPlastificantePorSacoCc = sacosPorM3 > 0 ? (plastificanteCc || 0) / sacosPorM3 : 0;
    const dosisRetardantePorSacoCc = sacosPorM3 > 0 ? (retardanteCc || 0) / sacosPorM3 : 0;
    const dosisImpermeabilizantePorSacoCc = sacosPorM3 > 0 ? (impermeabilizanteCc || 0) / sacosPorM3 : 0;

    // Proporción gravimétrica 1 : arena/cemento : grava/cemento
    const propArena = cementoKg > 0 ? (arenaKg / cementoKg).toFixed(2) : '0';
    const propGrava = cementoKg > 0 ? ((gravaKg || 0) / cementoKg).toFixed(2) : '0';
    const proporcionGravimetrica = `1 : ${propArena} : ${propGrava} (a/c = ${acFormatted})`;

    // Densidad teórica fresca por 1 m³
    const pesoUnitarioTeoricoKgM3 = cementoKg + arenaKg + (gravaKg || 0) + aguaLitros;
    const pesoTotalBatchKg = pesoUnitarioTeoricoKgM3 * vol;

    const tipoGrava = input.tipoGrava || materiales.tipoGrava || 'Grava (Árido Grueso)';

    const lineasDetalle = [
      '1. DISEÑO BASE POR BACHE DE 1 M³:',
      `   • Cemento HE: ${cementoKg.toFixed(1)} kg/m³`,
      `   • Arena (base seca): ${arenaKg.toFixed(1)} kg/m³`,
      `   • Grava (base seca): ${(gravaKg || 0).toFixed(1)} kg/m³`,
      `   • Agua de diseño: ${aguaLitros.toFixed(1)} L/m³`,
      `   • Relación a/c resultante: ${ac.toFixed(2)}`,
      '',
      '2. ADITIVOS LÍQUIDOS POR 1 M³:',
      `   • Plastificante: ${((plastificanteCc || 0) / 1000).toFixed(2)} L/m³`,
      `   • Retardante: ${((retardanteCc || 0) / 1000).toFixed(2)} L/m³`,
      `   • Impermeabilizante: ${((impermeabilizanteCc || 0) / 1000).toFixed(2)} L/m³`,
      '',
      `   • Resistencia de diseño especificada: ${resistenciaDiseno}`,
    ];

    if (tieneCorreccionHumedad) {
      const signoVar = variacionAguaMaquinaL >= 0 ? '+' : '';
      lineasDetalle.push(
        '',
        '3. VALORES FINALES DE OPERACIÓN EN PLANTA (1 M³):',
        `   • Agua Real a colocar en Planta: ${aguaRealPlantaL.toFixed(1)} L/m³`,
        `   • Arena en Balanza: ${arenaHumedaKgM3.toFixed(1)} kg/m³`,
        `   • Grava en Balanza: ${gravaHumedaKgM3.toFixed(1)} kg/m³`,
        `   • % Arena / Agregado Total: ${porcentajeArenaAgregadoTotal.toFixed(1)}%`
      );
      if (acMaxVal !== undefined && aguaMaxPlantaL !== undefined) {
        lineasDetalle.push(
          `   • Agua Máxima Permitida en Planta (a/c máx ${acMaxVal.toFixed(2)}): ${aguaMaxPlantaL.toFixed(1)} L/m³`,
          `     Estado límite a/c: ${excedeAcMaxima ? 'ADVERTENCIA: EXCEDE LÍMITE a/c' : 'CUMPLE LÍMITE a/c'}`
        );
      }
      lineasDetalle.push(
        '',
        '4. REGISTRO DE AGUA REAL EN MÁQUINA (1 M³):',
        `   • Agua Real Ingresada a la Máquina: ${aguaRealMaquinaL.toFixed(1)} L/m³`,
        `   • Variación de Agua: ${signoVar}${variacionAguaMaquinaL.toFixed(1)} L/m³`,
        `   • Agua Total Efectiva en Mezcla: ${aguaTotalEfectivaL.toFixed(1)} L/m³`,
        `   • Relación a/c Efectiva Real: ${relacionAcEfectivaReal.toFixed(2)}${excedeAcMaximaReal ? ' (⚠️ EXCEDE a/c MÁXIMA)' : ''}`
      );
    }

    lineasDetalle.push(
      '   * Fórmula vinculada como patrón para contraste con Probetas (ASTM C31) y Roturas (ASTM C39).'
    );

    const detalle = lineasDetalle.join('\n');

    return {
      ok: true,
      value: {
        ubicacionObra: input.ubicacionObra,
        relacionAguaCemento: ac,
        relacionAguaCementoFormatted: acFormatted,
        evaluacionAc,
        tipoGrava,
        cementoSacosPorM3: sacosPorM3,
        cementoSacosTotal: sacosTotal,
        cementoTotalKg,
        arenaTotalKg,
        gravaTotalKg,
        aguaTotalLitros,
        plastificanteTotalCc,
        retardanteTotalCc,
        impermeabilizanteTotalCc,
        aguaAportadaArenaL,
        aguaAportadaGravaL,
        aguaRealPlantaL,
        aguaRealPlantaTotalL,
        arenaHumedaKgM3,
        arenaHumedaTotalKg,
        gravaHumedaKgM3,
        gravaHumedaTotalKg,
        volAbsArenaM3,
        volAbsGravaM3,
        acMaxima: acMaxVal,
        aguaTotalMaxPermitidaL,
        aguaMaxPlantaL,
        aguaMaxPlantaTotalL,
        excedeAcMaxima,
        aguaRealMaquinaL,
        variacionAguaMaquinaL,
        aguaTotalEfectivaL,
        relacionAcEfectivaReal,
        excedeAcMaximaReal,
        porcentajeArenaAgregadoTotal,
        dosisPlastificantePorSacoCc,
        dosisRetardantePorSacoCc,
        dosisImpermeabilizantePorSacoCc,
        proporcionGravimetrica,
        pesoUnitarioTeoricoKgM3,
        pesoTotalBatchKg,
        volumenTotalObraM3: input.volumenTotalObraM3,
        slumpObjetivoCm: input.slumpObjetivoCm,
        trazabilidadHumedad: input.trazabilidadHumedad,
        laboratorioMateriales: input.laboratorioMateriales,
        plastificanteRealCc: materiales.plastificanteRealCc ?? plastificanteCc,
        retardanteRealCc: materiales.retardanteRealCc ?? retardanteCc,
        impermeabilizanteRealCc: materiales.impermeabilizanteRealCc ?? impermeabilizanteCc,
        detalleCalculo: detalle,
      },
    };
  }
}
