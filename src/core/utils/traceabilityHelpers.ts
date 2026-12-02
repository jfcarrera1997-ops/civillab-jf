import { HistoryItem, HistoryStorage } from '../storage/HistoryStorage';
import { DosificacionResult } from '../math/DosificacionEngine';
import { AbramsResult } from '../math/ConoAbramsEngine';
import {
  LaboratorioMaterialesDosif,
  TrazabilidadAbramsSnapshot,
  TrazabilidadDosificacionSnapshot,
  TrazabilidadHumedadRef,
} from '../types/Traceability';
import { traducirConductorSiLegacy } from './conductoresMixer';

export function normalizarClienteClave(cli?: string): string {
  return (cli || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:]+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function toNum(v: any): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function construirDosifSnapshot(
  dosifItem: HistoryItem<DosificacionResult> | null | undefined
): TrazabilidadDosificacionSnapshot | undefined {
  if (!dosifItem) return undefined;
  const de = (dosifItem.datosEntrada || {}) as Record<string, any>;
  const res = (dosifItem.resultado || {}) as Partial<DosificacionResult> & Record<string, any>;

  const trazHumedad: TrazabilidadHumedadRef | undefined =
    de.trazabilidadHumedad || res.trazabilidadHumedad;

  const existing = de.trazabilidadDosificacion as TrazabilidadDosificacionSnapshot | undefined;

  const labRaw = (existing?.laboratorio || de.laboratorioMateriales || res.laboratorioMateriales || {}) as LaboratorioMaterialesDosif;
  const humArenaNum =
    labRaw.humedadArenaPct ??
    toNum(de.humedadArenaPct) ??
    toNum(de.materiales?.humedadArenaPct) ??
    trazHumedad?.arena?.humedadPct;
  const humGravaNum =
    labRaw.humedadGravaPct ??
    toNum(de.humedadGravaPct) ??
    toNum(de.materiales?.humedadGravaPct) ??
    trazHumedad?.grava?.humedadPct;
  const absArenaNum =
    labRaw.absorcionArenaPct ??
    toNum(de.absorcionArenaPct) ??
    toNum(de.materiales?.absorcionArenaPct);
  const absGravaNum =
    labRaw.absorcionGravaPct ??
    toNum(de.absorcionGravaPct) ??
    toNum(de.materiales?.absorcionGravaPct);

  const labCompleto: LaboratorioMaterialesDosif = {
    ...labRaw,
    procedencia: labRaw.procedencia || 'El Plateado - Loja',
    codigoArena: labRaw.codigoArena || '01FA-HL-2026',
    codigoGrava: labRaw.codigoGrava || '01CA-HL-2026',
    absorcionArenaPct: absArenaNum,
    humedadArenaPct: humArenaNum,
    absorcionGravaPct: absGravaNum,
    humedadGravaPct: humGravaNum,
  };

  if (existing && existing.codigoDosificacion) {
    const arBase = existing.arenaKg ?? Number(de.arenaKg ?? de.materiales?.arenaKg ?? 0);
    const grBase = existing.gravaKg ?? Number(de.gravaKg ?? de.materiales?.gravaKg ?? 0);
    const mixerNormalizado = traducirConductorSiLegacy(existing.mixer || de.mixer || res.mixer);
    return {
      ...existing,
      mixer: mixerNormalizado,
      arenaHumedaKgM3:
        existing.arenaHumedaKgM3 ??
        (humArenaNum !== undefined ? arBase * (1 + humArenaNum / 100) : arBase),
      gravaHumedaKgM3:
        existing.gravaHumedaKgM3 ??
        (humGravaNum !== undefined ? grBase * (1 + humGravaNum / 100) : grBase),
      aguaAportadaArenaL: existing.aguaAportadaArenaL ?? res.aguaAportadaArenaL,
      aguaAportadaGravaL: existing.aguaAportadaGravaL ?? res.aguaAportadaGravaL,
      laboratorio: labCompleto,
      trazabilidadHumedad: existing.trazabilidadHumedad || trazHumedad,
    };
  }

  const cem = Number(de.cementoKg ?? de.materiales?.cementoKg ?? 0);
  const ar = Number(de.arenaKg ?? de.materiales?.arenaKg ?? 0);
  const gr = Number(de.gravaKg ?? de.materiales?.gravaKg ?? 0);
  const agDis = Number(de.aguaLitros ?? de.materiales?.aguaLitros ?? 0);
  const agPlanta = res.aguaRealPlantaL ?? agDis;
  const agMaq = Number(
    res.aguaRealMaquinaL ??
      (de.aguaRealMaquinaL !== undefined && de.aguaRealMaquinaL !== '' ? de.aguaRealMaquinaL : agPlanta)
  );
  const agEf =
    res.aguaTotalEfectivaL ??
    agMaq + (res.aguaAportadaArenaL ?? 0) + (res.aguaAportadaGravaL ?? 0);
  const acEf =
    res.relacionAcEfectivaReal ??
    (cem > 0 ? agEf / cem : res.relacionAguaCemento ?? (cem > 0 ? agDis / cem : 0));

  const totalAgregados = ar + gr;
  const pctArena =
    res.porcentajeArenaAgregadoTotal ??
    (totalAgregados > 0 ? (ar / totalAgregados) * 100 : undefined);

  const volObraRaw =
    de.volumenTotalObraM3 !== undefined && de.volumenTotalObraM3 !== ''
      ? Number(de.volumenTotalObraM3)
      : res.volumenTotalObraM3 ??
        (de.volumenMezclaM3 !== undefined && de.volumenMezclaM3 !== '' && Number(de.volumenMezclaM3) !== 1
          ? Number(de.volumenMezclaM3)
          : undefined);

  const arenaHumeda =
    res.arenaHumedaKgM3 ??
    (humArenaNum !== undefined ? ar * (1 + humArenaNum / 100) : ar);
  const gravaHumeda =
    res.gravaHumedaKgM3 ??
    (humGravaNum !== undefined ? gr * (1 + humGravaNum / 100) : gr);

  return {
    codigoDosificacion: de.codigoMuestra || dosifItem.identificador.split('•')[0].trim(),
    fechaHora: dosifItem.fecha,
    cliente: de.cliente || 'No especificado',
    ubicacionObra: de.ubicacionObra,
    elementosAFundir: de.elementosAFundir || de.obra || 'Estructural',
    resistenciaDiseno: de.resistenciaDiseno || '210 kg/cm²',
    volumenTotalObraM3: Number.isFinite(volObraRaw as number) ? (volObraRaw as number) : undefined,
    volumenBacheM3: 1,
    slumpObjetivoCm: de.slumpObjetivoCm || res.slumpObjetivoCm,
    mixer: traducirConductorSiLegacy(de.mixer || res.mixer),
    tipoGrava: de.tipoGrava || res.tipoGrava || de.materiales?.tipoGrava,
    cementoKg: cem,
    arenaKg: ar,
    gravaKg: gr,
    arenaHumedaKgM3: arenaHumeda,
    gravaHumedaKgM3: gravaHumeda,
    aguaAportadaArenaL: res.aguaAportadaArenaL,
    aguaAportadaGravaL: res.aguaAportadaGravaL,
    aguaDisenoL: agDis,
    aguaRealPlantaL: agPlanta,
    aguaMaxPermitidaL: res.aguaMaxPlantaL,
    aguaRealMaquinaL: agMaq,
    variacionAguaMaquinaL: res.variacionAguaMaquinaL,
    aguaTotalEfectivaL: agEf,
    relacionAcDiseno: res.relacionAguaCemento,
    relacionAcMaxima: res.acMaxima ?? de.materiales?.acMaxima,
    relacionAcEfectivaReal: acEf,
    plastificanteCc: Number(de.plastificanteCc ?? de.materiales?.plastificanteCc ?? 0),
    plastificanteRealCc: Number(
      res.plastificanteRealCc ?? de.plastificanteRealCc ?? de.plastificanteCc ?? de.materiales?.plastificanteCc ?? 0
    ),
    retardanteCc: Number(de.retardanteCc ?? de.materiales?.retardanteCc ?? 0),
    retardanteRealCc: Number(
      res.retardanteRealCc ?? de.retardanteRealCc ?? de.retardanteCc ?? de.materiales?.retardanteCc ?? 0
    ),
    impermeabilizanteCc: Number(de.impermeabilizanteCc ?? de.materiales?.impermeabilizanteCc ?? 0),
    impermeabilizanteRealCc: Number(
      res.impermeabilizanteRealCc ?? de.impermeabilizanteRealCc ?? de.impermeabilizanteCc ?? de.materiales?.impermeabilizanteCc ?? 0
    ),
    porcentajeArenaAgregadoTotal: pctArena,
    laboratorio: labCompleto,
    trazabilidadHumedad: trazHumedad,
  };
}

export function construirAbramsSnapshot(
  abramsItem: HistoryItem<AbramsResult> | null | undefined
): TrazabilidadAbramsSnapshot | undefined {
  if (!abramsItem || !abramsItem.resultado) return undefined;
  const de = (abramsItem.datosEntrada || {}) as Record<string, any>;
  const res = abramsItem.resultado;

  return {
    codigoAbrams: de.codigoMuestra || abramsItem.identificador.split('•')[0].trim(),
    fechaHora: abramsItem.createdAt || abramsItem.fecha,
    asentamientoObtenidoCm: res.asentamientoCm,
    asentamientoObtenidoMm: res.asentamientoMm,
    consistencia: res.consistencia,
    mixer: traducirConductorSiLegacy(de.mixer),
  };
}

export function buscarDosificacionSnapshotPorCodigo(
  codigoDosificacion?: string,
  clienteFallback?: string
): TrazabilidadDosificacionSnapshot | undefined {
  if (!codigoDosificacion && !clienteFallback) return undefined;
  const dosifs = HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion');
  const codLimpio = (codigoDosificacion || '').trim().toLowerCase();
  const cliLimpio = normalizarClienteClave(clienteFallback);
  const match =
    (codLimpio
      ? dosifs.find(
          (d) =>
            (d.datosEntrada?.codigoMuestra || d.identificador.split('•')[0].trim())
              .toLowerCase()
              .trim() === codLimpio
        )
      : undefined) ||
    (!codLimpio && cliLimpio
      ? dosifs.find(
          (d) => normalizarClienteClave(d.datosEntrada?.cliente) === cliLimpio
        )
      : undefined);
  return construirDosifSnapshot(match);
}

export function buscarAbramsSnapshotVinculado(params: {
  codigoAbrams?: string;
  codigoDosificacion?: string;
  cliente?: string;
}): TrazabilidadAbramsSnapshot | undefined {
  const conos = HistoryStorage.obtenerHistorial<AbramsResult>('abrams');
  const codA = (params.codigoAbrams || '').trim().toLowerCase();
  const codD = (params.codigoDosificacion || '').trim().toLowerCase();
  const cli = normalizarClienteClave(params.cliente);

  if (codA) {
    const byAbramsCode = conos.find(
      (a) =>
        (a.datosEntrada?.codigoMuestra || a.identificador.split('•')[0].trim())
          .toLowerCase()
          .trim() === codA
    );
    if (byAbramsCode) {
      const aDosif = (byAbramsCode.datosEntrada?.codigoDosificacion || '').toLowerCase().trim();
      if (!codD || !aDosif || aDosif === codD) {
        return construirAbramsSnapshot(byAbramsCode);
      }
    }
  }

  if (codD) {
    const byDosif = conos.find(
      (a) => (a.datosEntrada?.codigoDosificacion || '').toLowerCase().trim() === codD
    );
    return construirAbramsSnapshot(byDosif);
  }

  if (cli) {
    const byCliSinDosif = conos.find(
      (a) =>
        !a.datosEntrada?.codigoDosificacion &&
        normalizarClienteClave(a.datosEntrada?.cliente) === cli
    );
    return construirAbramsSnapshot(byCliSinDosif);
  }

  return undefined;
}

/**
 * Resuelve de manera estricta el Cono de Abrams vinculado a una Probeta o Rotura:
 * si el ensayo tiene código de dosificación, solo retorna un Cono de ese mismo despacho.
 */
export function resolverAbramsSeguroParaEnsayo(
  entObj: Record<string, any> = {},
  resObj: Record<string, any> = {}
): TrazabilidadAbramsSnapshot | undefined {
  const codD = (
    entObj.codigoDosificacion ||
    resObj.codigoDosificacion ||
    entObj.trazabilidadDosificacion?.codigoDosificacion ||
    resObj.trazabilidadDosificacion?.codigoDosificacion ||
    ''
  )
    .toString()
    .trim()
    .toLowerCase();

  const codA = (
    entObj.codigoAbrams ||
    resObj.codigoAbrams ||
    entObj.trazabilidadAbrams?.codigoAbrams ||
    resObj.trazabilidadAbrams?.codigoAbrams ||
    ''
  )
    .toString()
    .trim();

  const cliente = entObj.cliente || resObj.cliente || entObj.trazabilidadDosificacion?.cliente;

  const buscado = buscarAbramsSnapshotVinculado({
    codigoAbrams: codA || undefined,
    codigoDosificacion: codD || undefined,
    cliente,
  });
  if (buscado) return buscado;

  // Si no está en historial (p. ej. fue eliminado después), validar que el snapshot guardado no pertenezca a otro despacho
  const snapExistente = (resObj.trazabilidadAbrams || entObj.trazabilidadAbrams) as
    | TrazabilidadAbramsSnapshot
    | undefined;
  if (!snapExistente) return undefined;

  if (codD && snapExistente.codigoAbrams) {
    const conos = HistoryStorage.obtenerHistorial<AbramsResult>('abrams');
    const conoHist = conos.find(
      (a) =>
        (a.datosEntrada?.codigoMuestra || a.identificador.split('•')[0].trim())
          .toLowerCase()
          .trim() === snapExistente.codigoAbrams.toLowerCase().trim()
    );
    if (conoHist) {
      const aDosif = (conoHist.datosEntrada?.codigoDosificacion || '').toLowerCase().trim();
      if (aDosif && aDosif !== codD) {
        return undefined;
      }
    }
  }

  return snapExistente;
}
