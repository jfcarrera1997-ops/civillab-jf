/**
 * CivilLab JF - Tipos compartidos de Trazabilidad en Cascada
 * Cadena: Humedad de Planta -> Dosificación por Cliente -> Cono de Abrams -> Probetas -> Roturas
 */

export interface TrazabilidadHumedadAridoRef {
  id?: string;
  codigoMuestra: string;
  fechaHora: string;
  tipoArido: 'Arena' | 'Grava';
  acopioProcedencia?: string;
  condicionClimatica?: string;
  humedadPct: number;
  absorcionRefPct?: number;
  humedadLibrePct?: number;
  pesoTaraG?: number;
  pesoHumedoG?: number;
  pesoSecoG?: number;
  masaAguaG?: number;
  elaboradoPor?: string;
}

export interface TrazabilidadHumedadRef {
  arena?: TrazabilidadHumedadAridoRef;
  grava?: TrazabilidadHumedadAridoRef;
}

export interface LaboratorioMaterialesDosif {
  procedencia?: string;
  codigoArena?: string;
  codigoGrava?: string;

  densidadSssArena?: number;
  densidadSecaArena?: number;
  moduloFinuraArena?: number;
  pusArena?: number;
  pucArena?: number;
  absorcionArenaPct?: number;
  humedadArenaPct?: number;

  densidadSssGrava?: number;
  densidadSecaGrava?: number;
  tamanoMaxNominalGrava?: string;
  pusGrava?: number;
  pucGrava?: number;
  absorcionGravaPct?: number;
  humedadGravaPct?: number;

  pesoEspecificoCemento?: number;
}

export interface TrazabilidadDosificacionSnapshot {
  codigoDosificacion: string;
  fechaHora: string;
  cliente: string;
  ubicacionObra?: string;
  elementosAFundir: string;
  resistenciaDiseno: string;
  volumenTotalObraM3?: number;
  volumenBacheM3: number;
  slumpObjetivoCm?: string;
  mixer?: string;
  tipoGrava?: string;

  cementoKg: number;
  arenaKg: number;
  gravaKg: number;
  arenaHumedaKgM3?: number;
  gravaHumedaKgM3?: number;

  aguaAportadaArenaL?: number;
  aguaAportadaGravaL?: number;
  aguaDisenoL: number;
  aguaRealPlantaL?: number;
  aguaMaxPermitidaL?: number;
  aguaRealMaquinaL: number;
  variacionAguaMaquinaL?: number;
  aguaTotalEfectivaL?: number;
  relacionAcDiseno?: number;
  relacionAcMaxima?: number;
  relacionAcEfectivaReal?: number;

  plastificanteCc?: number;
  plastificanteRealCc?: number;
  retardanteCc?: number;
  retardanteRealCc?: number;
  impermeabilizanteCc?: number;
  impermeabilizanteRealCc?: number;

  porcentajeArenaAgregadoTotal?: number;
  laboratorio?: LaboratorioMaterialesDosif;
  trazabilidadHumedad?: TrazabilidadHumedadRef;
}

export interface TrazabilidadAbramsSnapshot {
  codigoAbrams: string;
  fechaHora: string;
  asentamientoObjetivoCm?: string;
  asentamientoObtenidoCm: number;
  asentamientoObtenidoMm: number;
  consistencia: string;
  temperaturaHormigonC?: number;
  mixer?: string;
  tiempoTransporte?: string;
}
