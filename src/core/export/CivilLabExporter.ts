/**
 * CivilLab JF - Exportador Oficial de Informes Técnicos de Calidad
 * Empresa Productora de Hormigón: Hormiloja
 * Responsable Técnico: Ing. Juan F. Carrera (o personalizado)
 * Generación de PDF (jsPDF) y CSV/Excel conformes a ASTM C136, ASTM D2216, ASTM C31 y ASTM C143
 */
import jsPDF from 'jspdf';
import { HumedadResult } from '../math/HumedadEngine';
import {
  GranulometriaResult,
  TamizResultado,
  validarModuloFinuraAstmc33,
} from '../math/GranulometriaEngine';
import { AbramsResult } from '../math/ConoAbramsEngine';
import { DosificacionInput, DosificacionResult } from '../math/DosificacionEngine';
import { AbsorcionResult } from '../math/AbsorcionEngine';
import { FotoRegistro } from '../storage/HistoryStorage';
import { PhotoStorage } from '../storage/PhotoStorage';
import { InformesFolderStorage } from '../storage/InformesFolderStorage';
import {
  formatearFechaDMY,
  formatearFechaHoraDMY,
  formatearFechaHoraGuionDMY,
} from '../utils/dateFormatter';
import { compartirPdfNativoCapacitor, exportarExcelDesdeCsv } from '../utils/shareReport';
import { normalizarNombreConductor, traducirConductorSiLegacy } from '../utils/conductoresMixer';
import { normalizarClienteClave } from '../utils/traceabilityHelpers';

import {
  TrazabilidadHumedadRef,
  TrazabilidadDosificacionSnapshot,
  TrazabilidadAbramsSnapshot,
} from '../types/Traceability';

export interface HumedadPdfMetaExtra {
  acopioProcedencia?: string;
  condicionClimatica?: string;
  pesoTaraG?: number;
  pesoHumedoG?: number;
  pesoSecoG?: number;
  absorcionReferenciaPct?: number;
  modificaciones?: string[];
}

export interface AbramsPdfMetaExtra {
  codigoDosificacion?: string;
  temperaturaHormigonC?: number;
  asentamientoObjetivoCm?: string;
  trazabilidadHumedad?: TrazabilidadHumedadRef;
  trazabilidadDosificacion?: TrazabilidadDosificacionSnapshot;
  modificaciones?: string[];
}

export interface DensidadFrescoData {
  habilitada: boolean;
  probetaId: string;
  probetaLetra: string;
  metodoPesaje: 'tara_y_muestra' | 'balanza_tarada';
  pesoMoldeVacioG?: number;
  pesoMoldeMasHormigonG?: number;
  pesoNetoHormigonG: number;
  volumenCm3: number;
  volumenM3: number;
  densidadKgM3: number;
  densidadGCm3: number;
  fueraDeRangoNormal: boolean;
}

export interface MoldeoProbetasData {
  codigoMuestra: string;
  cliente?: string;
  obra?: string;
  ubicacionObra?: string;
  elementosAFundir: string;
  volumenRequeridoM3?: string | number;
  mixer: string;
  tipoCilindro: '15x30 cm' | '10x20 cm' | '15 cm' | '30 cm' | string;
  cantidadProbetas: number;
  resistenciaDiseno?: string;
  fechaHora: string;
  modificaciones?: string[];
  observaciones?: string;
  elaboradoPor?: string;
  empresaElaboradora?: string;
  fotos?: FotoRegistro[];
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
    impermeabilizanteCc?: number;
    relacionAguaCemento?: string;
  };
  codigoAbrams?: string;
  densidadFresco?: DensidadFrescoData;
  trazabilidadHumedad?: TrazabilidadHumedadRef;
  trazabilidadDosificacion?: TrazabilidadDosificacionSnapshot;
  trazabilidadAbrams?: TrazabilidadAbramsSnapshot;
}

export interface ProbetaRoturaResultado {
  probetaId: string;
  edadDias: number;
  fechaRotura: string;
  diametroMm?: number;
  alturaMm?: number;
  cargaKn?: number;
  resistenciaCalculadaKgCm2: number;
  resistenciaCalculadaMpa: number;
  resistenciaDisenoKgCm2: number;
  porcentajeCumplimiento: number;
  tipoFalla: string;
  cumple: boolean;
  observaciones?: string;
}

export interface RoturasEnsayoData {
  codigoEnsayo: string;
  codigoMuestraProbeta: string;
  cliente: string;
  obra?: string;
  ubicacionObra?: string;
  elementosAFundir: string;
  volumenM3?: string | number;
  tipoCilindro: string;
  fechaMoldeo: string;
  fechaEnsayo: string;
  mixer: string;
  resistenciaDiseno: string;
  codigoDosificacion?: string;
  tipoGrava?: string;
  materialesDosificacion?: {
    cementoKg?: number;
    arenaKg?: number;
    gravaKg?: number;
    tipoGrava?: string;
    aguaLitros?: number;
    plastificanteCc?: number;
    retardanteCc?: number;
    impermeabilizanteCc?: number;
    relacionAguaCemento?: string;
  };
  dosificacionResumen?: string;
  probetas: ProbetaRoturaResultado[];
  promedioResistenciaKgCm2: number;
  promedioResistenciaMpa: number;
  promedioPorcentajeCumplimiento: number;
  dictamenCalidad: string;
  elaboradoPor: string;
  empresa: string;
  modificaciones?: string[];
  observaciones?: string;
  fotos?: FotoRegistro[];
  codigoAbrams?: string;
  trazabilidadHumedad?: TrazabilidadHumedadRef;
  trazabilidadDosificacion?: TrazabilidadDosificacionSnapshot;
  trazabilidadAbrams?: TrazabilidadAbramsSnapshot;
}

/**
 * Normaliza y devuelve las especificaciones geométricas exactas de los moldes cilíndricos
 * según ASTM C31 y ASTM C39, corrigiendo cualquier selección invertida previa.
 */
export function normalizarTipoCilindro(tipo?: string): {
  codigo: '15x30 cm' | '10x20 cm';
  etiqueta: string;
  diametroMm: number;
  alturaMm: number;
  areaCm2: number;
} {
  const t = (tipo || '').toLowerCase();
  if (t.includes('10x20') || t.includes('10 x 20') || t.includes('100') || t === '30 cm') {
    return {
      codigo: '10x20 cm',
      etiqueta: 'Probeta de 10x20 cm (100 x 200 mm)',
      diametroMm: 100,
      alturaMm: 200,
      areaCm2: 78.54,
    };
  }
  return {
    codigo: '15x30 cm',
    etiqueta: 'Probeta de 15x30 cm (150 x 300 mm)',
    diametroMm: 150,
    alturaMm: 300,
    areaCm2: 176.71,
  };
}

/**
 * Retorna el volumen nominal de molde cilíndrico para cálculo de densidad fresca (ASTM C138)
 */
export function obtenerVolumenNominalCilindroC138(tipo?: string): {
  codigoMolde: '15x30 cm' | '10x20 cm';
  volumenCm3: number;
  volumenM3: number;
} {
  const info = normalizarTipoCilindro(tipo);
  if (info.codigo === '10x20 cm') {
    return {
      codigoMolde: '10x20 cm',
      volumenCm3: 1570.80,
      volumenM3: 0.0015708,
    };
  }
  return {
    codigoMolde: '15x30 cm',
    volumenCm3: 5301.44,
    volumenM3: 0.0053014,
  };
}

export function esFotoDensidadProbeta(foto: FotoRegistro): boolean {
  if (!foto) return false;
  if (foto.grupo === 'densidad') return true;
  if (foto.grupo === 'moldeo') return false;
  const cat = (foto.categoria || '').trim();
  return cat === 'Molde + Hormigón en Balanza' || cat === 'Molde Vacío (Tara)';
}

export function clasificarFotosProbetas(fotos?: FotoRegistro[]): {
  fotosMoldeo: FotoRegistro[];
  fotosDensidad: FotoRegistro[];
} {
  const lista = Array.isArray(fotos) ? fotos : [];
  const fotosMoldeo: FotoRegistro[] = [];
  const fotosDensidad: FotoRegistro[] = [];
  for (const f of lista) {
    if (esFotoDensidadProbeta(f)) {
      fotosDensidad.push(f);
    } else {
      fotosMoldeo.push(f);
    }
  }
  return { fotosMoldeo, fotosDensidad };
}

export class CivilLabExporter {
  public static readonly EMPRESA_DEFECTO = 'Hormiloja';
  public static readonly RESPONSABLE_DEFECTO = 'Ing. Juan F. Carrera';

  public static detectImageFormat(dataUrl?: string): 'PNG' | 'WEBP' | 'JPEG' {
    if (!dataUrl) return 'JPEG';
    const lower = dataUrl.slice(0, 40).toLowerCase();
    if (lower.includes('image/png')) return 'PNG';
    if (lower.includes('image/webp')) return 'WEBP';
    return 'JPEG';
  }

  public static formatUltimaModificacion(modificaciones?: string[]): string | null {
    if (!modificaciones || modificaciones.length === 0) return null;
    const ultima = modificaciones[modificaciones.length - 1];
    return ultima ? formatearFechaHoraGuionDMY(ultima) : null;
  }

  private static async exportarPdfSegunPlataforma(
    doc: jsPDF,
    nombreArchivo: string,
    meta: { modulo: string; codigoMuestra?: string; cliente?: string }
  ): Promise<void> {
    const isNative =
      typeof window !== 'undefined' &&
      (window as any).Capacitor?.isNativePlatform?.();

    if (isNative) {
      const pdfBlob = doc.output('blob');
      try {
        await InformesFolderStorage.guardarPdf(doc, nombreArchivo, {
          ...meta,
          soloArchivar: true,
        });
      } catch (e) {
        console.warn('Error archivando copia interna en nativo:', e);
      }
      await compartirPdfNativoCapacitor(pdfBlob, nombreArchivo);
      return;
    }

    await InformesFolderStorage.guardarPdf(doc, nombreArchivo, meta);
  }

  private static deduplicarTamicesResultado(tamices: TamizResultado[]): TamizResultado[] {
    const unicos: TamizResultado[] = [];
    const norm = (s: string) =>
      s.trim().toLowerCase().replace(/°|º/g, '').replace(/^#/, 'n').replace(/^no\.?/, 'n').replace(/\s+/g, '');
    for (const t of tamices) {
      const clave = norm(t.nombre);
      const idx = unicos.findIndex(
        (u) => Math.abs(u.aberturaMm - t.aberturaMm) < 0.005 || norm(u.nombre) === clave
      );
      if (idx === -1) {
        const nombreCanon = Math.abs(t.aberturaMm - 0.6) < 0.005 || clave === 'n30' ? 'N° 30' : t.nombre;
        unicos.push({ ...t, nombre: nombreCanon });
      } else if (unicos[idx].pesoRetenidoG === 0 && t.pesoRetenidoG > 0) {
        unicos[idx] = { ...t };
      }
    }
    return unicos.sort((a, b) => b.aberturaMm - a.aberturaMm);
  }

  private static checkPageSpace(
    doc: jsPDF,
    currentY: number,
    neededH: number,
    tituloContinuacion = 'CONTINUACIÓN DEL INFORME TÉCNICO'
  ): number {
    if (currentY + neededH <= 755) return currentY;
    doc.addPage();
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`CIVILLAB JF • ${tituloContinuacion}`, 40, 22);
    return 52;
  }

  private static stampMainFooters(doc: jsPDF, mainPageCount: number, text: string): void {
    for (let p = 1; p <= mainPageCount; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`${text}${mainPageCount > 1 ? ` • Página ${p} de ${mainPageCount}` : ''}`, 40, 785);
    }
  }

  private static drawTrazabilidadDespachoBox(
    doc: jsPDF,
    startY: number,
    params: {
      humedad?: TrazabilidadHumedadRef;
      humedadFallbackArenaPct?: number;
      humedadFallbackGravaPct?: number;
      dosificacion?: TrazabilidadDosificacionSnapshot;
      dosificacionCodigoFallback?: string;
      clienteFallback?: string;
      ubicacionFallback?: string;
      elementosFallback?: string;
      fcFallback?: string;
      volumenObraFallback?: string | number;
      abrams?: TrazabilidadAbramsSnapshot;
      omitirVolumenObra?: boolean;
    }
  ): number {
    const {
      humedad,
      humedadFallbackArenaPct,
      humedadFallbackGravaPct,
      dosificacion,
      dosificacionCodigoFallback,
      clienteFallback,
      ubicacionFallback,
      elementosFallback,
      fcFallback,
      volumenObraFallback,
      abrams,
      omitirVolumenObra = false,
    } = params;

    const arenaRef = humedad?.arena;
    const gravaRef = humedad?.grava;
    const humArenaVal =
      arenaRef?.humedadPct ??
      humedadFallbackArenaPct ??
      dosificacion?.laboratorio?.humedadArenaPct;
    const humGravaVal =
      gravaRef?.humedadPct ??
      humedadFallbackGravaPct ??
      dosificacion?.laboratorio?.humedadGravaPct;

    const textoArena = arenaRef
      ? `Arena (${arenaRef.codigoMuestra} | ${formatearFechaHoraDMY(arenaRef.fechaHora)}): Humedad = ${arenaRef.humedadPct.toFixed(2)}%${arenaRef.acopioProcedencia ? ` | Acopio: ${arenaRef.acopioProcedencia}` : ''}${arenaRef.condicionClimatica ? ` | Clima: ${arenaRef.condicionClimatica}` : ''}`
      : humArenaVal !== undefined
        ? `Arena (Humedad registrada en dosificación): ${Number(humArenaVal).toFixed(2)} %`
        : 'Arena: Humedad no registrada';

    const textoGrava = gravaRef
      ? `Grava (${gravaRef.codigoMuestra} | ${formatearFechaHoraDMY(gravaRef.fechaHora)}): Humedad = ${gravaRef.humedadPct.toFixed(2)}%${gravaRef.acopioProcedencia ? ` | Acopio: ${gravaRef.acopioProcedencia}` : ''}${gravaRef.condicionClimatica ? ` | Clima: ${gravaRef.condicionClimatica}` : ''}`
      : humGravaVal !== undefined
        ? `Grava (Humedad registrada en dosificación): ${Number(humGravaVal).toFixed(2)} %`
        : 'Grava: Humedad no registrada';

    const codDosif = dosificacion?.codigoDosificacion || dosificacionCodigoFallback;
    const cli = dosificacion?.cliente || clienteFallback || 'No especificado';
    const ubi = dosificacion?.ubicacionObra || ubicacionFallback || 'No indicada';
    const elem = dosificacion?.elementosAFundir || elementosFallback || 'No especificados';
    const fc = dosificacion?.resistenciaDiseno || fcFallback || '210 kg/cm²';
    const volObraVal = dosificacion?.volumenTotalObraM3 ?? (volumenObraFallback ? parseFloat(String(volumenObraFallback)) : undefined);
    const volObraStr = volObraVal && !isNaN(volObraVal) ? `${volObraVal} m³` : 'No especificado';
    const slumpObjStr = dosificacion?.slumpObjetivoCm;
    const volSegment = omitirVolumenObra
      ? 'Base: Bache 1 m³'
      : `Volumen Total de Obra: ${volObraStr} | Base: Bache 1 m³`;

    const linesHum1 = doc.splitTextToSize(`• ${textoArena}`, 495) as string[];
    const linesHum2 = doc.splitTextToSize(`• ${textoGrava}`, 495) as string[];

    const dosifTexto = codDosif
      ? `Dosificación ${codDosif} (${dosificacion?.fechaHora ? formatearFechaHoraGuionDMY(dosificacion.fechaHora) : 'Vigente'}) • Cliente: ${cli} • Obra/Elem: ${elem} (${ubi}) • f'c: ${fc} • ${volSegment}${slumpObjStr ? ` • Slump Obj: ${slumpObjStr}` : ''}`
      : `Cliente: ${cli} • Obra/Elem: ${elem} (${ubi}) • f'c: ${fc} • ${volSegment}${slumpObjStr ? ` • Slump Obj: ${slumpObjStr}` : ''}`;
    const linesDosif = doc.splitTextToSize(`• ${dosifTexto}`, 495) as string[];

    const abrMixer = traducirConductorSiLegacy(abrams?.mixer);
    const linesAbrams = abrams
      ? (doc.splitTextToSize(
          `• Cono de Abrams (${abrams.codigoAbrams} | ${formatearFechaHoraGuionDMY(abrams.fechaHora)}): Asentamiento Obtenido = ${abrams.asentamientoObtenidoCm.toFixed(1)} cm (${abrams.asentamientoObtenidoMm.toFixed(0)} mm) — ${abrams.consistencia}${abrMixer ? ` | Conductor: ${abrMixer}` : ''}`,
          495
        ) as string[])
      : [];

    const totalLines = linesHum1.length + linesHum2.length + linesDosif.length + linesAbrams.length;
    const boxH = 28 + totalLines * 11.5 + 10;

    const y = this.checkPageSpace(doc, startY, boxH + 8);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40, y, 515, boxH, 5, 5, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(1);
    doc.roundedRect(40, y, 515, boxH, 5, 5, 'D');

    doc.setFillColor(30, 41, 59);
    doc.roundedRect(40, y, 515, 20, 4, 4, 'F');
    doc.rect(40, y + 12, 515, 8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('TRAZABILIDAD DEL DESPACHO (PLANTA -> DOSIFICACIÓN -> OBRA -> LABORATORIO)', 50, y + 13);

    let cy = y + 31;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);

    doc.text(linesHum1, 48, cy);
    cy += linesHum1.length * 11.5;
    doc.text(linesHum2, 48, cy);
    cy += linesHum2.length * 11.5;

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(linesDosif, 48, cy);
    cy += linesDosif.length * 11.5;

    if (linesAbrams.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(180, 83, 9);
      doc.text(linesAbrams, 48, cy);
    }

    return y + boxH + 10;
  }

  private static drawAguaRealMaquinaDosifRedBox(
    doc: jsPDF,
    startY: number,
    params: {
      aguaMaquinaL: number;
      aguaPlantaL: number;
    }
  ): number {
    const { aguaMaquinaL, aguaPlantaL } = params;
    const diferencia = aguaMaquinaL - aguaPlantaL;
    const boxH = 74;

    const y = this.checkPageSpace(doc, startY, boxH + 8);
    doc.setFillColor(254, 226, 226);
    doc.roundedRect(40, y, 515, boxH, 5, 5, 'F');
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(1.8);
    doc.roundedRect(40, y, 515, boxH, 5, 5, 'D');

    doc.setTextColor(153, 27, 27);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('RESULTADO CRÍTICO DE CONTROL EN PLANTA (BACHE 1 m³):', 52, y + 16);

    doc.setTextColor(185, 28, 28);
    doc.setFontSize(17);
    doc.text(`AGUA REAL INGRESADA EN MÁQUINA: ${aguaMaquinaL.toFixed(1)} L/m³`, 52, y + 40);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(127, 29, 29);
    doc.text(
      `Agua Pedida por Planta (según humedad): ${aguaPlantaL.toFixed(1)} L/m³   |   Diferencia: ${diferencia >= 0 ? '+' : ''}${diferencia.toFixed(1)} L/m³`,
      52,
      y + 60
    );

    doc.setLineWidth(1);
    return y + boxH + 12;
  }

  private static drawAguaIngresadaMaquinaSimpleRedBox(
    doc: jsPDF,
    startY: number,
    aguaMaquinaL: number
  ): number {
    const boxH = 54;
    const y = this.checkPageSpace(doc, startY, boxH + 8);
    doc.setFillColor(254, 226, 226);
    doc.roundedRect(40, y, 515, boxH, 5, 5, 'F');
    doc.setDrawColor(220, 38, 38);
    doc.setLineWidth(1.8);
    doc.roundedRect(40, y, 515, boxH, 5, 5, 'D');

    doc.setTextColor(153, 27, 27);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('CONTROL DE AGUA DE MEZCLADO (BACHE 1 m³):', 52, y + 16);

    doc.setTextColor(185, 28, 28);
    doc.setFontSize(16);
    doc.text(`Agua Ingresada en Máquina: ${aguaMaquinaL.toFixed(1)} L/m³`, 52, y + 40);

    doc.setLineWidth(1);
    return y + boxH + 10;
  }

  private static drawDosificacionVinculada1M3Table(
    doc: jsPDF,
    startY: number,
    titulo: string,
    dosifSnap?: TrazabilidadDosificacionSnapshot,
    matFallback?: {
      cementoKg?: number;
      arenaKg?: number;
      gravaKg?: number;
      tipoGrava?: string;
      plastificanteCc?: number;
      retardanteCc?: number;
      impermeabilizanteCc?: number;
    },
    tipoGravaFallback?: string
  ): number {
    const cemKg = dosifSnap?.cementoKg ?? matFallback?.cementoKg ?? 0;
    const arenaBalanzaKg = dosifSnap?.arenaHumedaKgM3 ?? dosifSnap?.arenaKg ?? matFallback?.arenaKg ?? 0;
    const gravaBalanzaKg = dosifSnap?.gravaHumedaKgM3 ?? dosifSnap?.gravaKg ?? matFallback?.gravaKg ?? 0;
    const tGrava = dosifSnap?.tipoGrava || matFallback?.tipoGrava || tipoGravaFallback || '25.00 mm (1")';

    const plastL = ((dosifSnap?.plastificanteRealCc ?? dosifSnap?.plastificanteCc ?? matFallback?.plastificanteCc ?? 0) / 1000);
    const retL = ((dosifSnap?.retardanteRealCc ?? dosifSnap?.retardanteCc ?? matFallback?.retardanteCc ?? 0) / 1000);
    const impL = ((dosifSnap?.impermeabilizanteRealCc ?? dosifSnap?.impermeabilizanteCc ?? matFallback?.impermeabilizanteCc ?? 0) / 1000);

    const filas = [
      {
        mat: 'Cemento (Tipo HE)',
        dosis: cemKg > 0 ? `${cemKg.toFixed(1)} kg/m³` : 'No registrado',
        ref: cemKg > 0 ? `${(cemKg / 50).toFixed(2)} sacos (50 kg)` : '-',
      },
      {
        mat: 'Arena (Peso real en balanza)',
        dosis: arenaBalanzaKg > 0 ? `${arenaBalanzaKg.toFixed(1)} kg/m³` : 'No registrado',
        ref: dosifSnap?.laboratorio?.codigoArena ? `Cód. ${dosifSnap.laboratorio.codigoArena}` : 'Árido Fino',
      },
      {
        mat: `Grava (${tGrava} - Peso real en balanza)`,
        dosis: gravaBalanzaKg > 0 ? `${gravaBalanzaKg.toFixed(1)} kg/m³` : 'No registrado',
        ref: dosifSnap?.laboratorio?.codigoGrava ? `Cód. ${dosifSnap.laboratorio.codigoGrava}` : 'Árido Grueso',
      },
      {
        mat: 'Superplastificante',
        dosis: `${plastL.toFixed(2)} L/m³`,
        ref: `${(plastL * 1000).toFixed(0)} cc/m³`,
      },
      {
        mat: 'Retardante',
        dosis: `${retL.toFixed(2)} L/m³`,
        ref: `${(retL * 1000).toFixed(0)} cc/m³`,
      },
      {
        mat: 'Impermeabilizante',
        dosis: impL > 0 ? `${impL.toFixed(2)} L/m³` : '0.00 L/m³ (No utilizado)',
        ref: impL > 0 ? `${(impL * 1000).toFixed(0)} cc/m³` : 'Sin dosificación',
      },
    ];

    const tableH = 22 + 18 + filas.length * 17;
    let y = this.checkPageSpace(doc, startY, tableH + 10);

    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(titulo, 40, y);
    y += 8;

    doc.setFillColor(30, 41, 59);
    doc.rect(40, y, 515, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('MATERIAL / ADITIVO', 48, y + 12);
    doc.text('DOSIS POR 1 m³', 295, y + 12);
    doc.text('OBSERVACIÓN / REFERENCIA', 415, y + 12);
    y += 18;

    filas.forEach((f, idx) => {
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, y, 515, 17, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(40, y, 515, 17, 'D');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(f.mat, 48, y + 12);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(f.dosis, 295, y + 12);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(f.ref, 415, y + 12);
      y += 17;
    });

    return y + 12;
  }

  /**
   * Dibuja la curva granulométrica logarítmica con líneas vectoriales en jsPDF
   */
  public static dibujarCurvaGranulometricaPdf(
    doc: jsPDF,
    result: GranulometriaResult,
    chartX: number,
    chartY: number,
    chartW: number,
    chartH: number
  ): void {
    // Fondo del gráfico
    doc.setFillColor(255, 255, 255);
    doc.rect(chartX, chartY, chartW, chartH, 'F');
    doc.setDrawColor(203, 213, 225); // Slate-300
    doc.setLineWidth(1);
    doc.rect(chartX, chartY, chartW, chartH, 'D');

    // Título del gráfico
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text('CURVA GRANULOMÉTRICA LOGARÍTMICA (ASTM C136)', chartX + 10, chartY - 6);

    // Rango logarítmico para eje X (mm): desde 0.05 mm (#200 = 0.075 mm) hasta 100 mm
    const minX = 0.05;
    const maxX = 100;
    const logMin = Math.log10(minX); // ~ -1.301
    const logMax = Math.log10(maxX); // 2.0
    const logRange = logMax - logMin;

    const calcX = (mm: number) => {
      const clamped = Math.max(minX, Math.min(maxX, mm));
      const ratio = (Math.log10(clamped) - logMin) / logRange;
      return chartX + ratio * chartW;
    };

    const calcY = (porcentajePasa: number) => {
      const clamped = Math.max(0, Math.min(100, porcentajePasa));
      return chartY + chartH - (clamped / 100) * chartH;
    };

    // Cuadrícula Horizontal (% Que Pasa: 0, 20, 40, 60, 80, 100)
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);

    for (let p = 0; p <= 100; p += 20) {
      const yLine = calcY(p);
      doc.setDrawColor(p === 0 || p === 100 ? 148 : 226, p === 0 || p === 100 ? 163 : 232, p === 0 || p === 100 ? 184 : 240);
      doc.setLineWidth(p === 0 || p === 100 ? 0.8 : 0.4);
      doc.line(chartX, yLine, chartX + chartW, yLine);
      doc.text(`${p}%`, chartX - 16, yLine + 2.5);
    }

    // Cuadrícula Vertical Logarítmica (décadas y subdivisiones)
    const decadas = [0.1, 1, 10, 100];
    const subValores = [
      0.06, 0.08,
      0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9,
      2, 3, 4, 5, 6, 7, 8, 9,
      20, 30, 40, 50, 60, 70, 80, 90,
    ];

    // Líneas secundarias tenues
    doc.setDrawColor(241, 245, 249);
    doc.setLineWidth(0.3);
    for (const val of subValores) {
      if (val >= minX && val <= maxX) {
        const xPos = calcX(val);
        doc.line(xPos, chartY, xPos, chartY + chartH);
      }
    }

    // Décadas principales
    for (const d of decadas) {
      const xPos = calcX(d);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.6);
      doc.line(xPos, chartY, xPos, chartY + chartH);
      doc.text(`${d}`, xPos - 4, chartY + chartH + 9);
    }

    // Rótulo del eje X
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Abertura de Tamiz (mm) [Escala Logarítmica]', chartX + chartW / 2 - 50, chartY + chartH + 18);

    // Dibujar Curva Granulométrica
    // Ordenar tamices de menor a mayor abertura para trazar de izquierda a derecha
    const tamicesOrdenados = this.deduplicarTamicesResultado(result.tamicesProcesados)
      .filter((t) => t.aberturaMm > 0)
      .sort((a, b) => a.aberturaMm - b.aberturaMm);

    if (tamicesOrdenados.length > 1) {
      // Trazar línea de la curva
      doc.setDrawColor(13, 148, 136); // Teal-600 #0d9488
      doc.setLineWidth(1.6);

      for (let i = 0; i < tamicesOrdenados.length - 1; i++) {
        const p1 = tamicesOrdenados[i];
        const p2 = tamicesOrdenados[i + 1];
        doc.line(calcX(p1.aberturaMm), calcY(p1.porcentajePasa), calcX(p2.aberturaMm), calcY(p2.porcentajePasa));
      }

      // Dibujar puntos de datos en cada tamiz
      for (const t of tamicesOrdenados) {
        const px = calcX(t.aberturaMm);
        const py = calcY(t.porcentajePasa);

        // Círculo del punto
        doc.setFillColor(15, 118, 110); // Teal-700
        doc.circle(px, py, 2.2, 'F');
        doc.setDrawColor(255, 255, 255);
        doc.setLineWidth(0.6);
        doc.circle(px, py, 2.2, 'D');

        // Etiqueta del tamiz encima del punto
        doc.setFontSize(5.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(30, 41, 59);
        doc.text(t.nombre, px - 6, Math.max(chartY + 8, py - 4));
      }
    }
  }

  /**
   * Helper común para incrustar fotos de evidencia en PDF
   */
  /**
   * Helper común para incrustar fotos de evidencia en página dedicada de ANEXOS
   * Garantiza calidad gráfica óptima y preservación exacta de la relación de aspecto sin distorsión.
   */
  private static agregarSeccionFotos(
    doc: jsPDF,
    fotos: FotoRegistro[] | undefined,
    _currentY: number,
    muestraId: string,
    tituloModulo: string,
    cliente?: string,
    tituloBannerAnexo = 'ANEXOS - REGISTRO FOTOGRÁFICO DE CALIDAD'
  ): void {
    if (!fotos || fotos.length === 0) return;

    // Las fotos se colocan siempre en una hoja dedicada de ANEXOS como solicitado
    const fotosValidas = fotos.filter((f) => f && f.dataUrl);
    if (fotosValidas.length === 0) return;

    const fotosPorPagina = 2;
    const totalPaginasAnexo = Math.ceil(fotosValidas.length / fotosPorPagina);

    for (let pIdx = 0; pIdx < totalPaginasAnexo; pIdx++) {
      doc.addPage();
      const pNum = doc.getNumberOfPages();

      // Cabecera formal de la hoja de Anexos
      doc.setFillColor(15, 23, 42); // Slate-900
      doc.rect(0, 0, 595, 58, 'F');

      // Acento visual naranja
      doc.setFillColor(234, 88, 12);
      doc.rect(0, 55, 595, 3, 'F');

      const bannerText = `CIVILLAB JF • ${tituloBannerAnexo}${totalPaginasAnexo > 1 ? ` (${pIdx + 1}/${totalPaginasAnexo})` : ''}`;
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(bannerText.length > 56 ? 11 : 13);
      doc.text(bannerText, 40, 32);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(203, 213, 225);
      const clienteTxt = cliente ? ` • Cliente: ${cliente}` : '';
      doc.text(
        `Muestra: ${muestraId} • Módulo: ${tituloModulo}${clienteTxt} • Empresa: Hormiloja`,
        40,
        47
      );

      const fotosLote = fotosValidas.slice(pIdx * fotosPorPagina, (pIdx + 1) * fotosPorPagina);

      if (fotosLote.length === 1 && fotosValidas.length === 1) {
        // ÚNICA FOTO: Renderizado en gran formato de alta fidelidad
        const f = fotosLote[0];
        const cardX = 40;
        const cardY = 78;
        const cardW = 515;
        const cardH = 650;

        // Fondo del marco de la foto
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(cardX, cardY, cardW, cardH, 6, 6, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(1);
        doc.roundedRect(cardX, cardY, cardW, cardH, 6, 6, 'D');

        // Barra de título de la evidencia
        doc.setFillColor(241, 245, 249);
        doc.roundedRect(cardX, cardY, cardW, 28, 6, 6, 'F');
        doc.line(cardX, cardY + 28, cardX + cardW, cardY + 28);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59);
        const catRaw = (f.categoria || 'Registro en Sitio').trim();
        const headerMaxW = f.fecha ? cardW - 195 : cardW - 24;
        const headerTitleLines = doc.splitTextToSize(`Evidencia Fotográfica: ${catRaw}`, headerMaxW) as string[];
        doc.text(headerTitleLines[0] || `Evidencia Fotográfica: ${catRaw}`, cardX + 12, cardY + 18);

        if (f.fecha) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(`Fecha/Hora: ${f.fecha}`, cardX + cardW - 170, cardY + 18);
        }

        // Pie de foto: etiqueta seleccionada + descripción personalizada completa con word-wrap
        const descRaw = f.descripcion?.trim() || '';
        const tieneDesc =
          Boolean(descRaw) &&
          normalizarClienteClave(descRaw) !== normalizarClienteClave(catRaw);
        const captionFull = tieneDesc ? `${catRaw} — ${descRaw}` : catRaw;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        const descLines = doc.splitTextToSize(captionFull, cardW - 24) as string[];
        const footerDescH = Math.max(24, descLines.length * 11 + 10);
        const maxImgW = cardW - 20;
        const maxImgH = Math.max(180, cardH - 42 - footerDescH);

        let ratio = 4 / 3;
        try {
          const props = doc.getImageProperties(f.dataUrl);
          if (props && props.width > 0 && props.height > 0) {
            ratio = props.width / props.height;
          } else if (f.ancho && f.alto && f.alto > 0) {
            ratio = f.ancho / f.alto;
          }
        } catch {
          if (f.ancho && f.alto && f.alto > 0) {
            ratio = f.ancho / f.alto;
          }
        }

        let drawW = maxImgW;
        let drawH = drawW / ratio;
        if (drawH > maxImgH) {
          drawH = maxImgH;
          drawW = drawH * ratio;
        }

        const drawX = cardX + 10 + (maxImgW - drawW) / 2;
        const drawY = cardY + 34 + (maxImgH - drawH) / 2;

        try {
          doc.addImage(f.dataUrl, this.detectImageFormat(f.dataUrl), drawX, drawY, drawW, drawH);
        } catch (e) {
          console.warn('Error incrustando imagen individual en anexo:', e);
        }

        doc.setDrawColor(226, 232, 240);
        doc.line(cardX, cardY + cardH - footerDescH, cardX + cardW, cardY + cardH - footerDescH);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text(descLines, cardX + 12, cardY + cardH - footerDescH + 14);
      } else {
        // DOS FOTOGRAFÍAS: Distribución vertical espaciosa y nítida
        const cardX = 40;
        const cardW = 515;
        const cardH = 315;
        const gapY = 20;

        fotosLote.forEach((f, idxLote) => {
          const cardY = 78 + idxLote * (cardH + gapY);

          // Fondo de la tarjeta
          doc.setFillColor(248, 250, 252);
          doc.roundedRect(cardX, cardY, cardW, cardH, 6, 6, 'F');
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(1);
          doc.roundedRect(cardX, cardY, cardW, cardH, 6, 6, 'D');

          // Barra superior de la tarjeta
          doc.setFillColor(241, 245, 249);
          doc.roundedRect(cardX, cardY, cardW, 26, 6, 6, 'F');
          doc.line(cardX, cardY + 26, cardX + cardW, cardY + 26);

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.setTextColor(30, 41, 59);
          const numGlobal = pIdx * fotosPorPagina + idxLote + 1;
          const catRaw = (f.categoria || 'Registro de Ensayo').trim();
          const headerMaxW = f.fecha ? cardW - 185 : cardW - 20;
          const headerTitleLines = doc.splitTextToSize(`Fotografía ${numGlobal}: ${catRaw}`, headerMaxW) as string[];
          doc.text(
            headerTitleLines[0] || `Fotografía ${numGlobal}: ${catRaw}`,
            cardX + 10,
            cardY + 17
          );

          if (f.fecha) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(100, 116, 139);
            doc.text(`Captura: ${f.fecha}`, cardX + cardW - 160, cardY + 17);
          }

          // Pie de foto: etiqueta seleccionada + descripción personalizada completa con word-wrap
          const descRaw = f.descripcion?.trim() || '';
          const tieneDesc =
            Boolean(descRaw) &&
            normalizarClienteClave(descRaw) !== normalizarClienteClave(catRaw);
          const captionFull = tieneDesc ? `${catRaw} — ${descRaw}` : catRaw;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          const descLines = doc.splitTextToSize(captionFull, cardW - 20) as string[];
          const footerDescH = Math.max(22, descLines.length * 10 + 9);
          const maxImgW = cardW - 16;
          const maxImgH = Math.max(120, cardH - 36 - footerDescH);

          let ratio = 4 / 3;
          try {
            const props = doc.getImageProperties(f.dataUrl);
            if (props && props.width > 0 && props.height > 0) {
              ratio = props.width / props.height;
            } else if (f.ancho && f.alto && f.alto > 0) {
              ratio = f.ancho / f.alto;
            }
          } catch {
            if (f.ancho && f.alto && f.alto > 0) {
              ratio = f.ancho / f.alto;
            }
          }

          let drawW = maxImgW;
          let drawH = drawW / ratio;
          if (drawH > maxImgH) {
            drawH = maxImgH;
            drawW = drawH * ratio;
          }

          const drawX = cardX + 8 + (maxImgW - drawW) / 2;
          const drawY = cardY + 30 + (maxImgH - drawH) / 2;

          try {
            doc.addImage(f.dataUrl, this.detectImageFormat(f.dataUrl), drawX, drawY, drawW, drawH);
          } catch (e) {
            console.warn('Error incrustando imagen en anexo:', e);
          }

          doc.setDrawColor(226, 232, 240);
          doc.line(cardX, cardY + cardH - footerDescH, cardX + cardW, cardY + cardH - footerDescH);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(30, 41, 59);
          doc.text(descLines, cardX + 10, cardY + cardH - footerDescH + 12);
        });
      }

      // Pie de página institucional del Anexo
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `CivilLab JF • Hormiloja • Anexo Fotográfico de Control de Calidad • Hoja ${pNum}`,
        40,
        790
      );
    }
  }

  /**
   * Exporta reporte de Contenido de Humedad en PDF (ASTM D2216)
   */
  static async exportarHumedadPdf(
    result: HumedadResult,
    fechaHora: string,
    muestraId: string,
    elementosAFundir = 'Control de Acopio en Planta',
    fotos?: FotoRegistro[],
    tipoArido: 'Arena' | 'Grava' | string = 'Arena',
    elaboradoPor: string = CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = CivilLabExporter.EMPRESA_DEFECTO,
    volumenFundicion?: string | number,
    cliente?: string,
    ubicacionObra?: string,
    metaExtra?: HumedadPdfMetaExtra
  ): Promise<void> {
    const fotosHidratadas = await PhotoStorage.hidratarFotos(fotos);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const esGrava = tipoArido.toLowerCase().includes('grava');
    const etiquetaArido = esGrava ? 'GRAVA (ÁRIDO GRUESO)' : 'ARENA (ÁRIDO FINO)';
    const fechaDMY = formatearFechaHoraGuionDMY(fechaHora);
    const modTexto = this.formatUltimaModificacion(metaExtra?.modificaciones);

    // Cabecera formal CivilLab JF
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 58, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text(`CIVILLAB JF - CONTENIDO DE HUMEDAD DE PLANTA • ${etiquetaArido}`, 40, 31);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Empresa Productora de Hormigón: ${empresa} | Norma ASTM D2216`, 40, 46);

    // Identificación de Muestra en Planta
    const acopio = metaExtra?.acopioProcedencia || (cliente && cliente.trim() ? cliente : undefined) || elementosAFundir || 'Acopio Principal de Planta';
    const climaObs = metaExtra?.condicionClimatica || ubicacionObra || 'Condición estándar registrada';

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    const acopioLines = doc.splitTextToSize(`• Acopio / Procedencia: ${acopio}`, 248) as string[];
    const climaLines = doc.splitTextToSize(`• Condición Climática / Obs.: ${climaObs}`, 248) as string[];
    const izqTotalH = 14 + acopioLines.length * 11.5 + climaLines.length * 11.5 + (volumenFundicion ? 14 : 0);
    const derTotalH = 14 * 4 + (modTexto ? 13 : 0);
    const metaBoxH = Math.max(68, Math.max(izqTotalH, derTotalH) + 18);

    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40, 70, 515, metaBoxH, 5, 5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(40, 70, 515, metaBoxH, 5, 5, 'D');

    doc.setTextColor(51, 65, 85);
    let mLeftY = 87;
    doc.text(`• Código de Muestra: ${muestraId}`, 50, mLeftY);
    mLeftY += 14;
    doc.text(acopioLines, 50, mLeftY);
    mLeftY += acopioLines.length * 11.5 + 3;
    doc.text(climaLines, 50, mLeftY);
    mLeftY += climaLines.length * 11.5 + 3;
    if (volumenFundicion) {
      doc.text(`• Volumen ref.: ${volumenFundicion} m³`, 50, mLeftY);
    }

    doc.text(`• Empresa: ${empresa}`, 310, 87);
    doc.text(`• Responsable: ${elaboradoPor}`, 310, 102);
    doc.text(`• Fecha y hora del ensayo: ${fechaDMY}`, 310, 117);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(esGrava ? 194 : 3, esGrava ? 65 : 105, esGrava ? 12 : 161);
    doc.text(`• Material: ${etiquetaArido}`, 310, 132);
    if (modTexto) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Modificado el: ${modTexto}`, 310, 145);
    }

    // 1. TABLA DE PESOS Y DATOS DE LABORATORIO (100% de los datos ingresados)
    let y = 70 + metaBoxH + 18;
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('1. DATOS DE LABORATORIO INGRESADOS (ASTM D2216):', 40, y);
    y += 8;

    doc.setFillColor(30, 41, 59);
    doc.rect(40, y, 515, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.text('PARÁMETRO / MEDICIÓN DE BALANZA Y HORNO', 50, y + 12);
    doc.text('VALOR REGISTRADO', 405, y + 12);
    doc.text('UNIDAD', 500, y + 12);
    y += 18;

    const phVal = metaExtra?.pesoHumedoG ?? result.pesoHumedoNetoG;
    const psVal = metaExtra?.pesoSecoG ?? result.pesoSecoNetoG;
    const absRef = metaExtra?.absorcionReferenciaPct ?? result.absorcionReferenciaPct;
    const aguaLibre =
      result.humedadSuperficialLibrePct !== undefined
        ? result.humedadSuperficialLibrePct
        : absRef !== undefined
          ? result.contenidoHumedad - absRef
          : undefined;

    const filasLab: Array<{ label: string; valor: string; unidad: string; bold?: boolean }> = [];
    if (phVal !== undefined) {
      filasLab.push({ label: 'Peso Muestra Húmeda Neta (Ph)', valor: phVal.toFixed(2), unidad: 'g' });
    }
    if (psVal !== undefined) {
      filasLab.push({ label: 'Peso Muestra Seca en Horno Neta (Ps)', valor: psVal.toFixed(2), unidad: 'g' });
    }
    filasLab.push({
      label: 'Masa de Agua Evaporada (Pa = Ph - Ps)',
      valor: result.masaAgua.toFixed(2),
      unidad: 'g',
      bold: true,
    });
    filasLab.push({
      label: 'Contenido de Humedad Total (w)',
      valor: `${result.contenidoHumedad.toFixed(2)}`,
      unidad: '%',
      bold: true,
    });
    if (absRef !== undefined) {
      filasLab.push({
        label: 'Absorción de Referencia del Árido',
        valor: absRef.toFixed(2),
        unidad: '%',
      });
    }
    if (aguaLibre !== undefined) {
      filasLab.push({
        label: 'Humedad Superficial / Agua Libre (w - Absorción)',
        valor: `${aguaLibre >= 0 ? '+' : ''}${aguaLibre.toFixed(2)}`,
        unidad: '%',
        bold: true,
      });
    }

    filasLab.forEach((f, idx) => {
      y = this.checkPageSpace(doc, y, 20);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, y, 515, 18, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(40, y, 515, 18, 'D');
      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', f.bold ? 'bold' : 'normal');
      doc.setFontSize(8);
      doc.text(f.label, 50, y + 12);
      doc.setFont('courier', 'bold');
      doc.text(f.valor, 405, y + 12);
      doc.setFont('helvetica', 'normal');
      doc.text(f.unidad, 500, y + 12);
      y += 18;
    });

    // 2. RESALTADO VISUAL DE RESULTADO CRÍTICO
    y += 12;
    const highlightH = aguaLibre !== undefined ? 82 : 68;
    y = this.checkPageSpace(doc, y, highlightH + 10);
    doc.setFillColor(226, 241, 231);
    doc.roundedRect(40, y, 515, highlightH, 6, 6, 'F');
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(1.5);
    doc.roundedRect(40, y, 515, highlightH, 6, 6, 'D');

    doc.setTextColor(6, 95, 70);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`2. RESULTADO CRÍTICO DE HUMEDAD DE PLANTA (${etiquetaArido}):`, 55, y + 18);

    doc.setFontSize(20);
    doc.setTextColor(4, 120, 87);
    doc.text(`HUMEDAD: ${result.contenidoHumedad.toFixed(2)} %`, 55, y + 46);

    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`• Masa de Agua (Pa): ${result.masaAgua.toFixed(2)} g`, 335, y + 36);
    doc.text(`• Valor Exacto: ${result.contenidoHumedad.toFixed(4)} %`, 335, y + 50);

    if (aguaLibre !== undefined) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(3, 105, 161);
      doc.text(
        `• Humedad Superficial / Agua Libre (para corrección en mezcla): ${aguaLibre >= 0 ? '+' : ''}${aguaLibre.toFixed(2)} %`,
        55,
        y + 68
      );
    }

    doc.setLineWidth(1);
    y += highlightH + 16;

    // 3. Desglose Matemático
    y = this.checkPageSpace(doc, y, 120, 'CONTENIDO DE HUMEDAD (DESGLOSE)');
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`3. DESGLOSE MATEMÁTICO DETERMINÍSTICO (${etiquetaArido}):`, 40, y);
    y += 16;

    doc.setFont('courier', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);

    const detalleSanitizado = result.detalleCalculo
      .replace(/\[\(\s*Ph\s*-\s*ps\s*\)\s*\/\s*ps\s*\]/gi, '[(Ph - Ps) / Ps]')
      .replace(/\(\s*Ph\s*-\s*ps\s*\)/gi, '(Ph - Ps)');
    const lines = detalleSanitizado.split('\n');
    for (const rawLine of lines) {
      const wrapped = doc.splitTextToSize(rawLine, 505) as string[];
      for (const subLine of wrapped) {
        y = this.checkPageSpace(doc, y, 16);
        doc.text(subLine, 45, y);
        y += 14;
      }
    }

    const mainPages = doc.getNumberOfPages();
    this.stampMainFooters(doc, mainPages, `CivilLab JF • Hormigón ${empresa} • Norma ASTM D2216 • Control de Acopios.`);

    // Incrustar fotografías en hoja de anexo
    this.agregarSeccionFotos(doc, fotosHidratadas, y + 12, muestraId, `Humedad ${etiquetaArido}`, acopio);

    const acopioLimpio = acopio.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24);
    const nombreArchivo = `Informe_Humedad_${tipoArido}_${acopioLimpio}_${muestraId.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    await this.exportarPdfSegunPlataforma(doc, nombreArchivo, {
      modulo: 'Humedad',
      codigoMuestra: muestraId,
      cliente: acopio,
    });
  }

  /**
   * Exporta reporte de Granulometría en PDF profesional CON CURVA GRANULOMÉTRICA LOGARÍTMICA
   */
  static async exportarGranulometriaPdf(
    result: GranulometriaResult,
    fechaHora: string,
    muestraId = 'M-02',
    fotos?: FotoRegistro[],
    elaboradoPor: string = CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = CivilLabExporter.EMPRESA_DEFECTO,
    modificaciones?: string[]
  ): Promise<void> {
    const fotosHidratadas = await PhotoStorage.hidratarFotos(fotos);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const fechaDMY = formatearFechaHoraGuionDMY(fechaHora);
    const modTexto = this.formatUltimaModificacion(modificaciones);

    // Cabecera formal CivilLab JF
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 58, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text('CIVILLAB JF - ANÁLISIS GRANULOMÉTRICO DE ÁRIDOS', 40, 31);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Empresa Productora de Hormigón: ${empresa} | ASTM C136 / ASTM C33`, 40, 46);

    // Metadatos
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(8.5);
    doc.text(`Código de Muestra: ${muestraId}`, 40, 76);
    doc.text(`Fecha y hora del ensayo: ${fechaDMY}`, 40, 89);
    if (result.tipoArido) {
      doc.setFont('helvetica', 'bold');
      doc.text(`Tipo de Árido: ${result.tipoArido}`, 40, 102);
      doc.setFont('helvetica', 'normal');
    }
    doc.text(`Empresa Productora: ${empresa}`, 330, 76);
    doc.text(`Elaborado por: ${elaboradoPor}`, 330, 89);
    doc.text('Ensayo de Laboratorio (ASTM C136)', 330, 102);
    if (modTexto) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Modificado el: ${modTexto}`, 330, 113);
      doc.setFont('helvetica', 'normal');
    }

    // Tabla de tamices
    const tableTop = modTexto ? 120 : 114;
    doc.setFillColor(241, 245, 249);
    doc.rect(40, tableTop, 515, 18, 'F');
    const headY = modTexto ? 132 : 126;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text('Tamiz', 45, headY);
    doc.text('Abertura (mm)', 115, headY);
    doc.text('Peso Ret. (g)', 205, headY);
    doc.text('% Ret. Ind.', 295, headY);
    doc.text('% Ret. Acum.', 375, headY);
    doc.text('% Que Pasa', 465, headY);

    const tamicesUnicos = this.deduplicarTamicesResultado(result.tamicesProcesados);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    let y = modTexto ? 149 : 143;
    tamicesUnicos.forEach((t, i) => {
      y = this.checkPageSpace(doc, y, 16, 'ANÁLISIS GRANULOMÉTRICO (CONT.)');
      if (i % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, y - 10, 515, 14, 'F');
      }
      doc.text(t.nombre, 45, y);
      doc.text(t.aberturaMm.toFixed(3), 115, y);
      doc.text(t.pesoRetenidoG.toFixed(2), 205, y);
      doc.text(`${t.porcentajeRetenidoInd.toFixed(2)} %`, 295, y);
      doc.text(`${t.porcentajeRetenidoAcum.toFixed(2)} %`, 375, y);
      doc.text(`${t.porcentajePasa.toFixed(2)} %`, 465, y);
      y += 14;
    });

    // Fila Fondo
    y = this.checkPageSpace(doc, y, 20);
    doc.setFont('helvetica', 'bold');
    doc.text('Fondo (Charola)', 45, y);
    doc.text('-', 115, y);
    doc.text(result.pesoFondoG.toFixed(2), 205, y);
    doc.text('-', 295, y);
    doc.text('-', 375, y);
    doc.text('-', 465, y);
    y += 16;

    // Resumen Balance de masa y Módulo de Finura
    const tieneMf = result.moduloFinura !== undefined;
    const alertaPerdida = result.balance.porcentajePerdida > 0.30;
    const balanceBoxH = 54 + (tieneMf ? 18 : 0) + (alertaPerdida ? 16 : 0);
    y = this.checkPageSpace(doc, y, balanceBoxH + 14);
    doc.setFillColor(226, 241, 231);
    doc.roundedRect(40, y, 515, balanceBoxH, 4, 4, 'F');
    doc.setTextColor(27, 77, 62);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('BALANCE DE MASA Y RESULTADO CRÍTICO:', 48, y + 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`• Peso inicial seco (Pi): ${result.balance.pesoInicialSeco.toFixed(2)} g`, 48, y + 31);
    doc.text(`• Total recuperado (Pr): ${result.balance.pesoTotalRecuperado.toFixed(2)} g`, 220, y + 31);
    doc.text(`• Pérdida: ${result.balance.porcentajePerdida.toFixed(2)} %`, 410, y + 31);
    doc.text(`• % Recuperación: ${result.balance.porcentajeRecuperacion.toFixed(2)} %`, 48, y + 44);
    if (result.d10 && result.d60) {
      doc.text(`• D10: ${result.d10.toFixed(2)} mm | D60: ${result.d60.toFixed(2)} mm`, 220, y + 44);
    }
    let lineY = y + 58;
    if (tieneMf) {
      const evalMf = result.moduloFinuraEvaluacion ?? validarModuloFinuraAstmc33(result.moduloFinura!);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(
        evalMf.estado === 'cumple' ? 15 : 180,
        evalMf.estado === 'cumple' ? 118 : 83,
        evalMf.estado === 'cumple' ? 110 : 9
      );
      doc.text(
        `• Módulo de Finura (MF): ${result.moduloFinura!.toFixed(2)} — ${evalMf.mensajePdf}`,
        48,
        lineY
      );
      lineY += 15;
    }
    if (alertaPerdida) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(180, 83, 9);
      doc.text(
        '• ADVERTENCIA ASTM C136: Pérdida de masa > 0.3% (Revisar balanza/tamizado según ASTM C136)',
        48,
        lineY
      );
    }
    y += balanceBoxH + 14;

    y = this.checkPageSpace(doc, y, 185, 'CURVA GRANULOMÉTRICA (CONT.)');
    this.dibujarCurvaGranulometricaPdf(doc, { ...result, tamicesProcesados: tamicesUnicos }, 40, y + 12, 515, 145);
    y += 185;

    const mainPages = doc.getNumberOfPages();
    this.stampMainFooters(doc, mainPages, `CivilLab JF • Hormigón ${empresa} • Ensayo de Áridos ASTM C136.`);

    this.agregarSeccionFotos(doc, fotosHidratadas, y, muestraId, 'Granulometría ASTM C136');

    const nombreArchivo = `Informe_Granulometria_${muestraId.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}.pdf`;
    await this.exportarPdfSegunPlataforma(doc, nombreArchivo, {
      modulo: 'Granulometría',
      codigoMuestra: muestraId,
    });
  }

  /**
   * ACTA DE MUESTREO Y MOLDEO DE PROBETAS DE HORMIGÓN EN OBRA
   * Incluye cadena de trazabilidad completa: Humedad -> Dosificación -> Agua Real Máquina -> Cono de Abrams -> Probetas
   */
  static async exportarMoldeoProbetasPdf(
    data: MoldeoProbetasData,
    fotos?: FotoRegistro[],
    elaboradoPor: string = data.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = data.empresaElaboradora || CivilLabExporter.EMPRESA_DEFECTO
  ): Promise<void> {
    const fotosHidratadas = await PhotoStorage.hidratarFotos(fotos || data.fotos);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const fechaDMY = formatearFechaHoraGuionDMY(data.fechaHora);
    const modTexto = this.formatUltimaModificacion(data.modificaciones);
    const elementos = data.elementosAFundir || data.obra || 'No especificados';
    const infoMolde = normalizarTipoCilindro(data.tipoCilindro);
    const dosifSnap = data.trazabilidadDosificacion;

    // Cabecera formal CivilLab JF
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 58, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text('CIVILLAB JF - ACTA DE MOLDEO DE PROBETAS DE HORMIGÓN', 40, 31);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Empresa Productora de Hormigón: ${empresa} | ASTM C31 / ACI 318`, 40, 46);

    // Bloque superior TRAZABILIDAD DEL DESPACHO
    let curY = this.drawTrazabilidadDespachoBox(doc, 70, {
      humedad: data.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
      dosificacion: dosifSnap,
      dosificacionCodigoFallback: data.codigoDosificacion,
      clienteFallback: data.cliente,
      ubicacionFallback: data.ubicacionObra,
      elementosFallback: elementos,
      fcFallback: data.resistenciaDiseno,
      volumenObraFallback: data.volumenRequeridoM3,
      abrams: data.trazabilidadAbrams,
    });

    // 1. Información de Descarga y Elemento Estructural
    curY = this.checkPageSpace(doc, curY, 92);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('1. INFORMACIÓN DE DESCARGA Y ELEMENTO ESTRUCTURAL:', 40, curY);
    curY += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    const volObraStr =
      dosifSnap?.volumenTotalObraM3 !== undefined
        ? `${dosifSnap.volumenTotalObraM3} m³`
        : data.volumenRequeridoM3
          ? `${data.volumenRequeridoM3} m³`
          : 'No indicado';

    const colIzqItems = [
      `• Código de Muestra: ${data.codigoMuestra}`,
      `• Cliente: ${data.cliente || 'No especificado'}`,
      `• Ubicación de la Obra: ${data.ubicacionObra || 'No indicada'}`,
      `• Elementos a fundir: ${elementos}`,
      `• Volumen Total de Obra: ${volObraStr} (Base: 1 m³)`,
    ];
    let leftY = curY;
    colIzqItems.forEach((txt) => {
      const lineas = doc.splitTextToSize(txt, 258) as string[];
      doc.text(lineas, 48, leftY);
      leftY += lineas.length * 11.5 + 2;
    });

    const colDerItems = [
      `• Empresa Productora: ${empresa}`,
      `• Responsable: ${elaboradoPor}`,
      `• Conductor / Mixer: ${normalizarNombreConductor(data.mixer)}`,
      `• Resistencia f'c Diseño: ${data.resistenciaDiseno || '210 kg/cm²'}`,
      `• Fecha y hora del ensayo: ${fechaDMY}`,
      ...(modTexto ? [`• Modificado el: ${modTexto}`] : []),
    ];
    let rightY = curY;
    colDerItems.forEach((txt) => {
      const lineas = doc.splitTextToSize(txt, 230) as string[];
      doc.text(lineas, 320, rightY);
      rightY += lineas.length * 11.5 + 2;
    });

    curY = Math.max(leftY, rightY) + 8;

    // 2. Especificación de Probetas Cilíndricas (destacado con dimensiones sin superposición)
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    const moldeLineas = doc.splitTextToSize(`• Dimensiones y Tipo de Molde: ${infoMolde.etiqueta}`, 485) as string[];
    doc.setFont('helvetica', 'normal');
    const probetaFilas: Array<{ textoA: string[]; textoB?: string[]; alto: number }> = [];
    let altoProbetas = 0;
    for (let i = 0; i < data.cantidadProbetas; i += 2) {
      const letraA = String.fromCharCode(65 + (i % 26));
      const textoA = doc.splitTextToSize(
        `• Probeta ${i + 1}: ${data.codigoMuestra}-${letraA} (${infoMolde.codigo})`,
        240
      ) as string[];
      let textoB: string[] | undefined;
      let lineasFila = textoA.length;
      if (i + 1 < data.cantidadProbetas) {
        const letraB = String.fromCharCode(65 + ((i + 1) % 26));
        textoB = doc.splitTextToSize(
          `• Probeta ${i + 2}: ${data.codigoMuestra}-${letraB} (${infoMolde.codigo})`,
          225
        ) as string[];
        lineasFila = Math.max(lineasFila, textoB.length);
      }
      const alto = lineasFila * 12.5 + 3;
      probetaFilas.push({ textoA, textoB, alto });
      altoProbetas += alto;
    }

    const offsetMoldeY = 48;
    const offsetCantidadY = offsetMoldeY + moldeLineas.length * 12.5 + 4;
    const offsetProbetasY = offsetCantidadY + 16;
    const boxHeight = Math.max(104, offsetProbetasY + altoProbetas + 8);
    curY = this.checkPageSpace(doc, curY, boxHeight + 10);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(40, curY, 515, boxHeight, 6, 6, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(1.2);
    doc.roundedRect(40, curY, 515, boxHeight, 6, 6, 'D');

    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('2. PROBETAS CILÍNDRICAS ELABORADAS (ASTM C31):', 52, curY + 18);

    doc.setFontSize(17);
    doc.setTextColor(15, 23, 42);
    doc.text(`${data.cantidadProbetas} CILINDROS (${infoMolde.codigo})`, 52, curY + 38);

    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.text(moldeLineas, 52, curY + offsetMoldeY);
    doc.setFont('helvetica', 'normal');
    doc.text(`• Área transversal nominal: ${infoMolde.areaCm2.toFixed(2)} cm²`, 52, curY + offsetCantidadY);

    let probY = curY + offsetProbetasY;
    probetaFilas.forEach((fila) => {
      doc.text(fila.textoA, 52, probY);
      if (fila.textoB) {
        doc.text(fila.textoB, 310, probY);
      }
      probY += fila.alto;
    });

    doc.setLineWidth(1);
    curY += boxHeight + 10;

    // 2B. Densidad / Masa Unitaria del Hormigón Fresco (ASTM C138) - Solo si fue calculada
    if (data.densidadFresco?.habilitada) {
      const dens = data.densidadFresco;
      const metodoTxt =
        dens.metodoPesaje === 'tara_y_muestra'
          ? 'Con peso del molde (Tara + Muestra)'
          : 'Balanza encerada / Tarada (Solo muestra)';
      const detallePesos =
        dens.metodoPesaje === 'tara_y_muestra'
          ? `Molde vacío: ${dens.pesoMoldeVacioG?.toFixed(1) ?? '-'} g  |  Molde + Hormigón: ${dens.pesoMoldeMasHormigonG?.toFixed(1) ?? '-'} g  |  Masa neta (M): ${dens.pesoNetoHormigonG.toFixed(1)} g`
          : `Masa neta en molde tarado (M): ${dens.pesoNetoHormigonG.toFixed(1)} g`;
      const formulaTxt = `Cálculo ASTM C138: rho = M / V = ${dens.pesoNetoHormigonG.toFixed(1)} g / ${dens.volumenCm3.toFixed(2)} cm³ = ${dens.densidadGCm3.toFixed(2)} g/cm³ = ${dens.densidadKgM3.toFixed(0)} kg/m³`;
      const alertaRango = dens.fueraDeRangoNormal
        ? 'Nota técnica: Densidad fuera del rango típico de hormigón normal (2200 - 2500 kg/m³).'
        : '';

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const pesosLines = doc.splitTextToSize(`• Pesaje (${metodoTxt}): ${detallePesos}`, 490) as string[];
      const formulaLines = doc.splitTextToSize(`• ${formulaTxt}`, 490) as string[];
      const alertaLines = alertaRango
        ? (doc.splitTextToSize(`• ${alertaRango}`, 490) as string[])
        : [];
      const densBoxH =
        56 +
        pesosLines.length * 11.5 +
        formulaLines.length * 11.5 +
        (alertaLines.length > 0 ? alertaLines.length * 11.5 + 4 : 0);

      curY = this.checkPageSpace(doc, curY, densBoxH + 10);
      doc.setFillColor(240, 249, 255);
      doc.roundedRect(40, curY, 515, densBoxH, 5, 5, 'F');
      doc.setDrawColor(14, 165, 233);
      doc.setLineWidth(1.2);
      doc.roundedRect(40, curY, 515, densBoxH, 5, 5, 'D');

      doc.setTextColor(3, 105, 161);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('DENSIDAD / MASA UNITARIA DEL HORMIGÓN FRESCO (ASTM C138):', 52, curY + 17);

      doc.setFontSize(14);
      doc.setTextColor(12, 74, 110);
      doc.text(
        `Densidad: ${dens.densidadKgM3.toFixed(0)} kg/m³  (${dens.densidadGCm3.toFixed(2)} g/cm³)`,
        52,
        curY + 35
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(
        `• Probeta ensayada: ${dens.probetaId}  |  Volumen nominal del molde (V): ${dens.volumenCm3.toFixed(2)} cm³ (${dens.volumenM3.toFixed(7)} m³)`,
        52,
        curY + 49
      );

      let dY = curY + 61;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(pesosLines, 52, dY);
      dY += pesosLines.length * 11.5 + 2;
      doc.setFont('courier', 'normal');
      doc.setFontSize(8);
      doc.text(formulaLines, 52, dY);
      if (alertaLines.length > 0) {
        dY += formulaLines.length * 11.5 + 3;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(180, 83, 9);
        doc.text(alertaLines, 52, dY);
      }

      doc.setLineWidth(1);
      curY += densBoxH + 10;
    }

    // 3. Asentamiento Obtenido en Campo (si Abrams está vinculado) o indicación explícita
    if (data.trazabilidadAbrams) {
      const abr = data.trazabilidadAbrams;
      curY = this.checkPageSpace(doc, curY, 58);
      doc.setFillColor(236, 253, 245);
      doc.roundedRect(40, curY, 515, 48, 5, 5, 'F');
      doc.setDrawColor(16, 185, 129);
      doc.setLineWidth(1.2);
      doc.roundedRect(40, curY, 515, 48, 5, 5, 'D');

      doc.setTextColor(6, 95, 70);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('3. ASENTAMIENTO OBTENIDO (CONO DE ABRAMS ASTM C143):', 52, curY + 17);

      doc.setFontSize(11);
      doc.setTextColor(4, 120, 87);
      doc.text(
        `Asentamiento Obtenido: ${abr.asentamientoObtenidoCm.toFixed(1)} cm (${abr.asentamientoObtenidoMm.toFixed(0)} mm) — ${abr.consistencia}`,
        52,
        curY + 35
      );
      doc.setLineWidth(1);
      curY += 58;
    } else {
      curY = this.checkPageSpace(doc, curY, 52);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(40, curY, 515, 42, 5, 5, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(40, curY, 515, 42, 5, 5, 'D');

      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('3. ASENTAMIENTO OBTENIDO (CONO DE ABRAMS ASTM C143):', 52, curY + 16);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text('Slump: No registrado para este despacho.', 52, curY + 32);
      curY += 52;
    }

    // 4. ÚNICO DATO DE AGUA EN ROJO: Agua Ingresada en Máquina
    const aguaMaqL = dosifSnap?.aguaRealMaquinaL ?? data.materialesDosificacion?.aguaLitros;
    if (aguaMaqL !== undefined) {
      curY = this.drawAguaIngresadaMaquinaSimpleRedBox(doc, curY, aguaMaqL);
    }

    // 5. DOSIFICACIÓN VINCULADA (CARGA POR 1 m³)
    if (dosifSnap || data.materialesDosificacion) {
      curY = this.drawDosificacionVinculada1M3Table(
        doc,
        curY,
        `DOSIFICACIÓN VINCULADA (CARGA POR 1 m³) — ${data.codigoDosificacion || dosifSnap?.codigoDosificacion || 'OFICIAL'}:`,
        dosifSnap,
        data.materialesDosificacion,
        data.tipoGrava
      );
    }

    // 6. Condiciones de curado
    curY = this.checkPageSpace(doc, curY, 60);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('CONDICIONES DE MOLDEO Y CURADO INICIAL (ASTM C31):', 40, curY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const curadoLineas1 = doc.splitTextToSize(
      'Muestreo efectuado al tercio medio de la descarga del mixer Hormiloja. Compactado normativo en capas con varilla estándar.',
      500
    ) as string[];
    const curadoLineas2 = doc.splitTextToSize(
      'Las probetas permanecen protegidas en obra las primeras 24 ± 8 horas antes del desmolde y traslado al piletón húmedo de curado.',
      500
    ) as string[];
    doc.text(curadoLineas1, 50, curY + 15);
    const curadoNextY = curY + 15 + curadoLineas1.length * 12 + 2;
    doc.text(curadoLineas2, 50, curadoNextY);

    const mainPages = doc.getNumberOfPages();
    this.stampMainFooters(doc, mainPages, `CivilLab JF • Hormigón ${empresa} • Norma ASTM C31.`);

    const { fotosMoldeo, fotosDensidad } = clasificarFotosProbetas(fotosHidratadas);

    this.agregarSeccionFotos(
      doc,
      fotosMoldeo,
      curadoNextY + curadoLineas2.length * 12 + 12,
      data.codigoMuestra,
      'Moldeo de Probetas (ASTM C31)',
      data.cliente,
      'ANEXOS - REGISTRO FOTOGRÁFICO DE MOLDEO DE PROBETAS'
    );

    if (data.densidadFresco?.habilitada && fotosDensidad.length > 0) {
      this.agregarSeccionFotos(
        doc,
        fotosDensidad,
        curadoNextY + curadoLineas2.length * 12 + 12,
        data.codigoMuestra,
        'Densidad en Balanza (ASTM C138)',
        data.cliente,
        'ANEXOS - REGISTRO FOTOGRÁFICO DE DENSIDAD EN BALANZA'
      );
    }

    const clienteLimpio = (data.cliente || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
    const nombreArchivo = `Acta_Moldeo_${clienteLimpio}_${data.codigoMuestra.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    await this.exportarPdfSegunPlataforma(doc, nombreArchivo, {
      modulo: 'Probetas',
      codigoMuestra: data.codigoMuestra,
      cliente: data.cliente,
    });
  }

  /**
   * Exporta reporte de Cono de Abrams en PDF (ASTM C143)
   * Incluye Trazabilidad del Despacho completa, Slump Obtenido, Agua Ingresada en Máquina en ROJO y Tabla 1 m³
   */
  static async exportarAbramsPdf(
    result: AbramsResult,
    fechaHora: string,
    mixerId: string,
    codigoMuestra: string,
    elementosAFundir = 'Control en Obra',
    resistenciaDiseno = '210 kg/cm²',
    fotos?: FotoRegistro[],
    volumenRequeridoM3?: string | number,
    elaboradoPor: string = CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = CivilLabExporter.EMPRESA_DEFECTO,
    cliente?: string,
    ubicacionObra?: string,
    _tiempoTransporte?: string,
    metaExtra?: AbramsPdfMetaExtra
  ): Promise<void> {
    const fotosHidratadas = await PhotoStorage.hidratarFotos(fotos);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const fechaDMY = formatearFechaHoraGuionDMY(fechaHora);
    const modTexto = this.formatUltimaModificacion(metaExtra?.modificaciones);
    const dosifSnap = metaExtra?.trazabilidadDosificacion;
    const conductorNombre = normalizarNombreConductor(mixerId);

    // Cabecera formal CivilLab JF
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 58, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text('CIVILLAB JF - CONTROL DE ASENTAMIENTO (CONO DE ABRAMS)', 40, 31);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Empresa Productora de Hormigón: ${empresa} | ASTM C143 / ACI 211`, 40, 46);

    // Bloque superior TRAZABILIDAD DEL DESPACHO
    let curY = this.drawTrazabilidadDespachoBox(doc, 70, {
      humedad: metaExtra?.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
      dosificacion: dosifSnap,
      dosificacionCodigoFallback: metaExtra?.codigoDosificacion,
      clienteFallback: cliente,
      ubicacionFallback: ubicacionObra,
      elementosFallback: elementosAFundir,
      fcFallback: resistenciaDiseno,
      volumenObraFallback: volumenRequeridoM3,
    });

    // 1. Datos de Ensayo en Obra
    const volObraStr =
      dosifSnap?.volumenTotalObraM3 !== undefined
        ? `${dosifSnap.volumenTotalObraM3} m³`
        : volumenRequeridoM3
          ? `${volumenRequeridoM3} m³`
          : 'No indicado';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const abrCliLines = doc.splitTextToSize(`• Cliente: ${cliente || 'No especificado'}`, 248) as string[];
    const abrElemLines = doc.splitTextToSize(`• Elementos: ${elementosAFundir}`, 248) as string[];
    const abrLeftH = 31 + 13 + abrCliLines.length * 11 + abrElemLines.length * 11 + 14;
    const abrRightH = 31 + 13 * 4 + (modTexto ? 13 : 0);
    const metaBoxH = Math.max(78, abrLeftH, abrRightH) + 6;
    curY = this.checkPageSpace(doc, curY, metaBoxH + 10);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40, curY, 515, metaBoxH, 5, 5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(40, curY, 515, metaBoxH, 5, 5, 'D');

    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('1. DATOS DE DESPACHO Y CONTROL EN CAMPO:', 50, curY + 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    let aLeftY = curY + 31;
    doc.text(`• Código de Ensayo: ${codigoMuestra}`, 50, aLeftY);
    aLeftY += 13;
    doc.text(abrCliLines, 50, aLeftY);
    aLeftY += abrCliLines.length * 11 + 2;
    doc.text(abrElemLines, 50, aLeftY);
    aLeftY += abrElemLines.length * 11 + 2;
    doc.text(`• Vol. Obra: ${volObraStr} | Base: 1 m³`, 50, aLeftY);

    doc.text(`• Conductor / Mixer: ${conductorNombre}`, 310, curY + 31);
    doc.text(`• Resistencia f'c: ${resistenciaDiseno}`, 310, curY + 44);
    doc.text(`• Responsable: ${elaboradoPor}`, 310, curY + 57);
    doc.text(`• Fecha y hora del ensayo: ${fechaDMY}`, 310, curY + 70);
    if (modTexto) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Modificado el: ${modTexto}`, 310, curY + 83);
    }

    curY += metaBoxH + 12;

    // 2. RESULTADO CRÍTICO DESTACADO: ASENTAMIENTO OBTENIDO
    curY = this.checkPageSpace(doc, curY, 86);
    doc.setFillColor(226, 241, 231);
    doc.roundedRect(40, curY, 515, 76, 6, 6, 'F');
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(1.5);
    doc.roundedRect(40, curY, 515, 76, 6, 6, 'D');

    doc.setTextColor(6, 95, 70);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('2. RESULTADO DE ASENTAMIENTO OBTENIDO (CONO DE ABRAMS ASTM C143):', 52, curY + 18);

    doc.setFontSize(20);
    doc.setTextColor(4, 120, 87);
    doc.text(`${result.asentamientoCm.toFixed(1)} cm  (${result.asentamientoMm.toFixed(0)} mm)`, 52, curY + 46);

    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`• Consistencia: ${result.consistencia}`, 320, curY + 44);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`• Resistencia f'c: ${resistenciaDiseno} | Conductor: ${conductorNombre} | Responsable: ${elaboradoPor}`, 52, curY + 64);

    doc.setLineWidth(1);
    curY += 88;

    // 3. ÚNICO DATO DE AGUA EN ROJO + TABLA DOSIFICACIÓN VINCULADA (1 m³)
    if (dosifSnap) {
      curY = this.drawAguaIngresadaMaquinaSimpleRedBox(doc, curY, dosifSnap.aguaRealMaquinaL);
      curY = this.drawDosificacionVinculada1M3Table(
        doc,
        curY,
        `3. DOSIFICACIÓN VINCULADA (CARGA POR 1 m³) — ${dosifSnap.codigoDosificacion}:`,
        dosifSnap
      );
    }

    // 4. Detalle de campo
    curY = this.checkPageSpace(doc, curY, 70);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('DETALLE DEL REGISTRO EN CAMPO:', 40, curY);
    curY += 14;

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    result.detalleCalculo.split('\n').forEach((l) => {
      if (l.includes('Tiempo de transporte') || l.includes('Temperatura del hormigón') || l.includes('Asentamiento Objetivo')) {
        return;
      }
      curY = this.checkPageSpace(doc, curY, 15);
      doc.text(l, 45, curY);
      curY += 13;
    });

    const mainPages = doc.getNumberOfPages();
    this.stampMainFooters(doc, mainPages, `CivilLab JF • Hormigón ${empresa} • Ensayo de Asentamiento ASTM C143.`);

    this.agregarSeccionFotos(doc, fotosHidratadas, curY + 12, codigoMuestra, 'Cono de Abrams ASTM C143', cliente);

    const clienteLimpio = (cliente || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
    const nombreArchivo = `Informe_Abrams_${clienteLimpio}_${codigoMuestra.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    await this.exportarPdfSegunPlataforma(doc, nombreArchivo, {
      modulo: 'Cono de Abrams',
      codigoMuestra,
      cliente,
    });
  }

  /**
   * Exporta reporte de Humedad a CSV / Excel (Control General de Acopios en Planta)
   */
  static exportarHumedadCsv(
    result: HumedadResult,
    fechaHora: string,
    muestraId: string,
    elementosAFundir = 'Acopio Principal de Planta',
    tipoArido: 'Arena' | 'Grava' | string = 'Arena',
    elaboradoPor: string = CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = CivilLabExporter.EMPRESA_DEFECTO,
    volumenFundicion?: string | number,
    condicionClimatica?: string,
    metaExtra?: HumedadPdfMetaExtra
  ): void {
    const esGrava = tipoArido.toLowerCase().includes('grava');
    const etiquetaArido = esGrava ? 'Grava (Árido Grueso)' : 'Arena (Árido Fino)';
    const acopio = metaExtra?.acopioProcedencia || elementosAFundir || 'Acopio Principal de Planta';
    const clima = metaExtra?.condicionClimatica || condicionClimatica || 'Condición estándar';
    const phVal = metaExtra?.pesoHumedoG ?? result.pesoHumedoNetoG;
    const psVal = metaExtra?.pesoSecoG ?? result.pesoSecoNetoG;
    const absRef = metaExtra?.absorcionReferenciaPct ?? result.absorcionReferenciaPct;
    const aguaLibre =
      result.humedadSuperficialLibrePct !== undefined
        ? result.humedadSuperficialLibrePct
        : absRef !== undefined
          ? result.contenidoHumedad - absRef
          : undefined;

    const modTexto = this.formatUltimaModificacion(metaExtra?.modificaciones);
    const rows = [
      `CIVILLAB JF - REPORTE DE HUMEDAD DE PLANTA - ${etiquetaArido.toUpperCase()} (ASTM D2216)`,
      `Empresa Productora de Hormigon,${empresa}`,
      `Elaborado por,${elaboradoPor}`,
      '',
      `Codigo Muestra,${muestraId}`,
      `Acopio / Procedencia,"${acopio}"`,
      `Condicion Climatica / Obs.,"${clima}"`,
      `Tipo de Arido,"${etiquetaArido}"`,
      `Fecha y hora del ensayo,"${formatearFechaHoraGuionDMY(fechaHora)}"`,
      ...(modTexto ? [`Modificado el,"${modTexto}"`] : []),
      ...(volumenFundicion ? [`Volumen ref. (m3),${volumenFundicion}`] : []),
      '',
      'PARAMETRO,VALOR,UNIDAD',
      `Tipo de Material,"${etiquetaArido}",-`,
      ...(phVal !== undefined ? [`Peso Muestra Humeda Neta (Ph),${phVal.toFixed(2)},g`] : []),
      ...(psVal !== undefined ? [`Peso Muestra Seca Neta (Ps),${psVal.toFixed(2)},g`] : []),
      `Masa de Agua Evaporada (Pa),${result.masaAgua.toFixed(2)},g`,
      `Contenido de Humedad Total (w),${result.contenidoHumedad.toFixed(4)},%`,
      `Contenido Formateado,${result.contenidoHumedadFormatted},-`,
      ...(absRef !== undefined ? [`Absorcion de Referencia,${absRef.toFixed(2)},%`] : []),
      ...(aguaLibre !== undefined ? [`Humedad Superficial / Agua Libre (w - Abs),${aguaLibre.toFixed(2)},%`] : []),
    ];

    this.descargarCsv(rows.join('\n'), `Humedad_${tipoArido}_${muestraId}`);
  }

  /**
   * Exporta reporte de Granulometría en CSV compatible con Excel
   */
  static exportarGranulometriaCsv(
    result: GranulometriaResult,
    filename = 'Granulometria',
    elaboradoPor: string = CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = CivilLabExporter.EMPRESA_DEFECTO,
    fechaHora?: string,
    modificaciones?: string[]
  ): void {
    const modTexto = this.formatUltimaModificacion(modificaciones);
    const rows: string[] = [];
    rows.push('CIVILLAB JF - ANALISIS GRANULOMETRICO DE ARIDOS PARA HORMIGON (ASTM C136 / ACI)');
    rows.push(`Empresa Productora de Hormigon,${empresa}`);
    rows.push(`Elaborado por,${elaboradoPor}`);
    if (fechaHora) {
      rows.push(`Fecha y hora del ensayo,"${formatearFechaHoraGuionDMY(fechaHora)}"`);
    }
    if (modTexto) {
      rows.push(`Modificado el,"${modTexto}"`);
    }
    if (result.tipoArido) {
      rows.push(`Tipo de Arido,${result.tipoArido}`);
    }
    rows.push('');
    rows.push('Tamiz,Abertura (mm),Peso Retenido (g),% Retenido Ind,% Retenido Acum,% Que Pasa');

    const tamicesUnicos = this.deduplicarTamicesResultado(result.tamicesProcesados);
    for (const t of tamicesUnicos) {
      rows.push(
        `"${t.nombre}",${t.aberturaMm.toFixed(3)},${t.pesoRetenidoG.toFixed(2)},${t.porcentajeRetenidoInd.toFixed(2)},${t.porcentajeRetenidoAcum.toFixed(2)},${t.porcentajePasa.toFixed(2)}`
      );
    }

    rows.push(`"Fondo (Charola)",- ,${result.pesoFondoG.toFixed(2)},- ,- ,- `);
    rows.push('');
    rows.push('BALANCE DE MASA');
    rows.push(`Peso Inicial Seco (Pi) [g],${result.balance.pesoInicialSeco.toFixed(2)}`);
    rows.push(`Peso Total Recuperado (Pr) [g],${result.balance.pesoTotalRecuperado.toFixed(2)}`);
    rows.push(`Diferencia de Masa [g],${result.balance.diferenciaMasa.toFixed(2)}`);
    rows.push(`% Recuperacion,${result.balance.porcentajeRecuperacion.toFixed(2)}%`);
    rows.push(`% Perdida,${result.balance.porcentajePerdida.toFixed(2)}%`);
    if (result.balance.porcentajePerdida > 0.30) {
      rows.push('Advertencia ASTM C136,"Perdida de masa > 0.3% (Revisar balanza/tamizado segun ASTM C136)"');
    }

    if (result.moduloFinura !== undefined || (result.d10 && result.d30 && result.d60)) {
      rows.push('');
      rows.push('PARAMETROS CARACTERISTICOS');
      if (result.moduloFinura !== undefined) {
        const evalMf = result.moduloFinuraEvaluacion ?? validarModuloFinuraAstmc33(result.moduloFinura);
        rows.push(`Modulo de Finura (MF),${result.moduloFinura.toFixed(2)}`);
        rows.push(`Validacion ASTM C33 / INEN 872,"${evalMf.mensajePdf}"`);
      }
      if (result.d10 && result.d30 && result.d60) {
        rows.push(`D10 (mm),${result.d10.toFixed(3)}`);
        rows.push(`D30 (mm),${result.d30.toFixed(3)}`);
        rows.push(`D60 (mm),${result.d60.toFixed(3)}`);
        if (result.cu) rows.push(`Cu (D60/D10),${result.cu.toFixed(2)}`);
        if (result.cc) rows.push(`Cc (D30^2 / D60*D10),${result.cc.toFixed(2)}`);
      }
    }

    this.descargarCsv(rows.join('\n'), filename);
  }

  /**
   * Exporta Acta de Probetas a CSV / Excel con trazabilidad completa
   */
  static exportarMoldeoProbetasCsv(
    data: MoldeoProbetasData,
    elaboradoPor: string = data.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = data.empresaElaboradora || CivilLabExporter.EMPRESA_DEFECTO
  ): void {
    const dosifSnap = data.trazabilidadDosificacion;
    const hum = data.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad;
    const humArena = hum?.arena?.humedadPct ?? dosifSnap?.laboratorio?.humedadArenaPct;
    const humGrava = hum?.grava?.humedadPct ?? dosifSnap?.laboratorio?.humedadGravaPct;
    const abr = data.trazabilidadAbrams;
    const modTexto = this.formatUltimaModificacion(data.modificaciones);
    const rows = [
      'CIVILLAB JF - ACTA DE MOLDEO DE PROBETAS DE HORMIGON EN OBRA',
      `Empresa Productora de Hormigon,${empresa}`,
      `Elaborado por,${elaboradoPor}`,
      '',
      `Codigo de Muestra,${data.codigoMuestra}`,
      `Cliente,"${data.cliente || 'No indicado'}"`,
      `Ubicacion de la Obra,"${data.ubicacionObra || 'No indicada'}"`,
      `Elementos a fundir,"${data.elementosAFundir || data.obra || 'No especificados'}"`,
      `Volumen Total Obra (m3),${dosifSnap?.volumenTotalObraM3 ?? data.volumenRequeridoM3 ?? 'No indicado'}`,
      `Resistencia de Diseno f'c,${data.resistenciaDiseno || '210 kg/cm²'}`,
      `Conductor / Camion Mixer,${normalizarNombreConductor(data.mixer)}`,
      `Tipo de Cilindro,${data.tipoCilindro}`,
      `Cantidad Probetas,${data.cantidadProbetas}`,
      `Fecha y hora del ensayo,"${formatearFechaHoraGuionDMY(data.fechaHora)}"`,
      ...(modTexto ? [`Modificado el,"${modTexto}"`] : []),
      `Dosificacion Vinculada,${data.codigoDosificacion || dosifSnap?.codigoDosificacion || 'No vinculada'}`,
      ...(humArena !== undefined ? [`Humedad Arena Planta,${humArena.toFixed(2)}%${hum?.arena ? ` (${hum.arena.codigoMuestra})` : ''}`] : []),
      ...(humGrava !== undefined ? [`Humedad Grava Planta,${humGrava.toFixed(2)}%${hum?.grava ? ` (${hum.grava.codigoMuestra})` : ''}`] : []),
      ...(dosifSnap ? [
        `Agua Ingresada en Maquina (L/m3),${dosifSnap.aguaRealMaquinaL.toFixed(1)}`,
        `Cemento Tipo HE (kg/m3),${dosifSnap.cementoKg.toFixed(1)}`,
        `Arena Balanza (kg/m3),${(dosifSnap.arenaHumedaKgM3 ?? dosifSnap.arenaKg).toFixed(1)}`,
        `Grava Balanza (kg/m3),${(dosifSnap.gravaHumedaKgM3 ?? dosifSnap.gravaKg).toFixed(1)}`,
      ] : []),
      ...(abr ? [
        `Cono de Abrams Vinculado,${abr.codigoAbrams}`,
        `Asentamiento Obtenido,${abr.asentamientoObtenidoCm.toFixed(1)} cm (${abr.consistencia})`,
      ] : []),
      ...(data.densidadFresco?.habilitada ? [
        '',
        'DENSIDAD / MASA UNITARIA DEL HORMIGON FRESCO (ASTM C138)',
        `Probeta Ensayada,${data.densidadFresco.probetaId}`,
        `Metodo de Pesaje,"${data.densidadFresco.metodoPesaje === 'tara_y_muestra' ? 'Con peso del molde (Tara + Muestra)' : 'Balanza encerada / Tarada (Solo muestra)'}"`,
        ...(data.densidadFresco.metodoPesaje === 'tara_y_muestra' ? [
          `Peso del Molde Vacio (g),${(data.densidadFresco.pesoMoldeVacioG ?? 0).toFixed(2)}`,
          `Peso Molde + Hormigon (g),${(data.densidadFresco.pesoMoldeMasHormigonG ?? 0).toFixed(2)}`,
        ] : []),
        `Masa Neta del Hormigon (g),${data.densidadFresco.pesoNetoHormigonG.toFixed(2)}`,
        `Volumen Nominal del Molde (cm3),${data.densidadFresco.volumenCm3.toFixed(2)}`,
        `Volumen Nominal del Molde (m3),${data.densidadFresco.volumenM3.toFixed(7)}`,
        `Densidad / Masa Unitaria (kg/m3),${data.densidadFresco.densidadKgM3.toFixed(1)}`,
        `Densidad (g/cm3),${data.densidadFresco.densidadGCm3.toFixed(3)}`,
        ...(data.densidadFresco.fueraDeRangoNormal ? ['Observacion ASTM C138,"Valor fuera del rango tipico de hormigon normal (2200 - 2500 kg/m3)"'] : []),
      ] : []),
      '',
      'PROBETA,IDENTIFICADOR,DIMENSIONES,ESTADO',
    ];

    for (let i = 0; i < data.cantidadProbetas; i++) {
      const letra = String.fromCharCode(65 + (i % 26));
      rows.push(`Probeta ${i + 1},${data.codigoMuestra}-${letra},Cilindro ${data.tipoCilindro},Moldeada en obra`);
    }

    this.descargarCsv(rows.join('\n'), `Probetas_${data.codigoMuestra}`);
  }

  /**
   * Exporta reporte de Cono de Abrams a CSV / Excel con trazabilidad completa
   */
  static exportarAbramsCsv(
    result: AbramsResult,
    fechaHora: string,
    mixerId: string,
    codigoMuestra: string,
    elementosAFundir = 'Control en Obra',
    resistenciaDiseno = '210 kg/cm²',
    volumenRequeridoM3?: string | number,
    elaboradoPor: string = CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = CivilLabExporter.EMPRESA_DEFECTO,
    metaExtra?: AbramsPdfMetaExtra
  ): void {
    const dosifSnap = metaExtra?.trazabilidadDosificacion;
    const hum = metaExtra?.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad;
    const humArena = hum?.arena?.humedadPct ?? dosifSnap?.laboratorio?.humedadArenaPct;
    const humGrava = hum?.grava?.humedadPct ?? dosifSnap?.laboratorio?.humedadGravaPct;
    const modTexto = this.formatUltimaModificacion(metaExtra?.modificaciones);
    const rows = [
      'CIVILLAB JF - ENSAYO DE CONO DE ABRAMS (ASTM C143)',
      `Empresa Productora de Hormigon,${empresa}`,
      `Elaborado por,${elaboradoPor}`,
      '',
      `Codigo Muestra,${codigoMuestra}`,
      `Dosificacion Vinculada,${metaExtra?.codigoDosificacion || dosifSnap?.codigoDosificacion || 'No vinculada'}`,
      `Elementos a fundir,"${elementosAFundir}"`,
      `Volumen Total Obra (m3),${dosifSnap?.volumenTotalObraM3 ?? volumenRequeridoM3 ?? 'No indicado'}`,
      `Resistencia de Diseno f'c,${resistenciaDiseno}`,
      `Conductor / Camion Mixer,${normalizarNombreConductor(mixerId)}`,
      `Fecha y hora del ensayo,"${formatearFechaHoraGuionDMY(fechaHora)}"`,
      ...(modTexto ? [`Modificado el,"${modTexto}"`] : []),
      ...(humArena !== undefined ? [`Humedad Arena Planta,${humArena.toFixed(2)}%${hum?.arena ? ` (${hum.arena.codigoMuestra})` : ''}`] : []),
      ...(humGrava !== undefined ? [`Humedad Grava Planta,${humGrava.toFixed(2)}%${hum?.grava ? ` (${hum.grava.codigoMuestra})` : ''}`] : []),
      ...(dosifSnap ? [
        `Agua Ingresada en Maquina (L/m3),${dosifSnap.aguaRealMaquinaL.toFixed(1)}`,
        `Cemento Tipo HE (kg/m3),${dosifSnap.cementoKg.toFixed(1)}`,
        `Arena Balanza (kg/m3),${(dosifSnap.arenaHumedaKgM3 ?? dosifSnap.arenaKg).toFixed(1)}`,
        `Grava Balanza (kg/m3),${(dosifSnap.gravaHumedaKgM3 ?? dosifSnap.gravaKg).toFixed(1)}`,
      ] : []),
      '',
      'PARAMETRO,VALOR,UNIDAD',
      `Asentamiento Obtenido (cm),${result.asentamientoCm.toFixed(1)},cm`,
      `Asentamiento Obtenido (mm),${result.asentamientoMm.toFixed(0)},mm`,
      `Consistencia,${result.consistencia},-`,
    ];

    this.descargarCsv(rows.join('\n'), `Abrams_${codigoMuestra}`);
  }

  /**
   * Exporta reporte técnico de Dosificación de Mezcla en PDF profesional (ACI 211.1 / ASTM C94)
   * Estructura limpia: Encabezado Cliente/Obra (Vol. Obra una sola vez) -> Trazabilidad ->
   * 1. Datos de Laboratorio (Lab Externo vs Control Planta coloreado) ->
   * 2. Dosificación de Mezcla Bache 1 m³ + Aporte/Absorción de Agua por Agregados ->
   * Bloque ROJO Crítico: Agua Real Ingresada en Máquina vs Agua Pedida por Planta.
   */
  static exportarDosificacionPdf(
    input: DosificacionInput,
    result: DosificacionResult,
    fechaHora: string = new Date().toISOString(),
    modificaciones?: string[]
  ): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const fechaDMY = formatearFechaHoraGuionDMY(fechaHora);
    const modTexto = this.formatUltimaModificacion(modificaciones);
    const tipoGrava = input.tipoGrava || result.tipoGrava || '25.00 mm (1")';
    const trazHum = input.trazabilidadHumedad || result.trazabilidadHumedad;
    const lab = input.laboratorioMateriales || result.laboratorioMateriales;
    const volObra = input.volumenTotalObraM3 ?? result.volumenTotalObraM3;
    const volObraStr = volObra !== undefined && !isNaN(Number(volObra)) ? `${volObra} m³` : 'No especificado';
    const slumpObj = input.slumpObjetivoCm || result.slumpObjetivoCm;
    const procedencia = lab?.procedencia || 'El Plateado - Loja';
    const codArena = lab?.codigoArena || '01FA-HL-2026';
    const codGrava = lab?.codigoGrava || '01CA-HL-2026';

    // Cabecera formal CivilLab JF
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 58, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text('CIVILLAB JF - DOSIFICACIÓN Y DISEÑO DE MEZCLA', 40, 31);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Empresa Productora de Hormigón: ${input.empresa || this.EMPRESA_DEFECTO} | ACI 211.1 / ASTM C94`, 40, 46);

    // Datos de Cliente / Proyecto (Volumen Total de Obra mostrado UNA SOLA VEZ aquí, sin recortes)
    const conductorDosif = normalizarNombreConductor(input.mixer || result.mixer);
    let curY = 68;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    const dosCliLines = doc.splitTextToSize(`• Cliente: ${input.cliente || 'No especificado'}`, 248) as string[];
    const dosElemLines = doc.splitTextToSize(`• Obra / Elemento: ${input.elementosAFundir || input.obra || 'Estructural'}`, 248) as string[];
    const dosCondLines = doc.splitTextToSize(`• Conductor / Mixer: ${conductorDosif}`, 248) as string[];
    doc.setFont('helvetica', 'normal');
    const dosUbiLines = doc.splitTextToSize(`• Ubicación: ${input.ubicacionObra || 'Loja'}`, 235) as string[];

    const dLeftH = 15 + 14 + dosCliLines.length * 11.5 + dosElemLines.length * 11.5 + 14 + dosCondLines.length * 11.5;
    const dRightH = 15 + 14 + dosUbiLines.length * 11.5 + 14 + 14 + (modTexto ? 14 : 0);
    const metaBoxH = Math.max(76, dLeftH, dRightH) + 8;

    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40, curY, 515, metaBoxH, 5, 5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(40, curY, 515, metaBoxH, 5, 5, 'D');

    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    let dLY = curY + 15;
    doc.text(`• Código: ${input.codigoMuestra}`, 50, dLY);
    dLY += 14;
    doc.text(dosCliLines, 50, dLY);
    dLY += dosCliLines.length * 11.5 + 2;
    doc.text(dosElemLines, 50, dLY);
    dLY += dosElemLines.length * 11.5 + 2;
    doc.text(`• Volumen Total de Obra: ${volObraStr}`, 50, dLY);
    dLY += 13;
    doc.text(dosCondLines, 50, dLY);

    doc.setFont('helvetica', 'normal');
    let dRY = curY + 15;
    doc.text(`• Resistencia Diseño f'c: ${input.resistenciaDiseno}`, 310, dRY);
    dRY += 14;
    doc.text(dosUbiLines, 310, dRY);
    dRY += dosUbiLines.length * 11.5 + 2;
    doc.text(`• Fecha y hora del ensayo: ${fechaDMY}`, 310, dRY);
    dRY += 13;
    doc.text(`• Responsable: ${input.elaboradoPor || this.RESPONSABLE_DEFECTO}`, 310, dRY);
    if (modTexto) {
      dRY += 13;
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Modificado el: ${modTexto}`, 310, dRY);
    }
    curY += metaBoxH + 10;

    const aguaPlantaL = result.aguaRealPlantaL ?? input.materiales.aguaLitros;
    const aguaMaquinaL =
      result.aguaRealMaquinaL ??
      input.aguaRealMaquinaL ??
      aguaPlantaL;

    const humArenaPctOpt = lab?.humedadArenaPct ?? input.materiales.humedadArenaPct ?? trazHum?.arena?.humedadPct;
    const humGravaPctOpt = lab?.humedadGravaPct ?? input.materiales.humedadGravaPct ?? trazHum?.grava?.humedadPct;
    const tieneHumArena = humArenaPctOpt !== undefined && !isNaN(humArenaPctOpt);
    const tieneHumGrava = humGravaPctOpt !== undefined && !isNaN(humGravaPctOpt);
    const humArenaPct = tieneHumArena ? humArenaPctOpt! : 0;
    const humGravaPct = tieneHumGrava ? humGravaPctOpt! : 0;
    const absArenaPct = lab?.absorcionArenaPct ?? input.materiales.absorcionArenaPct ?? 1.01;
    const absGravaPct = lab?.absorcionGravaPct ?? input.materiales.absorcionGravaPct ?? 0.82;

    const dosifSnap: TrazabilidadDosificacionSnapshot = {
      codigoDosificacion: input.codigoMuestra,
      fechaHora,
      cliente: input.cliente || 'No especificado',
      ubicacionObra: input.ubicacionObra,
      elementosAFundir: input.elementosAFundir || input.obra || 'Estructural',
      resistenciaDiseno: input.resistenciaDiseno,
      volumenTotalObraM3: volObra,
      volumenBacheM3: 1,
      slumpObjetivoCm: slumpObj,
      mixer: conductorDosif,
      tipoGrava,
      cementoKg: input.materiales.cementoKg,
      arenaKg: input.materiales.arenaKg,
      gravaKg: input.materiales.gravaKg,
      arenaHumedaKgM3: result.arenaHumedaKgM3,
      gravaHumedaKgM3: result.gravaHumedaKgM3,
      aguaDisenoL: input.materiales.aguaLitros,
      aguaRealPlantaL: aguaPlantaL,
      aguaRealMaquinaL: aguaMaquinaL,
      laboratorio: {
        ...lab,
        procedencia,
        codigoArena: codArena,
        codigoGrava: codGrava,
        humedadArenaPct: tieneHumArena ? humArenaPct : undefined,
        humedadGravaPct: tieneHumGrava ? humGravaPct : undefined,
        absorcionArenaPct: absArenaPct,
        absorcionGravaPct: absGravaPct,
      },
      trazabilidadHumedad: trazHum,
    };

    // Trazabilidad compacta (omitirVolumenObra para evitar duplicar Volumen Total de Obra)
    curY = this.drawTrazabilidadDespachoBox(doc, curY, {
      humedad: trazHum,
      humedadFallbackArenaPct: tieneHumArena ? humArenaPct : undefined,
      humedadFallbackGravaPct: tieneHumGrava ? humGravaPct : undefined,
      dosificacion: dosifSnap,
      omitirVolumenObra: true,
    });

    // 1. TABLA DE DATOS DE LABORATORIO DE LOS MATERIALES
    const tLabRows: Array<{
      prop: string;
      origen: string;
      arena: string;
      grava: string;
      cemento: string;
      tipoFila: 'lab' | 'absorcion' | 'humedad';
    }> = [
      {
        prop: 'Peso Específico SSS',
        origen: 'Lab. Externo',
        arena: (lab?.densidadSssArena ?? input.materiales.densidadSssArena ?? 2.65).toFixed(3),
        grava: (lab?.densidadSssGrava ?? input.materiales.densidadSssGrava ?? 2.662).toFixed(3),
        cemento: (lab?.pesoEspecificoCemento ?? input.materiales.pesoEspecificoCemento ?? 3.15).toFixed(2),
        tipoFila: 'lab',
      },
      {
        prop: 'Peso Específico Seco',
        origen: 'Lab. Externo',
        arena: (lab?.densidadSecaArena ?? input.materiales.densidadSecaArena ?? 2.624).toFixed(3),
        grava: (lab?.densidadSecaGrava ?? input.materiales.densidadSecaGrava ?? 2.641).toFixed(3),
        cemento: '-',
        tipoFila: 'lab',
      },
      {
        prop: 'Módulo Finura / TMN',
        origen: 'Lab. Externo',
        arena: `MF ${(lab?.moduloFinuraArena ?? input.materiales.moduloFinuraArena ?? 3.40).toFixed(2)}`,
        grava: lab?.tamanoMaxNominalGrava || input.materiales.tamanoMaxNominalGrava || tipoGrava,
        cemento: 'Tipo HE',
        tipoFila: 'lab',
      },
      {
        prop: 'Peso Unit. Suelto (kg/m³)',
        origen: 'Lab. Externo',
        arena: `${lab?.pusArena ?? input.materiales.pusArena ?? 1778}`,
        grava: `${lab?.pusGrava ?? input.materiales.pusGrava ?? 1374}`,
        cemento: '-',
        tipoFila: 'lab',
      },
      {
        prop: 'Peso Unit. Compactado (kg/m³)',
        origen: 'Lab. Externo',
        arena: `${lab?.pucArena ?? input.materiales.pucArena ?? 1925}`,
        grava: `${lab?.pucGrava ?? input.materiales.pucGrava ?? 1480}`,
        cemento: '-',
        tipoFila: 'lab',
      },
      {
        prop: '% Absorción',
        origen: 'Control Planta',
        arena: `${absArenaPct.toFixed(2)} %`,
        grava: `${absGravaPct.toFixed(2)} %`,
        cemento: '-',
        tipoFila: 'absorcion',
      },
      {
        prop: '% Humedad Aplicada',
        origen: 'Control Planta',
        arena: tieneHumArena ? `${humArenaPct.toFixed(2)} %` : 'No registrada',
        grava: tieneHumGrava ? `${humGravaPct.toFixed(2)} %` : 'No registrada',
        cemento: '-',
        tipoFila: 'humedad',
      },
    ];

    curY = this.checkPageSpace(doc, curY, 44 + tLabRows.length * 17 + 12);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('1. DATOS DE LABORATORIO DE LOS MATERIALES:', 40, curY);
    curY += 11;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Procedencia: ${procedencia}  |  Cód. Arena: ${codArena}  |  Cód. Grava: ${codGrava}  |  Cemento Tipo HE (3.15)`, 40, curY);
    curY += 7;

    doc.setFillColor(30, 41, 59);
    doc.rect(40, curY, 515, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('PROPIEDAD FÍSICA', 46, curY + 12);
    doc.text('ORIGEN / CONTROL', 195, curY + 12);
    doc.text(`ARENA (${codArena})`, 288, curY + 12);
    doc.text(`GRAVA (${codGrava})`, 392, curY + 12);
    doc.text('CEMENTO', 498, curY + 12);
    curY += 18;

    tLabRows.forEach((r, idx) => {
      curY = this.checkPageSpace(doc, curY, 19);
      if (r.tipoFila === 'absorcion') {
        doc.setFillColor(209, 250, 229); // Verde esmeralda claro (Control Planta)
        doc.rect(40, curY, 515, 17, 'F');
      } else if (r.tipoFila === 'humedad') {
        doc.setFillColor(224, 242, 254); // Celeste claro (Control Planta)
        doc.rect(40, curY, 515, 17, 'F');
      } else if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, curY, 515, 17, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(40, curY, 515, 17, 'D');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      if (r.tipoFila === 'absorcion') {
        doc.setTextColor(6, 95, 70);
      } else if (r.tipoFila === 'humedad') {
        doc.setTextColor(3, 105, 161);
      } else {
        doc.setTextColor(30, 41, 59);
      }
      doc.text(r.prop, 46, curY + 12);

      doc.setFont('helvetica', r.tipoFila === 'lab' ? 'normal' : 'bold');
      doc.text(r.origen, 195, curY + 12);
      doc.text(r.arena, 288, curY + 12);
      doc.text(r.grava, 392, curY + 12);
      doc.text(r.cemento, 498, curY + 12);
      curY += 17;
    });

    curY += 14;

    // 2. DOSIFICACIÓN DE MEZCLA (ESTRICTO BACHE DE 1 m³)
    const plastDis = input.materiales.plastificanteCc || 0;
    const plastReal = input.materiales.plastificanteRealCc ?? result.plastificanteRealCc ?? plastDis;
    const retDis = input.materiales.retardanteCc || 0;
    const retReal = input.materiales.retardanteRealCc ?? result.retardanteRealCc ?? retDis;
    const impDis = input.materiales.impermeabilizanteCc || 0;
    const impReal = input.materiales.impermeabilizanteRealCc ?? result.impermeabilizanteRealCc ?? impDis;

    const arenaAporteL = result.aguaAportadaArenaL ?? 0;
    const gravaAporteL = result.aguaAportadaGravaL ?? 0;
    const arenaHumLibrePct = humArenaPct - absArenaPct;
    const gravaHumLibrePct = humGravaPct - absGravaPct;

    const filasMateriales = [
      {
        nombre: 'Cemento Tipo HE',
        diseno: `${input.materiales.cementoKg.toFixed(1)} kg/m³`,
        real: `${input.materiales.cementoKg.toFixed(1)} kg/m³`,
        extra: `${result.cementoSacosPorM3.toFixed(2)} sacos (50 kg)`,
      },
      {
        nombre: `Arena (${codArena})`,
        diseno: `${input.materiales.arenaKg.toFixed(1)} kg/m³ (Seca)`,
        real: `${(result.arenaHumedaKgM3 ?? input.materiales.arenaKg).toFixed(1)} kg/m³ (Balanza)`,
        extra: `${arenaAporteL >= 0 ? 'Aporta +' : 'Absorbe '}${arenaAporteL.toFixed(1)} L/m³`,
      },
      {
        nombre: `Grava (${tipoGrava})`,
        diseno: `${input.materiales.gravaKg.toFixed(1)} kg/m³ (Seca)`,
        real: `${(result.gravaHumedaKgM3 ?? input.materiales.gravaKg).toFixed(1)} kg/m³ (Balanza)`,
        extra: `${gravaAporteL >= 0 ? 'Aporta +' : 'Absorbe '}${gravaAporteL.toFixed(1)} L/m³`,
      },
      {
        nombre: 'Agua de Mezclado',
        diseno: `${input.materiales.aguaLitros.toFixed(1)} L/m³`,
        real: `${aguaPlantaL.toFixed(1)} L/m³ (Planta)`,
        extra: `Máq: ${aguaMaquinaL.toFixed(1)} L/m³`,
      },
      {
        nombre: 'Superplastificante',
        diseno: `${(plastDis / 1000).toFixed(2)} L/m³`,
        real: `${(plastReal / 1000).toFixed(2)} L/m³`,
        extra: `${result.dosisPlastificantePorSacoCc.toFixed(1)} cc/saco`,
      },
      {
        nombre: 'Retardante',
        diseno: `${(retDis / 1000).toFixed(2)} L/m³`,
        real: `${(retReal / 1000).toFixed(2)} L/m³`,
        extra: `${result.dosisRetardantePorSacoCc.toFixed(1)} cc/saco`,
      },
      {
        nombre: 'Impermeabilizante',
        diseno: `${(impDis / 1000).toFixed(2)} L/m³`,
        real: impReal > 0 ? `${(impReal / 1000).toFixed(2)} L/m³` : '0.00 L/m³ (No utilizado)',
        extra: impReal > 0 ? `${(result.dosisImpermeabilizantePorSacoCc ?? 0).toFixed(1)} cc/saco` : 'Sin dosificación',
      },
    ];

    curY = this.checkPageSpace(doc, curY, 44 + filasMateriales.length * 17);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('2. DOSIFICACIÓN DE MEZCLA (BACHE DE 1 m³):', 40, curY);
    curY += 7;

    doc.setFillColor(30, 41, 59);
    doc.rect(40, curY, 515, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('MATERIAL / ADITIVO', 46, curY + 12);
    doc.text('DISEÑO SECO (1 m³)', 195, curY + 12);
    doc.text('CARGA BALANZA (1 m³)', 320, curY + 12);
    doc.text('CONTROL POR 1 m³', 448, curY + 12);
    curY += 18;

    filasMateriales.forEach((r, idx) => {
      curY = this.checkPageSpace(doc, curY, 19);
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, curY, 515, 17, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(40, curY, 515, 17, 'D');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(r.nombre, 46, curY + 12);
      doc.text(r.diseno, 195, curY + 12);
      doc.setFont('helvetica', 'bold');
      doc.text(r.real, 320, curY + 12);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(r.extra, 448, curY + 12);
      curY += 17;
    });

    curY += 10;

    // DESGLOSE EXPLÍCITO DE CORRECCIÓN DE AGUA POR HUMEDAD Y ABSORCIÓN (1 m³)
    const boxAgH = 56;
    curY = this.checkPageSpace(doc, curY, boxAgH + 10);
    doc.setFillColor(240, 249, 255);
    doc.roundedRect(40, curY, 515, boxAgH, 4, 4, 'F');
    doc.setDrawColor(14, 165, 233);
    doc.roundedRect(40, curY, 515, boxAgH, 4, 4, 'D');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(3, 105, 161);
    doc.text('DESGLOSE DE AGUA LIBRE POR AGREGADOS (CORRECCIÓN EN PLANTA POR 1 m³):', 50, curY + 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      tieneHumArena
        ? `• Arena: Humedad ${humArenaPct.toFixed(2)}% - Absorción ${absArenaPct.toFixed(2)}% = ${arenaHumLibrePct >= 0 ? '+' : ''}${arenaHumLibrePct.toFixed(2)}%  ->  ${arenaAporteL >= 0 ? 'Aporta +' : 'Absorbe '}${arenaAporteL.toFixed(1)} L/m³`
        : '• Arena: Humedad no registrada (Sin corrección aplicada -> 0.0 L/m³)',
      50,
      curY + 31
    );
    doc.text(
      tieneHumGrava
        ? `• Grava: Humedad ${humGravaPct.toFixed(2)}% - Absorción ${absGravaPct.toFixed(2)}% = ${gravaHumLibrePct >= 0 ? '+' : ''}${gravaHumLibrePct.toFixed(2)}%  ->  ${gravaAporteL >= 0 ? 'Aporta +' : 'Absorbe '}${gravaAporteL.toFixed(1)} L/m³`
        : '• Grava: Humedad no registrada (Sin corrección aplicada -> 0.0 L/m³)',
      50,
      curY + 46
    );
    curY += boxAgH + 12;

    // BLOQUE ROJO CRÍTICO (SOLO AGUA REAL INGRESADA EN MÁQUINA vs AGUA PEDIDA POR PLANTA)
    curY = this.drawAguaRealMaquinaDosifRedBox(doc, curY, {
      aguaMaquinaL,
      aguaPlantaL,
    });

    const totalPages = doc.getNumberOfPages();
    this.stampMainFooters(doc, totalPages, `CivilLab JF • Hormiloja • Control Tecnológico de Hormigón ACI 211.1 / ASTM C94.`);

    const clienteLimpio = (input.cliente || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
    const nombreArchivo = `Dosificacion_${clienteLimpio}_${input.codigoMuestra.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    void this.exportarPdfSegunPlataforma(doc, nombreArchivo, {
      modulo: 'Dosificación',
      codigoMuestra: input.codigoMuestra,
      cliente: input.cliente,
    });
  }

  /**
   * Exporta reporte de Dosificación a CSV / Excel
   */
  static exportarDosificacionCsv(
    input: DosificacionInput,
    result: DosificacionResult,
    fechaHora: string = new Date().toISOString(),
    modificaciones?: string[]
  ): void {
    const totalAgregados = (input.materiales.arenaKg || 0) + (input.materiales.gravaKg || 0);
    const pctArenaTotal =
      result.porcentajeArenaAgregadoTotal ??
      (totalAgregados > 0 ? ((input.materiales.arenaKg || 0) / totalAgregados) * 100 : 0);
    const aguaPlantaL = result.aguaRealPlantaL ?? input.materiales.aguaLitros;
    const aguaMaquinaL =
      result.aguaRealMaquinaL ??
      input.aguaRealMaquinaL ??
      aguaPlantaL;

    const volObra = input.volumenTotalObraM3 ?? result.volumenTotalObraM3;
    const slumpObj = input.slumpObjetivoCm || result.slumpObjetivoCm;
    const trazHum = input.trazabilidadHumedad || result.trazabilidadHumedad;
    const lab = input.laboratorioMateriales || result.laboratorioMateriales;
    const modTexto = this.formatUltimaModificacion(modificaciones);

    const rows = [
      'CIVILLAB JF - DOSIFICACION Y DISENO DE MEZCLA DE HORMIGON (ACI 211.1 / ASTM C94)',
      `Empresa Productora de Hormigon,${input.empresa || this.EMPRESA_DEFECTO}`,
      `Elaborado por,${input.elaboradoPor || this.RESPONSABLE_DEFECTO}`,
      '',
      `Codigo Dosificacion,${input.codigoMuestra}`,
      `Cliente,"${input.cliente || 'No especificado'}"`,
      `Ubicacion de la Obra,"${input.ubicacionObra || 'No especificada'}"`,
      `Elementos a fundir,"${input.elementosAFundir || input.obra || 'Estructural'}"`,
      `Resistencia f'c,${input.resistenciaDiseno}`,
      `Volumen Total de Obra (m3),${volObra ?? 'No indicado'}`,
      `Base de Calculo (m3),1`,
      ...(slumpObj ? [`Slump Objetivo de Diseno,"${slumpObj}"`] : []),
      `Tipo de Grava,"${input.tipoGrava || result.tipoGrava || '25.00 mm (1")'}"`,
      `Conductor / Camion Mixer,"${normalizarNombreConductor(input.mixer || result.mixer)}"`,
      `Fecha y hora del ensayo,"${formatearFechaHoraGuionDMY(fechaHora)}"`,
      ...(modTexto ? [`Modificado el,"${modTexto}"`] : []),
      `Procedencia Agregados,"${lab?.procedencia || 'El Plateado - Loja'}"`,
      `Codigo Arena,${lab?.codigoArena || '01FA-HL-2026'}`,
      `Codigo Grava,${lab?.codigoGrava || '01CA-HL-2026'}`,
      ...(trazHum?.arena
        ? [`Humedad Arena Vinculada,${trazHum.arena.humedadPct.toFixed(2)}% (${trazHum.arena.codigoMuestra})`]
        : [
            `Humedad Arena Aplicada,${
              (lab?.humedadArenaPct ?? input.materiales.humedadArenaPct) !== undefined
                ? `${(lab?.humedadArenaPct ?? input.materiales.humedadArenaPct)!.toFixed(2)}%`
                : 'No registrada'
            }`,
          ]),
      ...(trazHum?.grava
        ? [`Humedad Grava Vinculada,${trazHum.grava.humedadPct.toFixed(2)}% (${trazHum.grava.codigoMuestra})`]
        : [
            `Humedad Grava Aplicada,${
              (lab?.humedadGravaPct ?? input.materiales.humedadGravaPct) !== undefined
                ? `${(lab?.humedadGravaPct ?? input.materiales.humedadGravaPct)!.toFixed(2)}%`
                : 'No registrada'
            }`,
          ]),
      `Agua Real Ingresada en Maquina (L/m3),${aguaMaquinaL.toFixed(1)}`,
      `Agua Pedida por Planta (L/m3),${aguaPlantaL.toFixed(1)}`,
      `Diferencia Maquina vs Planta (L/m3),${(aguaMaquinaL - aguaPlantaL).toFixed(1)}`,
      `Aporte/Absorcion Agua Arena (L/m3),${(result.aguaAportadaArenaL ?? 0).toFixed(1)}`,
      `Aporte/Absorcion Agua Grava (L/m3),${(result.aguaAportadaGravaL ?? 0).toFixed(1)}`,
      `% Arena / Agregado Total,${pctArenaTotal.toFixed(1)}%`,
      '',
      'MATERIAL,UNIDAD,DISEÑO SECO (1 m3),CARGA BALANZA (1 m3)',
      `Cemento Tipo HE,kg,${input.materiales.cementoKg.toFixed(2)},${input.materiales.cementoKg.toFixed(2)}`,
      `Cemento Tipo HE,Sacos 50kg,${result.cementoSacosPorM3.toFixed(2)},${result.cementoSacosPorM3.toFixed(2)}`,
      `Arena (${lab?.codigoArena || '01FA-HL-2026'}),kg,${input.materiales.arenaKg.toFixed(2)},${(result.arenaHumedaKgM3 ?? input.materiales.arenaKg).toFixed(2)}`,
      `Grava (${input.tipoGrava || result.tipoGrava || '25.00 mm (1")'}),kg,${input.materiales.gravaKg.toFixed(2)},${(result.gravaHumedaKgM3 ?? input.materiales.gravaKg).toFixed(2)}`,
      `Agua de Mezcla,Litros,${input.materiales.aguaLitros.toFixed(2)},${aguaPlantaL.toFixed(2)}`,
      `Superplastificante,L,${(input.materiales.plastificanteCc / 1000).toFixed(2)},${((input.materiales.plastificanteRealCc ?? result.plastificanteRealCc ?? input.materiales.plastificanteCc) / 1000).toFixed(2)}`,
      `Retardante,L,${(input.materiales.retardanteCc / 1000).toFixed(2)},${((input.materiales.retardanteRealCc ?? result.retardanteRealCc ?? input.materiales.retardanteCc) / 1000).toFixed(2)}`,
      `Impermeabilizante,L,${((input.materiales.impermeabilizanteCc || 0) / 1000).toFixed(2)},${((input.materiales.impermeabilizanteRealCc ?? result.impermeabilizanteRealCc ?? input.materiales.impermeabilizanteCc ?? 0) / 1000).toFixed(2)}`,
    ];

    this.descargarCsv(rows.join('\n'), `Dosificacion_${input.codigoMuestra}`);
  }

  /**
   * INFORME OFICIAL DE ROTURA DE PROBETAS Y RESISTENCIA A COMPRESIÓN (ASTM C39 / ACI 318)
   * Incluye Cadena Completa: Humedad -> Dosificación -> Agua Real Máquina (ROJO) -> Slump -> Roturas (kN, kg/cm², % cumplimiento)
   */
  static async exportarRoturasPdf(
    data: RoturasEnsayoData,
    fotos?: FotoRegistro[],
    elaboradoPor: string = data.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
    empresa: string = data.empresa || CivilLabExporter.EMPRESA_DEFECTO
  ): Promise<void> {
    const fotosHidratadas = await PhotoStorage.hidratarFotos(fotos || data.fotos);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const fechaEnsayoDMY = formatearFechaHoraGuionDMY(data.fechaEnsayo);
    const modTexto = this.formatUltimaModificacion(data.modificaciones);
    const elementos = data.elementosAFundir || data.obra || 'No especificados';
    const infoMolde = normalizarTipoCilindro(data.tipoCilindro);
    const dosifSnap = data.trazabilidadDosificacion;

    // Cabecera formal CivilLab JF
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 58, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text('CIVILLAB JF - INFORME DE ROTURA Y RESISTENCIA A COMPRESIÓN', 40, 31);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Empresa Productora de Hormigón: ${empresa} | ASTM C39 / ASTM C31 / ACI 318`, 40, 46);

    // Bloque superior TRAZABILIDAD DEL DESPACHO (Humedad -> Dosificación -> Abrams)
    let curY = this.drawTrazabilidadDespachoBox(doc, 70, {
      humedad: data.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
      dosificacion: dosifSnap,
      dosificacionCodigoFallback: data.codigoDosificacion,
      clienteFallback: data.cliente,
      ubicacionFallback: data.ubicacionObra,
      elementosFallback: elementos,
      fcFallback: data.resistenciaDiseno,
      volumenObraFallback: data.volumenM3,
      abrams: data.trazabilidadAbrams,
    });

    // 1. Datos del Cliente, Estructura y Muestreo
    curY = this.checkPageSpace(doc, curY, 88);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('1. INFORMACIÓN DEL CLIENTE, MUESTREO Y DIMENSIONES:', 40, curY);
    curY += 14;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    const rotIzqItems = [
      `• Cliente: ${data.cliente || 'No especificado'}`,
      `• Ubicación de la Obra: ${data.ubicacionObra || 'No indicada'}`,
      `• Elementos a fundir: ${elementos}`,
      `• Tipo de Probeta: ${infoMolde.etiqueta}`,
    ];
    let rotLeftY = curY;
    rotIzqItems.forEach((txt) => {
      const lineas = doc.splitTextToSize(txt, 258) as string[];
      doc.text(lineas, 48, rotLeftY);
      rotLeftY += lineas.length * 11.5 + 2;
    });

    const rotDerItems = [
      `• Código de Ensayo: ${data.codigoEnsayo}`,
      `• Muestra de Probetas: ${data.codigoMuestraProbeta}`,
      `• Conductor / Mixer: ${normalizarNombreConductor(data.mixer || dosifSnap?.mixer)}`,
      `• Fecha de Moldeo: ${formatearFechaDMY(data.fechaMoldeo)}`,
      `• Fecha y hora del ensayo: ${fechaEnsayoDMY} | Resp: ${elaboradoPor}`,
      ...(modTexto ? [`• Modificado el: ${modTexto}`] : []),
    ];
    let rotRightY = curY;
    rotDerItems.forEach((txt) => {
      const lineas = doc.splitTextToSize(txt, 230) as string[];
      doc.text(lineas, 320, rotRightY);
      rotRightY += lineas.length * 11.5 + 2;
    });

    curY = Math.max(rotLeftY, rotRightY) + 8;

    // 2. Asentamiento Obtenido (si Abrams está vinculado) o indicación explícita
    if (data.trazabilidadAbrams) {
      const abr = data.trazabilidadAbrams;
      curY = this.checkPageSpace(doc, curY, 54);
      doc.setFillColor(236, 253, 245);
      doc.roundedRect(40, curY, 515, 44, 5, 5, 'F');
      doc.setDrawColor(16, 185, 129);
      doc.roundedRect(40, curY, 515, 44, 5, 5, 'D');

      doc.setTextColor(6, 95, 70);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('ASENTAMIENTO OBTENIDO EN OBRA (CONO DE ABRAMS ASTM C143):', 52, curY + 16);

      doc.setFontSize(10);
      doc.setTextColor(4, 120, 87);
      doc.text(
        `${abr.asentamientoObtenidoCm.toFixed(1)} cm (${abr.asentamientoObtenidoMm.toFixed(0)} mm) — ${abr.consistencia}`,
        52,
        curY + 33
      );
      curY += 54;
    } else {
      curY = this.checkPageSpace(doc, curY, 50);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(40, curY, 515, 40, 5, 5, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(40, curY, 515, 40, 5, 5, 'D');

      doc.setTextColor(71, 85, 105);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('ASENTAMIENTO OBTENIDO EN OBRA (CONO DE ABRAMS ASTM C143):', 52, curY + 15);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Slump: No registrado para este despacho.', 52, curY + 30);
      curY += 50;
    }

    // 3. ÚNICO DATO DE AGUA EN ROJO + TABLA DOSIFICACIÓN VINCULADA (1 m³)
    const aguaMaqL = dosifSnap?.aguaRealMaquinaL ?? data.materialesDosificacion?.aguaLitros;
    if (aguaMaqL !== undefined) {
      curY = this.drawAguaIngresadaMaquinaSimpleRedBox(doc, curY, aguaMaqL);
    }

    if (dosifSnap || data.materialesDosificacion) {
      curY = this.drawDosificacionVinculada1M3Table(
        doc,
        curY,
        `2. DOSIFICACIÓN VINCULADA (CARGA POR 1 m³) — ${data.codigoDosificacion || dosifSnap?.codigoDosificacion || 'OFICIAL'}:`,
        dosifSnap,
        data.materialesDosificacion,
        data.tipoGrava
      );
    }

    // 4. RESALTADO VISUAL DE RESULTADO CRÍTICO (RESISTENCIA A COMPRESIÓN Y % CUMPLIMIENTO)
    const cumpleProm = data.promedioPorcentajeCumplimiento >= 100;
    const precaucionProm = data.promedioPorcentajeCumplimiento >= 85 && !cumpleProm;
    curY = this.checkPageSpace(doc, curY, 80);
    doc.setFillColor(cumpleProm ? 220 : precaucionProm ? 254 : 254, cumpleProm ? 252 : precaucionProm ? 243 : 226, cumpleProm ? 231 : precaucionProm ? 199 : 226);
    doc.roundedRect(40, curY, 515, 68, 6, 6, 'F');
    doc.setDrawColor(cumpleProm ? 5 : precaucionProm ? 217 : 220, cumpleProm ? 150 : precaucionProm ? 119 : 38, cumpleProm ? 105 : precaucionProm ? 6 : 38);
    doc.setLineWidth(1.5);
    doc.roundedRect(40, curY, 515, 68, 6, 6, 'D');

    doc.setTextColor(cumpleProm ? 6 : precaucionProm ? 146 : 153, cumpleProm ? 95 : precaucionProm ? 64 : 27, cumpleProm ? 70 : precaucionProm ? 14 : 27);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('RESUMEN CRÍTICO DE RESISTENCIA A COMPRESIÓN (ASTM C39):', 52, curY + 17);

    doc.setFontSize(18);
    doc.text(
      `PROMEDIO: ${data.promedioResistenciaKgCm2.toFixed(1)} kg/cm² (${data.promedioResistenciaMpa.toFixed(1)} MPa)`,
      52,
      curY + 42
    );
    doc.setFontSize(14);
    doc.text(
      `${data.promedioPorcentajeCumplimiento.toFixed(1)}% vs f'c`,
      415,
      curY + 41
    );
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text(
      `Diseño especificado: f'c = ${data.resistenciaDiseno} | Cilindros ensayados: ${data.probetas.length}`,
      52,
      curY + 58
    );

    doc.setLineWidth(1);
    curY += 80;

    // 5. Tabla de Resultados de Ensayo de Cilindros
    curY = this.checkPageSpace(doc, curY, 50 + data.probetas.length * 18);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('3. RESULTADOS DETALLADOS POR CILINDRO Y EDAD DE ROTURA:', 40, curY);
    curY += 10;

    doc.setFillColor(30, 41, 59);
    doc.rect(40, curY, 515, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('CILINDRO', 45, curY + 12);
    doc.text('EDAD / FECHA', 132, curY + 12);
    doc.text('CARGA (kN)', 225, curY + 12);
    doc.text('RESIST. kg/cm² (MPa)', 282, curY + 12);
    doc.text('% f\'c', 392, curY + 12);
    doc.text('FALLA', 435, curY + 12);
    doc.text('ESTADO', 508, curY + 12);

    curY += 18;
    const areaCm2 = infoMolde.areaCm2;

    data.probetas.forEach((p, idx) => {
      curY = this.checkPageSpace(doc, curY, 20, 'RESULTADOS DE ROTURA (CONT.)');
      const isAlt = idx % 2 === 1;
      if (isAlt) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, curY, 515, 17, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(40, curY + 17, 555, curY + 17);

      const cargaKnVal =
        p.cargaKn && p.cargaKn > 0
          ? p.cargaKn
          : (p.resistenciaCalculadaKgCm2 * areaCm2) / 101.97162;

      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text(p.probetaId.slice(0, 18), 45, curY + 12);

      doc.setFont('helvetica', 'normal');
      const fRotTxt = p.fechaRotura ? formatearFechaDMY(p.fechaRotura) : '-';
      doc.text(`${p.edadDias}d (${fRotTxt})`, 132, curY + 12);
      doc.text(cargaKnVal > 0 ? `${cargaKnVal.toFixed(1)}` : '-', 225, curY + 12);
      doc.setFont('helvetica', 'bold');
      doc.text(`${p.resistenciaCalculadaKgCm2.toFixed(1)} (${p.resistenciaCalculadaMpa.toFixed(1)})`, 282, curY + 12);

      if (p.porcentajeCumplimiento >= 100) {
        doc.setTextColor(5, 150, 105);
      } else if (p.porcentajeCumplimiento >= 85) {
        doc.setTextColor(217, 119, 6);
      } else {
        doc.setTextColor(225, 29, 72);
      }
      doc.text(`${p.porcentajeCumplimiento.toFixed(1)}%`, 392, curY + 12);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text((p.tipoFalla || 'Tipo 1').slice(0, 14), 435, curY + 12);

      doc.setFont('helvetica', 'bold');
      if (p.cumple) {
        doc.setTextColor(5, 150, 105);
        doc.text('CUMPLE', 508, curY + 12);
      } else {
        doc.setTextColor(217, 119, 6);
        doc.text('CONTROL', 508, curY + 12);
      }

      curY += 17;
    });

    // Fila de Promedio
    curY = this.checkPageSpace(doc, curY, 24);
    doc.setFillColor(241, 245, 249);
    doc.rect(40, curY, 515, 20, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.line(40, curY, 555, curY);
    doc.line(40, curY + 20, 555, curY + 20);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('PROMEDIO DEL LOTE:', 45, curY + 14);
    doc.text(`${data.promedioResistenciaKgCm2.toFixed(1)} kg/cm² (${data.promedioResistenciaMpa.toFixed(1)} MPa)`, 282, curY + 14);
    doc.setTextColor(cumpleProm ? 5 : 217, cumpleProm ? 150 : 119, cumpleProm ? 105 : 6);
    doc.text(`${data.promedioPorcentajeCumplimiento.toFixed(1)}%`, 392, curY + 14);

    curY += 32;

    // 6. Dictamen de Calidad y Conclusión Técnica
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const dictamenLineas = doc.splitTextToSize(`• ${data.dictamenCalidad}`, 495) as string[];
    const cemVal = dosifSnap?.cementoKg ?? data.materialesDosificacion?.cementoKg ?? '-';
    const aguaMaqCorrTxt = aguaMaqL !== undefined ? `${aguaMaqL.toFixed(1)} L/m³` : '-';
    const slumpCorrTxt = data.trazabilidadAbrams ? `${data.trazabilidadAbrams.asentamientoObtenidoCm.toFixed(1)} cm` : 'No registrado';
    const corrLineas = doc.splitTextToSize(
      `• Correlación técnica: La mezcla con Cemento Tipo HE ${cemVal} kg/m³, Agua Ingresada en Máquina ${aguaMaqCorrTxt} y Asentamiento ${slumpCorrTxt} registró un promedio de ${data.promedioResistenciaKgCm2.toFixed(1)} kg/cm² (${data.promedioPorcentajeCumplimiento.toFixed(1)}% respecto al f'c de ${data.resistenciaDiseno}).`,
      495
    ) as string[];
    const obsLineas = data.observaciones
      ? (doc.splitTextToSize(`• Observaciones: ${data.observaciones}`, 495) as string[])
      : [];
    const conclH = Math.max(52, 26 + (dictamenLineas.length + corrLineas.length + obsLineas.length) * 12 + 10);

    curY = this.checkPageSpace(doc, curY, conclH + 10);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40, curY, 515, conclH, 4, 4, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(40, curY, 515, conclH, 4, 4, 'D');

    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('4. CONCLUSIONES TÉCNICAS Y DICTAMEN DE CONFORMIDAD:', 50, curY + 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    let cy = curY + 30;
    doc.text(dictamenLineas, 50, cy);
    cy += dictamenLineas.length * 12 + 2;
    doc.text(corrLineas, 50, cy);
    if (obsLineas.length > 0) {
      cy += corrLineas.length * 12 + 2;
      doc.text(obsLineas, 50, cy);
    }

    curY += conclH + 14;

    const mainPages = doc.getNumberOfPages();
    this.stampMainFooters(
      doc,
      mainPages,
      `CivilLab JF • Hormiloja • Control de Calidad en Ingeniería Civil • Conforme a ASTM C39 y ACI 318.`
    );

    if (fotosHidratadas && fotosHidratadas.length > 0) {
      this.agregarSeccionFotos(doc, fotosHidratadas, curY, data.codigoEnsayo, 'Rotura de Cilindros ASTM C39', data.cliente);
    }

    const clienteLimpio = (data.cliente || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
    const nombreArchivo = `Informe_Roturas_${clienteLimpio}_${data.codigoEnsayo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    await this.exportarPdfSegunPlataforma(doc, nombreArchivo, {
      modulo: 'Roturas',
      codigoMuestra: data.codigoEnsayo,
      cliente: data.cliente,
    });
  }

  /**
   * Exporta reporte de Rotura de Probetas a CSV / Excel con Carga (kN) y Trazabilidad completa
   */
  static exportarRoturasCsv(data: RoturasEnsayoData): void {
    const infoMolde = normalizarTipoCilindro(data.tipoCilindro);
    const dosifSnap = data.trazabilidadDosificacion;
    const hum = data.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad;
    const humArena = hum?.arena?.humedadPct ?? dosifSnap?.laboratorio?.humedadArenaPct;
    const humGrava = hum?.grava?.humedadPct ?? dosifSnap?.laboratorio?.humedadGravaPct;
    const abr = data.trazabilidadAbrams;
    const modTexto = this.formatUltimaModificacion(data.modificaciones);
    const rows = [
      'CIVILLAB JF - ENSAYO DE RESISTENCIA A COMPRESION DE CILINDROS DE HORMIGON (ASTM C39)',
      `Empresa Productora de Hormigon,${data.empresa}`,
      `Elaborado por,${data.elaboradoPor}`,
      '',
      `Codigo de Ensayo,${data.codigoEnsayo}`,
      `Codigo Muestra Probetas,${data.codigoMuestraProbeta}`,
      `Cliente,"${data.cliente}"`,
      `Ubicacion de la Obra,"${data.ubicacionObra || 'No indicada'}"`,
      `Elementos a fundir,"${data.elementosAFundir}"`,
      `Volumen fundido (m3),${dosifSnap?.volumenTotalObraM3 ?? data.volumenM3 ?? 'No indicado'}`,
      `Fecha Moldeo en Obra,${formatearFechaDMY(data.fechaMoldeo)}`,
      `Fecha y hora del ensayo,"${formatearFechaHoraGuionDMY(data.fechaEnsayo)}"`,
      ...(modTexto ? [`Modificado el,"${modTexto}"`] : []),
      `Resistencia de Diseno f'c,${data.resistenciaDiseno}`,
      `Conductor / Camion Mixer,"${normalizarNombreConductor(data.mixer || dosifSnap?.mixer)}"`,
      `Dosificacion Vinculada,${data.codigoDosificacion || dosifSnap?.codigoDosificacion || 'No indicada'}`,
      `Tipo de Grava,"${data.tipoGrava || 'No indicada'}"`,
      ...(humArena !== undefined ? [`Humedad Arena Planta,${humArena.toFixed(2)}%${hum?.arena ? ` (${hum.arena.codigoMuestra})` : ''}`] : []),
      ...(humGrava !== undefined ? [`Humedad Grava Planta,${humGrava.toFixed(2)}%${hum?.grava ? ` (${hum.grava.codigoMuestra})` : ''}`] : []),
      ...(dosifSnap ? [
        `Agua Ingresada en Maquina (L/m3),${dosifSnap.aguaRealMaquinaL.toFixed(1)}`,
        `Cemento Tipo HE (kg/m3),${dosifSnap.cementoKg.toFixed(1)}`,
        `Arena Balanza (kg/m3),${(dosifSnap.arenaHumedaKgM3 ?? dosifSnap.arenaKg).toFixed(1)}`,
        `Grava Balanza (kg/m3),${(dosifSnap.gravaHumedaKgM3 ?? dosifSnap.gravaKg).toFixed(1)}`,
      ] : []),
      ...(abr ? [
        `Cono de Abrams Vinculado,${abr.codigoAbrams}`,
        `Asentamiento Obtenido,${abr.asentamientoObtenidoCm.toFixed(1)} cm (${abr.consistencia})`,
      ] : []),
      '',
      'PROBETA,EDAD (DIAS),FECHA ROTURA,CARGA MAX (kN),RESISTENCIA (kg/cm2),RESISTENCIA (MPa),% DISENO,TIPO FALLA,CUMPLE',
    ];

    data.probetas.forEach((p) => {
      const cargaKn =
        p.cargaKn && p.cargaKn > 0
          ? p.cargaKn
          : (p.resistenciaCalculadaKgCm2 * infoMolde.areaCm2) / 101.97162;
      rows.push(
        `"${p.probetaId}",${p.edadDias},"${p.fechaRotura ? formatearFechaDMY(p.fechaRotura) : '-'}",${cargaKn.toFixed(2)},${p.resistenciaCalculadaKgCm2.toFixed(2)},${p.resistenciaCalculadaMpa.toFixed(2)},${p.porcentajeCumplimiento.toFixed(2)}%,"${p.tipoFalla}",${p.cumple ? 'SI' : 'NO'}`
      );
    });

    rows.push('');
    rows.push(`PROMEDIO LOTE,,,,"${data.promedioResistenciaKgCm2.toFixed(2)} kg/cm2","${data.promedioResistenciaMpa.toFixed(2)} MPa","${data.promedioPorcentajeCumplimiento.toFixed(2)}%"`);
    rows.push(`DICTAMEN FINAL,"${data.dictamenCalidad}"`);

    this.descargarCsv(rows.join('\n'), `Roturas_${data.cliente.replace(/[^a-zA-Z0-9_-]/g, '_')}_${data.codigoEnsayo}`);
  }

  /**
   * Exporta informe exclusivo de laboratorio: DETERMINACIÓN DEL PORCENTAJE DE ABSORCIÓN (PDF)
   * Normas: ASTM C128 (Arena) / ASTM C127 (Grava)
   * Sin campos de obra, propietario, ubicación, elemento estructural ni responsable de fundición.
   */
  static exportarAbsorcionPdf(
    result: AbsorcionResult,
    fechaHora: string,
    codigoEnsayo = 'ABS-01',
    modificaciones?: string[]
  ): void {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const fechaDMY = formatearFechaHoraGuionDMY(fechaHora);
    const modTexto = this.formatUltimaModificacion(modificaciones);
    const esArena = result.tipoAgregado === 'Arena';

    // Cabecera formal de laboratorio
    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 595, 58, 'F');
    doc.setFillColor(13, 148, 136);
    doc.rect(0, 55, 595, 3, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.text('DETERMINACIÓN DEL PORCENTAJE DE ABSORCIÓN', 40, 30);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `CivilLab JF • Ensayo de Laboratorio • Norma ${result.normaAplicable} (${result.tipoAgregadoLabel})`,
      40,
      46
    );

    // Bloque de identificación exclusivo de laboratorio
    const metaBoxH = modTexto ? 70 : 58;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40, 72, 515, metaBoxH, 5, 5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(1);
    doc.roundedRect(40, 72, 515, metaBoxH, 5, 5, 'D');

    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Tipo de Agregado:', 55, 91);
    doc.text('Norma Aplicable:', 310, 91);
    doc.text('Código de Ensayo:', 55, 110);
    doc.text('Fecha y hora del ensayo:', 310, 110);

    doc.setTextColor(esArena ? 15 : 180, esArena ? 118 : 83, esArena ? 110 : 9);
    doc.setFont('helvetica', 'bold');
    doc.text(result.tipoAgregadoLabel, 148, 91);
    doc.text(result.normaAplicable, 410, 91);

    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.text(codigoEnsayo, 148, 110);
    doc.text(fechaDMY, 422, 110);
    if (modTexto) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Modificado el: ${modTexto}`, 310, 127);
    }

    // 1. Tabla de pesos ingresados
    let y = modTexto ? 162 : 152;
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('1. TABLA DE PESOS INGRESADOS:', 40, y);
    y += 9;

    doc.setFillColor(30, 41, 59);
    doc.rect(40, y, 515, 20, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('DESCRIPCIÓN DE LA MEDICIÓN', 52, y + 13);
    doc.text('VALOR', 395, y + 13);
    doc.text('UNIDAD', 485, y + 13);
    y += 20;

    const filasPesos = [
      {
        concepto: 'Peso de la muestra saturada superficialmente seca (SSS)',
        valor: result.pesoSssG.toFixed(2),
        unidad: 'g',
      },
      {
        concepto: 'Peso de la muestra seca en horno',
        valor: result.pesoSecoG.toFixed(2),
        unidad: 'g',
      },
      {
        concepto: 'Diferencia de masa (Peso SSS - Peso seco)',
        valor: result.diferenciaMasaG.toFixed(2),
        unidad: 'g',
      },
    ];

    filasPesos.forEach((fila, idx) => {
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, y, 515, 20, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(40, y, 515, 20, 'D');

      doc.setTextColor(30, 41, 59);
      doc.setFont('helvetica', idx === 2 ? 'bold' : 'normal');
      doc.setFontSize(8);
      doc.text(fila.concepto, 52, y + 13);
      doc.setFont('courier', 'bold');
      doc.text(fila.valor, 395, y + 13);
      doc.setFont('helvetica', 'normal');
      doc.text(fila.unidad, 485, y + 13);
      y += 20;
    });

    // 2. Fórmula utilizada
    y += 22;
    y = this.checkPageSpace(doc, y, 60);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('2. FÓRMULA UTILIZADA:', 40, y);
    y += 9;

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(40, y, 515, 32, 4, 4, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(40, y, 515, 32, 4, 4, 'D');
    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(result.formulaTexto, 55, y + 20);

    // 3. Sustitución numérica paso a paso
    y += 50;
    y = this.checkPageSpace(doc, y, 115);
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('3. SUSTITUCIÓN NUMÉRICA PASO A PASO:', 40, y);
    y += 9;

    doc.setFillColor(248, 250, 252);
    doc.roundedRect(40, y, 515, 90, 5, 5, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(40, y, 515, 90, 5, 5, 'D');

    const razon = result.diferenciaMasaG / result.pesoSecoG;
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Paso 1 (Diferencia de masa): ${result.pesoSssG.toFixed(2)} g - ${result.pesoSecoG.toFixed(2)} g = ${result.diferenciaMasaG.toFixed(2)} g`,
      54,
      y + 20
    );
    doc.text(
      `Paso 2 (Sustitución):        Absorción (%) = (${result.diferenciaMasaG.toFixed(2)} g / ${result.pesoSecoG.toFixed(2)} g) × 100`,
      54,
      y + 39
    );
    doc.text(
      `Paso 3 (Cálculo):            Absorción (%) = ${razon.toFixed(6)} × 100 = ${result.absorcionPct.toFixed(4)} %`,
      54,
      y + 58
    );
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 118, 110);
    doc.text(
      `Paso 4 (Redondeo final):     Absorción = ${result.absorcionPct.toFixed(2)} %`,
      54,
      y + 77
    );

    // 4. Resultado Final Destacado
    y += 110;
    y = this.checkPageSpace(doc, y, 80);
    doc.setFillColor(226, 241, 231);
    doc.roundedRect(40, y, 515, 74, 6, 6, 'F');
    doc.setDrawColor(27, 77, 62);
    doc.setLineWidth(1.5);
    doc.roundedRect(40, y, 515, 74, 6, 6, 'D');

    doc.setTextColor(27, 77, 62);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`4. RESULTADO FINAL (${result.normaAplicable}):`, 55, y + 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`• Diferencia de masa: ${result.diferenciaMasaG.toFixed(2)} g`, 55, y + 48);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.text(`Absorción: ${result.absorcionPct.toFixed(2)} %`, 285, y + 50);

    this.stampMainFooters(
      doc,
      doc.getNumberOfPages(),
      `CivilLab JF • Determinación del Porcentaje de Absorción (${result.normaAplicable}).`
    );

    const nombreArchivo = `Absorcion_${result.tipoAgregado}_${codigoEnsayo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    void this.exportarPdfSegunPlataforma(doc, nombreArchivo, {
      modulo: 'Absorción de Agregados',
      codigoMuestra: codigoEnsayo,
    });
  }

  /**
   * Exporta informe exclusivo de laboratorio de Absorción de Agregados a CSV / Excel
   * Sin campos de obra, propietario, ubicación, elemento estructural ni responsable de fundición.
   */
  static exportarAbsorcionCsv(
    result: AbsorcionResult,
    fechaHora: string,
    codigoEnsayo = 'ABS-01',
    modificaciones?: string[]
  ): void {
    const fechaDMY = formatearFechaHoraGuionDMY(fechaHora);
    const modTexto = this.formatUltimaModificacion(modificaciones);
    const razon = result.diferenciaMasaG / result.pesoSecoG;
    const rows = [
      'DETERMINACION DEL PORCENTAJE DE ABSORCION',
      `Codigo de Ensayo,${codigoEnsayo}`,
      `Tipo de Agregado,"${result.tipoAgregadoLabel}"`,
      `Norma Aplicable,${result.normaAplicable}`,
      `Fecha y hora del ensayo,"${fechaDMY}"`,
      ...(modTexto ? [`Modificado el,"${modTexto}"`] : []),
      '',
      'TABLA DE PESOS INGRESADOS,VALOR,UNIDAD',
      `Peso de la muestra saturada superficialmente seca (SSS),${result.pesoSssG.toFixed(2)},g`,
      `Peso de la muestra seca en horno,${result.pesoSecoG.toFixed(2)},g`,
      `Diferencia de masa (Peso SSS - Peso seco),${result.diferenciaMasaG.toFixed(2)},g`,
      '',
      'FORMULA Y SUSTITUCION NUMERICA PASO A PASO',
      `Formula utilizada,"${result.formulaTexto}"`,
      `Paso 1 - Diferencia de masa,"${result.pesoSssG.toFixed(2)} g - ${result.pesoSecoG.toFixed(2)} g = ${result.diferenciaMasaG.toFixed(2)} g"`,
      `Paso 2 - Sustitucion,"(${result.diferenciaMasaG.toFixed(2)} g / ${result.pesoSecoG.toFixed(2)} g) x 100"`,
      `Paso 3 - Calculo,"${razon.toFixed(6)} x 100 = ${result.absorcionPct.toFixed(4)} %"`,
      '',
      'RESULTADO FINAL,VALOR,UNIDAD',
      `Diferencia de masa,${result.diferenciaMasaG.toFixed(2)},g`,
      `Porcentaje de Absorcion,${result.absorcionPct.toFixed(2)},%`,
    ];

    this.descargarCsv(
      rows.join('\n'),
      `Absorcion_${result.tipoAgregado}_${codigoEnsayo.replace(/[^a-zA-Z0-9_-]/g, '_')}`
    );
  }

  /**
   * Helper privado para descargar archivo Excel (.xlsx en Android Capacitor / .csv en Web)
   */
  private static descargarCsv(content: string, filename: string): void {
    void exportarExcelDesdeCsv(content, `${filename}_${Date.now()}`);
  }
}
