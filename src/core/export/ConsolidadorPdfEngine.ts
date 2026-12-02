/**
 * CivilLab - Motor Consolidador de Informes Técnicos en PDF y Excel
 * Agrupa cronológicamente por Fecha + Cliente/Despacho con vinculación exacta de Humedad
 */

import jsPDF from 'jspdf';
import {
  HistoryStorage,
  HistoryItem,
  FotoRegistro,
  obtenerTimestampCreacion,
  obtenerCreatedAtIso,
} from '../storage/HistoryStorage';
import { PhotoStorage } from '../storage/PhotoStorage';
import { HumedadResult } from '../math/HumedadEngine';
import { GranulometriaResult, validarModuloFinuraAstmc33 } from '../math/GranulometriaEngine';
import { AbramsResult } from '../math/ConoAbramsEngine';
import { AbsorcionResult } from '../math/AbsorcionEngine';
import { DosificacionInput, DosificacionResult } from '../math/DosificacionEngine';
import {
  MoldeoProbetasData,
  RoturasEnsayoData,
  CivilLabExporter,
  normalizarTipoCilindro,
  clasificarFotosProbetas,
} from './CivilLabExporter';
import { InformesFolderStorage } from '../storage/InformesFolderStorage';
import {
  formatearFechaDMY,
  formatearFechaHoraGuionDMY,
  parsearFechaFlexible,
} from '../utils/dateFormatter';
import { compartirPdfNativoCapacitor, exportarExcelDesdeCsv } from '../utils/shareReport';
import { TrazabilidadHumedadAridoRef } from '../types/Traceability';
import {
  buscarDosificacionSnapshotPorCodigo,
  normalizarClienteClave,
  resolverAbramsSeguroParaEnsayo,
} from '../utils/traceabilityHelpers';
import { normalizarNombreConductor, traducirConductorSiLegacy } from '../utils/conductoresMixer';

export type TipoEnsayoInforme =
  | 'todos'
  | 'humedad'
  | 'dosificacion'
  | 'abrams'
  | 'probetas_cilindros'
  | 'granulometria'
  | 'absorcion'
  | 'compresion'
  | 'roturas';

export type ModuloEnsayo =
  | 'humedad'
  | 'granulometria'
  | 'dosificacion'
  | 'compresion'
  | 'abrams'
  | 'roturas'
  | 'absorcion';

export interface EnsayoFiltrado {
  id: string;
  modulo: ModuloEnsayo;
  nombreModulo: string;
  norma: string;
  codigoMuestra: string;
  cliente: string;
  obra: string;
  fechaTexto: string;
  fechaDate: Date;
  createdAtIso: string;
  modificaciones?: string[];
  resultadoPrincipal: string;
  resultadoSecundario: string;
  itemOriginal: HistoryItem;
  incluirEnConsolidado: boolean;
  esHumedadVinculada?: boolean;
  bloqueKey?: string;
  bloqueLabel?: string;
}

const NOMBRES_MODULO: Record<ModuloEnsayo, { nombre: string; norma: string }> = {
  humedad: { nombre: 'Contenido de Humedad', norma: 'ASTM D2216' },
  granulometria: { nombre: 'Granulometría de Áridos', norma: 'ASTM C136' },
  dosificacion: { nombre: 'Dosificación de Mezcla', norma: 'ACI 211.1 / ASTM C94' },
  compresion: { nombre: 'Moldeo de Probetas', norma: 'ASTM C31' },
  abrams: { nombre: 'Cono de Abrams (Slump)', norma: 'ASTM C143' },
  roturas: { nombre: 'Rotura de Probetas', norma: 'ASTM C39' },
  absorcion: { nombre: 'Absorción de Agregados', norma: 'ASTM C127 / C128' },
};

const ORDEN_ETAPA_CLIENTE: Record<ModuloEnsayo, number> = {
  humedad: 1,
  dosificacion: 2,
  abrams: 3,
  compresion: 4,
  roturas: 5,
  granulometria: 6,
  absorcion: 7,
};

function claveFechaLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizarCliente(cli?: string): string {
  return normalizarClienteClave(cli);
}

function normalizarTextoLibre(texto?: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:]+/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function coincideTexto(texto: string | undefined, query: string): boolean {
  const q = normalizarTextoLibre(query);
  if (!q) return true;
  const t = normalizarTextoLibre(texto);
  if (!t) return false;
  if (t.includes(q)) return true;
  const tokens = q.split(' ').filter(Boolean);
  return tokens.length > 1 && tokens.every((tk) => t.includes(tk));
}

function sanitizarTextoFormula(texto: string): string[] {
  if (!texto) return [];
  const normalizado = texto
    .replace(/\[\(\s*Ph\s*-\s*ps\s*\)\s*\/\s*ps\s*\]/gi, '[(Ph - Ps) / Ps]')
    .replace(/\(\s*Ph\s*-\s*ps\s*\)/gi, '(Ph - Ps)')
    .replace(/\s*->\s*(CUMPLE LÍMITE a\/c|ADVERTENCIA:\s*EXCEDE LÍMITE a\/c)/gi, '\n   Estado límite a/c: $1');
  return normalizado.split('\n');
}

function extraerClienteItem(mod: ModuloEnsayo, item: HistoryItem): string {
  const entObj = (item.datosEntrada || {}) as Record<string, any>;
  const resObj = (item.resultado || {}) as Record<string, any>;
  const raw =
    entObj.cliente ||
    resObj.cliente ||
    entObj.trazabilidadDosificacion?.cliente ||
    resObj.trazabilidadDosificacion?.cliente ||
    '';
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  if (mod === 'granulometria' || mod === 'absorcion') {
    return '';
  }
  return '';
}

function extraerObraItem(mod: ModuloEnsayo, item: HistoryItem): string {
  const resObj = (item.resultado || {}) as Record<string, any>;
  const entObj = (item.datosEntrada || {}) as Record<string, any>;

  if (mod === 'granulometria') {
    return resObj.tipoArido || entObj.tipoArido || 'Laboratorio de Áridos';
  }
  if (mod === 'absorcion') {
    return resObj.tipoAgregadoLabel || entObj.tipoAgregado || 'Laboratorio de Áridos';
  }
  if (mod === 'humedad') {
    return (
      entObj.acopioProcedencia ||
      resObj.acopioProcedencia ||
      entObj.elementosAFundir ||
      entObj.obra ||
      'Planta Hormiloja'
    );
  }
  if (entObj.elementosAFundir) return entObj.elementosAFundir;
  if (entObj.obra) return entObj.obra;
  if (resObj.elementosAFundir) return resObj.elementosAFundir;
  if (resObj.obra) return resObj.obra;
  if (item.identificador && item.identificador.includes('•')) {
    const partes = item.identificador.split('•');
    return (partes[partes.length - 1] || '').trim() || 'Elementos no especificados';
  }
  return 'Elementos no especificados';
}

function extraerCodigoItem(mod: ModuloEnsayo, item: HistoryItem): string {
  const entObj = (item.datosEntrada || {}) as Record<string, any>;
  const resObj = (item.resultado || {}) as Record<string, any>;
  if (mod === 'roturas' && entObj.codigoEnsayo) return entObj.codigoEnsayo;
  if (entObj.codigoMuestra) return entObj.codigoMuestra;
  if (resObj.codigoMuestra) return resObj.codigoMuestra;
  if (entObj.codigoEnsayo) return entObj.codigoEnsayo;
  return item.identificador.split('•')[0].trim();
}

export class ConsolidadorPdfEngine {
  /**
   * Parsea con robustez la fecha original de creación (createdAt primero, luego fallback)
   */
  static parsearFecha(item: HistoryItem): Date {
    const ts = obtenerTimestampCreacion(item);
    if (ts > 0) {
      return new Date(ts);
    }
    const fechaHora = item.datosEntrada?.fechaHora || item.resultado?.fechaHora || item.fecha;
    const flex = parsearFechaFlexible(fechaHora);
    if (flex) return flex;
    return new Date();
  }

  /**
   * Convierte un HistoryItem a EnsayoFiltrado con trazabilidad de fecha original y modificaciones
   */
  static convertirAEnsayoFiltrado(
    mod: ModuloEnsayo,
    item: HistoryItem,
    clienteOverride?: string,
    esHumedadVinculada = false
  ): EnsayoFiltrado {
    const fechaDate = this.parsearFecha(item);
    const createdAtIso = obtenerCreatedAtIso(item);
    const fechaTexto = formatearFechaHoraGuionDMY(createdAtIso);
    const cliente = clienteOverride !== undefined ? clienteOverride : extraerClienteItem(mod, item);

    return {
      id: item.id,
      modulo: mod,
      nombreModulo: NOMBRES_MODULO[mod].nombre,
      norma: NOMBRES_MODULO[mod].norma,
      codigoMuestra: extraerCodigoItem(mod, item),
      cliente,
      obra: extraerObraItem(mod, item),
      fechaTexto,
      fechaDate,
      createdAtIso,
      modificaciones: item.modificaciones,
      resultadoPrincipal: item.resumenPrincipal,
      resultadoSecundario: item.resumenSecundario,
      itemOriginal: item,
      incluirEnConsolidado: true,
      esHumedadVinculada,
    };
  }

  /**
   * Obtiene TODOS los clientes únicos presentes en el historial completo (sin límite)
   */
  static obtenerClientesDisponibles(): string[] {
    const modulos: ModuloEnsayo[] = ['dosificacion', 'abrams', 'compresion', 'roturas', 'humedad'];
    const mapa = new Map<string, string>();

    for (const mod of modulos) {
      const items = HistoryStorage.obtenerHistorial(mod);
      for (const item of items) {
        const cli = extraerClienteItem(mod, item);
        if (!cli) continue;
        const norm = normalizarCliente(cli);
        if (!norm) continue;
        const existente = mapa.get(norm);
        if (!existente || (cli.includes('.') && !existente.includes('.'))) {
          mapa.set(norm, cli);
        }
      }
    }

    return Array.from(mapa.values()).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' })
    );
  }

  /**
   * Extrae sugerencias únicas (Clientes, Obras y Códigos) con conteo de registros para el buscador Google
   */
  static obtenerSugerenciasAutocomplete(
    tipo: TipoEnsayoInforme = 'todos',
    fechaInicioStr?: string,
    fechaFinStr?: string
  ): Array<{
    id: string;
    value: string;
    label: string;
    tipo: 'Cliente' | 'Obra' | 'Código';
    count?: number;
    secondaryText?: string;
  }> {
    const modulos: ModuloEnsayo[] =
      tipo === 'todos'
        ? ['humedad', 'dosificacion', 'abrams', 'compresion', 'roturas', 'granulometria', 'absorcion']
        : tipo === 'probetas_cilindros'
          ? ['compresion', 'roturas']
          : [tipo as ModuloEnsayo];

    let fechaIni: Date | null = null;
    let fechaFin: Date | null = null;
    if (fechaInicioStr && fechaFinStr) {
      const [yIni, mIni, dIni] = fechaInicioStr.split('-').map(Number);
      const [yFin, mFin, dFin] = fechaFinStr.split('-').map(Number);
      if (yIni && mIni && dIni && yFin && mFin && dFin) {
        fechaIni = new Date(yIni, mIni - 1, dIni, 0, 0, 0, 0);
        fechaFin = new Date(yFin, mFin - 1, dFin, 23, 59, 59, 999);
      }
    }

    const clientesMap = new Map<string, { label: string; count: number }>();
    const obrasMap = new Map<string, { label: string; count: number }>();
    const codigosList: Array<{
      id: string;
      value: string;
      label: string;
      tipo: 'Código';
      secondaryText?: string;
    }> = [];
    const codigosVistos = new Set<string>();

    for (const mod of modulos) {
      const items = HistoryStorage.obtenerHistorial(mod);
      for (const item of items) {
        const f = this.parsearFecha(item);
        if (fechaIni && fechaFin && (f < fechaIni || f > fechaFin)) continue;

        const cli = extraerClienteItem(mod, item);
        if (cli) {
          const normCli = normalizarCliente(cli);
          if (normCli) {
            const prev = clientesMap.get(normCli);
            if (!prev) {
              clientesMap.set(normCli, { label: cli, count: 1 });
            } else {
              prev.count += 1;
              if (cli.includes('.') && !prev.label.includes('.')) {
                prev.label = cli;
              }
            }
          }
        }

        const obra = extraerObraItem(mod, item);
        if (
          obra &&
          obra !== 'Elementos no especificados' &&
          obra !== 'Laboratorio de Áridos' &&
          obra !== 'Planta Hormiloja'
        ) {
          const normObra = normalizarTextoLibre(obra);
          if (normObra) {
            const prevO = obrasMap.get(normObra);
            if (!prevO) {
              obrasMap.set(normObra, { label: obra, count: 1 });
            } else {
              prevO.count += 1;
            }
          }
        }

        const cod = extraerCodigoItem(mod, item);
        const normCod = normalizarTextoLibre(cod);
        if (cod && normCod && !codigosVistos.has(normCod)) {
          codigosVistos.add(normCod);
          codigosList.push({
            id: `cod_${mod}_${item.id}`,
            value: cod,
            label: cod,
            tipo: 'Código',
            secondaryText: `${NOMBRES_MODULO[mod].nombre}${cli ? ` • ${cli}` : ''}`,
          });
        }
      }
    }

    const clientesSug = Array.from(clientesMap.entries())
      .map(([normKey, data]) => ({
        id: `cli_${normKey}`,
        value: data.label,
        label: data.label,
        tipo: 'Cliente' as const,
        count: data.count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    const obrasSug = Array.from(obrasMap.entries())
      .map(([normKey, data]) => ({
        id: `obra_${normKey}`,
        value: data.label,
        label: data.label,
        tipo: 'Obra' as const,
        count: data.count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    return [...clientesSug, ...obrasSug, ...codigosList];
  }

  /**
   * Busca un ensayo de Humedad en el historial a partir de la referencia vinculada en Dosificación
   * (por id, codigoMuestra o fechaHora), o reconstruye un registro sintético si fue borrado.
   */
  private static resolverHumedadDesdeRef(
    ref: TrazabilidadHumedadAridoRef | undefined,
    historialHumedad: HistoryItem[],
    cliente: string
  ): EnsayoFiltrado | null {
    if (!ref) return null;

    const codNorm = (ref.codigoMuestra || '').trim().toLowerCase();
    const tipoNorm = (ref.tipoArido || '').trim().toLowerCase();
    const fechaNorm = formatearFechaHoraGuionDMY(ref.fechaHora);

    let match: HistoryItem | undefined;
    if (ref.id) {
      match = historialHumedad.find((h) => h.id === ref.id);
    }
    if (!match && codNorm) {
      match = historialHumedad.find((h) => {
        const hCod = (h.datosEntrada?.codigoMuestra || h.identificador.split('•')[0] || '')
          .trim()
          .toLowerCase();
        return hCod === codNorm;
      });
    }
    if (!match && ref.fechaHora) {
      match = historialHumedad.find((h) => {
        const hFecha = formatearFechaHoraGuionDMY(h.createdAt || h.fecha);
        const hTipo = ((h.datosEntrada?.tipoArido as string) || '').trim().toLowerCase();
        return hFecha === fechaNorm && (!tipoNorm || hTipo === tipoNorm);
      });
    }

    if (match) {
      return this.convertirAEnsayoFiltrado('humedad', match, cliente, true);
    }

    // Fallback fiel al snapshot guardado en la dosificación (si el usuario borró el historial de humedad)
    const parsedFecha = parsearFechaFlexible(ref.fechaHora) || new Date();
    const iso = parsedFecha.toISOString();
    const masaAgua =
      ref.masaAguaG ??
      (ref.pesoHumedoG !== undefined && ref.pesoSecoG !== undefined
        ? Math.max(0, ref.pesoHumedoG - ref.pesoSecoG)
        : 0);

    const syntheticItem: HistoryItem<HumedadResult> = {
      id: ref.id || `hum_ref_${ref.codigoMuestra}_${ref.tipoArido}`,
      modulo: 'humedad',
      identificador: `${ref.codigoMuestra} • ${ref.acopioProcedencia || 'Planta Hormiloja'} (${ref.tipoArido})`,
      fecha: formatearFechaHoraGuionDMY(iso),
      createdAt: iso,
      resumenPrincipal: `Humedad w = ${ref.humedadPct.toFixed(2)} % (${ref.tipoArido})`,
      resumenSecundario: `${ref.acopioProcedencia || 'Planta Hormiloja'} | Vinculado a Dosificación`,
      datosEntrada: {
        codigoMuestra: ref.codigoMuestra,
        tipoArido: ref.tipoArido,
        acopioProcedencia: ref.acopioProcedencia || 'Acopio Principal de Planta',
        condicionClimatica: ref.condicionClimatica || 'Registrada en dosificación',
        pesoHumedoG: ref.pesoHumedoG,
        pesoSecoG: ref.pesoSecoG,
        absorcionReferenciaPct: ref.absorcionRefPct,
        elaboradoPor: ref.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
      },
      resultado: {
        contenidoHumedad: ref.humedadPct,
        contenidoHumedadFormatted: `${ref.humedadPct.toFixed(2)} %`,
        masaAgua,
        pesoHumedoNetoG: ref.pesoHumedoG,
        pesoSecoNetoG: ref.pesoSecoG,
        absorcionReferenciaPct: ref.absorcionRefPct,
        humedadSuperficialLibrePct: ref.humedadLibrePct,
        detalleCalculo: `• Humedad de Planta vinculada en Dosificación (${ref.tipoArido}): ${ref.humedadPct.toFixed(2)} %`,
      },
    };

    return this.convertirAEnsayoFiltrado('humedad', syntheticItem, cliente, true);
  }

  /**
   * Obtiene todos los ensayos filtrados por tipo, rango de fechas, cliente exacto y búsqueda de texto
   */
  static obtenerEnsayosEnRango(
    tipo: TipoEnsayoInforme,
    fechaInicioStr: string,
    fechaFinStr: string,
    clienteFiltro = '',
    busquedaCliente = ''
  ): EnsayoFiltrado[] {
    let modulos: ModuloEnsayo[];
    if (tipo === 'todos') {
      modulos = [
        'humedad',
        'dosificacion',
        'abrams',
        'compresion',
        'roturas',
        'granulometria',
        'absorcion',
      ];
    } else if (tipo === 'probetas_cilindros') {
      modulos = ['compresion', 'roturas'];
    } else {
      modulos = [tipo as ModuloEnsayo];
    }

    const [yIni, mIni, dIni] = fechaInicioStr.split('-').map(Number);
    const fechaIni = new Date(yIni, mIni - 1, dIni, 0, 0, 0, 0);

    const [yFin, mFin, dFin] = fechaFinStr.split('-').map(Number);
    const fechaFin = new Date(yFin, mFin - 1, dFin, 23, 59, 59, 999);

    const clienteNormFiltro = normalizarCliente(clienteFiltro);
    const queryTexto = busquedaCliente.trim().toLowerCase();

    const todosLosEnsayos: EnsayoFiltrado[] = [];

    for (const mod of modulos) {
      const historial = HistoryStorage.obtenerHistorial(mod);
      for (const item of historial) {
        const fechaDate = this.parsearFecha(item);
        if (fechaDate < fechaIni || fechaDate > fechaFin) continue;

        const ensayo = this.convertirAEnsayoFiltrado(mod, item);

        if (clienteNormFiltro) {
          if (normalizarCliente(ensayo.cliente) !== clienteNormFiltro) {
            continue;
          }
        }

        if (queryTexto) {
          const coincide =
            coincideTexto(ensayo.cliente, queryTexto) ||
            coincideTexto(ensayo.obra, queryTexto) ||
            coincideTexto(ensayo.codigoMuestra, queryTexto) ||
            coincideTexto(ensayo.resultadoPrincipal, queryTexto) ||
            coincideTexto(ensayo.resultadoSecundario, queryTexto);
          if (!coincide) continue;
        }

        todosLosEnsayos.push(ensayo);
      }
    }

    // Caso especial: si se filtró un cliente específico y tipo === 'humedad', buscar sus humedades vinculadas en dosificaciones del período
    if (clienteNormFiltro && tipo === 'humedad') {
      const dosifsCliente = HistoryStorage.obtenerHistorial<DosificacionResult>('dosificacion').filter((d) => {
        const f = this.parsearFecha(d);
        const cli = normalizarCliente(extraerClienteItem('dosificacion', d));
        return f >= fechaIni && f <= fechaFin && cli === clienteNormFiltro;
      });
      const humHistorial = HistoryStorage.obtenerHistorial('humedad');
      const vistos = new Set<string>();
      for (const dosif of dosifsCliente) {
        const resDosif = dosif.resultado as { trazabilidadHumedad?: { arena?: TrazabilidadHumedadAridoRef; grava?: TrazabilidadHumedadAridoRef } } | undefined;
        const traz =
          dosif.datosEntrada?.trazabilidadHumedad ||
          resDosif?.trazabilidadHumedad ||
          dosif.datosEntrada?.trazabilidadDosificacion?.trazabilidadHumedad;
        const refs: Array<TrazabilidadHumedadAridoRef | undefined> = [traz?.arena, traz?.grava];
        for (const ref of refs) {
          const humEnsayo = this.resolverHumedadDesdeRef(
            ref,
            humHistorial,
            extraerClienteItem('dosificacion', dosif)
          );
          if (humEnsayo && !vistos.has(humEnsayo.id)) {
            vistos.add(humEnsayo.id);
            todosLosEnsayos.push(humEnsayo);
          }
        }
      }
    }

    // Lista UI ordenada de más reciente a más antiguo por createdAt
    todosLosEnsayos.sort((a, b) => b.fechaDate.getTime() - a.fechaDate.getTime());
    return todosLosEnsayos;
  }

  /**
   * Ordena y agrupa ensayos para el Consolidado (PDF / Excel) por:
   * Fecha (orden cronológico ascendente) -> Cliente/Despacho
   * Secuencia obligatoria dentro de cada bloque (Fecha + Cliente):
   *   1° Humedad (Arena y Grava vinculadas a su Dosificación, sin duplicados)
   *   2° Dosificación / Diseño de Mezcla
   *   3° Cono de Abrams
   *   4° Probetas / Roturas de Cilindros
   */
  static reordenarYAgruparParaConsolidado(
    ensayosSeleccionados: EnsayoFiltrado[],
    tipo: TipoEnsayoInforme,
    clienteFiltro = ''
  ): EnsayoFiltrado[] {
    const clienteNormFiltro = normalizarCliente(clienteFiltro);

    // Excepción solicitada: "Todos los clientes" + Tipo "Humedad" => todas las humedades cronológicas
    if (tipo === 'humedad' && !clienteNormFiltro) {
      return [...ensayosSeleccionados].sort(
        (a, b) => a.fechaDate.getTime() - b.fechaDate.getTime()
      );
    }

    const historialHumedad = HistoryStorage.obtenerHistorial('humedad');

    // En modo 'todos', las humedades se resuelven EXCLUSIVAMENTE desde la vinculación exacta en cada Dosificación
    const baseSinHumedadSuelta =
      tipo === 'todos'
        ? ensayosSeleccionados.filter((e) => e.modulo !== 'humedad')
        : [...ensayosSeleccionados];

    // Indexar dosificaciones presentes por código y por Fecha + Cliente
    const dosifsPorFechaCliente = new Map<string, string[]>();
    const dosifInfoPorCodigo = new Map<string, { cliente: string; obra: string }>();

    for (const e of baseSinHumedadSuelta) {
      if (e.modulo !== 'dosificacion') continue;
      const fechaKey = claveFechaLocal(e.fechaDate);
      const cliNorm = normalizarCliente(e.cliente);
      const codLow = e.codigoMuestra.trim().toLowerCase();
      if (codLow) {
        dosifInfoPorCodigo.set(codLow, {
          cliente: e.cliente.trim(),
          obra: e.obra.trim(),
        });
      }
      if (cliNorm && codLow) {
        const fcKey = `${fechaKey}::${cliNorm}`;
        const arr = dosifsPorFechaCliente.get(fcKey) || [];
        if (!arr.includes(codLow)) arr.push(codLow);
        dosifsPorFechaCliente.set(fcKey, arr);
      }
    }

    interface GrupoDespacho {
      fechaKey: string;
      clienteKey: string;
      despachoKey: string;
      clienteDisplay: string;
      despachoLabel: string;
      minTimestamp: number;
      items: EnsayoFiltrado[];
    }

    const grupos = new Map<string, GrupoDespacho>();

    for (const ensayo of baseSinHumedadSuelta) {
      const fechaKey = claveFechaLocal(ensayo.fechaDate);
      const cliNorm = normalizarCliente(ensayo.cliente);
      const clienteKey =
        cliNorm ||
        (ensayo.modulo === 'granulometria' || ensayo.modulo === 'absorcion'
          ? '__lab_agregados__'
          : '__sin_cliente__');

      const entObj = (ensayo.itemOriginal.datosEntrada || {}) as Record<string, any>;
      const resObj = (ensayo.itemOriginal.resultado || {}) as Record<string, any>;

      let codDosif =
        ensayo.modulo === 'dosificacion'
          ? ensayo.codigoMuestra
          : String(
              entObj.codigoDosificacion ||
                resObj.codigoDosificacion ||
                entObj.trazabilidadDosificacion?.codigoDosificacion ||
                resObj.trazabilidadDosificacion?.codigoDosificacion ||
                ''
            ).trim();

      // Si no tiene codigoDosificacion pero el mismo cliente tiene exactamente 1 dosificación ese día, asociarlo a ella
      if (!codDosif && cliNorm && ensayo.modulo !== 'granulometria' && ensayo.modulo !== 'absorcion') {
        const unicas = dosifsPorFechaCliente.get(`${fechaKey}::${cliNorm}`) || [];
        if (unicas.length === 1) {
          codDosif = unicas[0];
        }
      }

      const codDosifLow = codDosif.toLowerCase();
      let despachoKey = '';
      let despachoLabel = '';

      if (ensayo.modulo === 'granulometria' || ensayo.modulo === 'absorcion') {
        despachoKey = 'lab_agregados';
        despachoLabel = 'Laboratorio de Agregados';
      } else if (codDosifLow) {
        despachoKey = `dosif::${codDosifLow}`;
        const infoD = dosifInfoPorCodigo.get(codDosifLow);
        const obraTxt = infoD?.obra || ensayo.obra;
        despachoLabel = `${codDosif.toUpperCase()}${obraTxt ? ` (${obraTxt})` : ''}`;
      } else {
        const obraNorm = normalizarCliente(ensayo.obra);
        despachoKey = obraNorm ? `obra::${obraNorm}` : `item::${ensayo.id}`;
        despachoLabel = ensayo.obra || ensayo.codigoMuestra;
      }

      const clienteDisplay =
        ensayo.cliente.trim() ||
        (ensayo.modulo === 'granulometria' || ensayo.modulo === 'absorcion'
          ? 'Laboratorio de Agregados'
          : 'Despacho General');

      const mapKey = `${fechaKey}::${clienteKey}::${despachoKey}`;
      let grupo = grupos.get(mapKey);
      if (!grupo) {
        grupo = {
          fechaKey,
          clienteKey,
          despachoKey,
          clienteDisplay,
          despachoLabel,
          minTimestamp: ensayo.fechaDate.getTime(),
          items: [],
        };
        grupos.set(mapKey, grupo);
      }
      if (ensayo.fechaDate.getTime() < grupo.minTimestamp) {
        grupo.minTimestamp = ensayo.fechaDate.getTime();
      }
      grupo.items.push({
        ...ensayo,
        bloqueKey: mapKey,
        bloqueLabel: `${formatearFechaDMY(ensayo.fechaDate)} • CLIENTE / FRENTE: ${clienteDisplay.toUpperCase()}${despachoLabel && despachoKey !== 'lab_agregados' ? ` • DESPACHO: ${despachoLabel}` : ''}`,
      });
    }

    // Por cada despacho, anexar encabezando las Humedades vinculadas en su Dosificación
    for (const [mapKey, grupo] of grupos.entries()) {
      const dosificacionesGrupo = grupo.items.filter((i) => i.modulo === 'dosificacion');
      if (dosificacionesGrupo.length === 0) continue;

      const humedadesAnexas: EnsayoFiltrado[] = [];
      const clavesVistas = new Set<string>();

      for (const dosif of dosificacionesGrupo) {
        const ent = (dosif.itemOriginal.datosEntrada || {}) as Record<string, any>;
        const res = (dosif.itemOriginal.resultado || {}) as Record<string, any>;
        const traz =
          ent.trazabilidadHumedad ||
          res.trazabilidadHumedad ||
          ent.trazabilidadDosificacion?.trazabilidadHumedad;

        const refs: Array<TrazabilidadHumedadAridoRef | undefined> = [
          traz?.arena,
          traz?.grava,
        ];

        for (const ref of refs) {
          if (!ref) continue;
          const resuelto = this.resolverHumedadDesdeRef(
            ref,
            historialHumedad,
            grupo.clienteDisplay
          );
          if (!resuelto) continue;

          const dedupKey = `${resuelto.id}::${ref.codigoMuestra}::${ref.tipoArido}`;
          if (!clavesVistas.has(dedupKey)) {
            clavesVistas.add(dedupKey);
            humedadesAnexas.push({
              ...resuelto,
              bloqueKey: mapKey,
              bloqueLabel: grupo.items[0]?.bloqueLabel,
            });
          }
        }
      }

      if (humedadesAnexas.length > 0) {
        const existingIds = new Set(grupo.items.map((x) => x.id));
        const nuevas = humedadesAnexas.filter((h) => !existingIds.has(h.id));
        grupo.items = [...nuevas, ...grupo.items];
      }
    }

    // Ordenar bloques por Fecha ascendente y luego por hora real de despacho dentro del día
    const gruposOrdenados = Array.from(grupos.values()).sort((a, b) => {
      if (a.fechaKey !== b.fechaKey) {
        return a.fechaKey.localeCompare(b.fechaKey);
      }
      if (a.minTimestamp !== b.minTimestamp) {
        return a.minTimestamp - b.minTimestamp;
      }
      const cmpCli = a.clienteDisplay.localeCompare(b.clienteDisplay, 'es', { sensitivity: 'base' });
      if (cmpCli !== 0) return cmpCli;
      return a.despachoLabel.localeCompare(b.despachoLabel, 'es', { sensitivity: 'base' });
    });

    const resultadoFinal: EnsayoFiltrado[] = [];
    for (const grupo of gruposOrdenados) {
      grupo.items.sort((a, b) => {
        const pa = ORDEN_ETAPA_CLIENTE[a.modulo] ?? 99;
        const pb = ORDEN_ETAPA_CLIENTE[b.modulo] ?? 99;
        if (pa !== pb) return pa - pb;
        // Dentro de humedad: Arena antes que Grava
        if (a.modulo === 'humedad' && b.modulo === 'humedad') {
          const ta = String(a.itemOriginal.datosEntrada?.tipoArido || '').toLowerCase();
          const tb = String(b.itemOriginal.datosEntrada?.tipoArido || '').toLowerCase();
          if (ta !== tb) {
            if (ta.includes('arena')) return -1;
            if (tb.includes('arena')) return 1;
          }
        }
        return a.fechaDate.getTime() - b.fechaDate.getTime();
      });
      resultadoFinal.push(...grupo.items);
    }

    return resultadoFinal;
  }

  private static checkPageSpace(doc: jsPDF, currentY: number, neededH: number): number {
    if (currentY + neededH <= 755) return currentY;
    doc.addPage();
    return 50;
  }

  /**
   * Helper para fotos en páginas individuales del PDF consolidado (sin dividir entre páginas ni duplicar leyenda)
   */
  private static renderizarFotosEnDoc(
    doc: jsPDF,
    fotos: FotoRegistro[] | undefined,
    startY: number,
    tituloSeccion = 'REGISTRO FOTOGRÁFICO DE EVIDENCIA TÉCNICA:'
  ): number {
    const fotosValidas = (fotos || []).filter((f) => f && f.dataUrl && f.dataUrl.startsWith('data:image/'));
    if (fotosValidas.length === 0) return startY;

    const colWidth = 240;
    const photoHeight = 135;

    type PreparedPhotoCard = {
      f: FotoRegistro;
      captionLines: string[];
      cardH: number;
    };

    const prepareRow = (rowStart: number): { cards: PreparedPhotoCard[]; maxRowCardH: number } => {
      const rowFotos = fotosValidas.slice(rowStart, rowStart + 2);
      const cards: PreparedPhotoCard[] = rowFotos.map((f, col) => {
        const cat = (f.categoria || `Foto ${rowStart + col + 1}`).trim();
        const desc = (f.descripcion || '').trim();
        const captionBase =
          desc && normalizarCliente(desc) !== normalizarCliente(cat)
            ? `${cat} — ${desc}`
            : cat;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        const captionLines = doc.splitTextToSize(captionBase, colWidth - 8) as string[];
        const cardH = photoHeight + 16 + captionLines.length * 10;
        return { f, captionLines, cardH };
      });
      const maxRowCardH = Math.max(...cards.map((c) => c.cardH));
      return { cards, maxRowCardH };
    };

    let y = startY;
    const firstRow = prepareRow(0);
    // Asegurar que el título y la primera fila completa quepan en la página actual
    if (y + 20 + firstRow.maxRowCardH > 755) {
      doc.addPage();
      y = 50;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(tituloSeccion, 40, y);
    y += 14;

    for (let rowStart = 0; rowStart < fotosValidas.length; rowStart += 2) {
      const { cards, maxRowCardH } = rowStart === 0 ? firstRow : prepareRow(rowStart);
      if (rowStart > 0 && y + maxRowCardH > 755) {
        doc.addPage();
        y = 50;
      }

      cards.forEach(({ f, captionLines }, col) => {
        const x = col === 0 ? 40 : 315;

        try {
          doc.setFillColor(248, 250, 252);
          doc.roundedRect(x - 2, y - 2, colWidth + 4, maxRowCardH, 3, 3, 'F');
          doc.setDrawColor(203, 213, 225);
          doc.roundedRect(x - 2, y - 2, colWidth + 4, maxRowCardH, 3, 3, 'D');

          let ratio = 1.333;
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
          let drawW = colWidth;
          let drawH = drawW / ratio;
          if (drawH > photoHeight) {
            drawH = photoHeight;
            drawW = drawH * ratio;
          }
          const drawX = x + (colWidth - drawW) / 2;
          const drawY = y + (photoHeight - drawH) / 2;

          doc.addImage(
            f.dataUrl,
            CivilLabExporter.detectImageFormat(f.dataUrl),
            drawX,
            drawY,
            drawW,
            drawH
          );

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(51, 65, 85);
          doc.text(captionLines, x + 3, y + photoHeight + 12);
        } catch (e) {
          console.warn('Error incrustando foto en consolidado:', e);
        }
      });

      y += maxRowCardH + 8;
    }

    return y;
  }

  /**
   * Genera y descarga/comparte el archivo PDF consolidado continuo con hidratación total de fotos
   */
  static async generarPdfConsolidado(
    ensayosSeleccionados: EnsayoFiltrado[],
    tipo: TipoEnsayoInforme,
    fechaInicioStr: string,
    fechaFinStr: string,
    clienteFiltro = ''
  ): Promise<void> {
    const ensayosOrdenados = this.reordenarYAgruparParaConsolidado(
      ensayosSeleccionados,
      tipo,
      clienteFiltro
    );

    // Hidratar 100% de las fotos antes de construir el PDF
    const itemsHidratados = await Promise.all(
      ensayosOrdenados.map(async (e) => ({
        ...e,
        itemOriginal: await HistoryStorage.hidratarItem(e.itemOriginal),
      }))
    );

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: 'a4',
    });

    const tituloTipo: Record<string, string> = {
      todos: 'TODOS LOS ENSAYOS (TRAZABILIDAD POR CLIENTE)',
      humedad: 'CONTENIDO DE HUMEDAD (ASTM D2216)',
      granulometria: 'GRANULOMETRÍA DE ÁRIDOS (ASTM C136)',
      dosificacion: 'DOSIFICACIÓN DE MEZCLA (ACI 211.1 / ASTM C94)',
      probetas_cilindros: 'PROBETAS Y ROTURAS DE CILINDROS (ASTM C31 / C39)',
      compresion: 'MOLDEO DE PROBETAS DE HORMIGÓN (ASTM C31)',
      abrams: 'CONO DE ABRAMS / SLUMP (ASTM C143)',
      roturas: 'ROTURA Y RESISTENCIA DE PROBETAS (ASTM C39)',
      absorcion: 'ABSORCIÓN DE AGREGADOS (ASTM C127 / C128)',
    };
    const tituloTexto = tituloTipo[tipo] || 'ENSAYOS CIVILLAB';

    // ========================================================
    // PÁGINA 1: PORTADA Y RESUMEN EJECUTIVO CONSOLIDADO
    // ========================================================
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 595, 75, 'F');
    doc.setFillColor(234, 88, 12);
    doc.rect(0, 72, 595, 3, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('CIVILLAB JF • DOSSIER TÉCNICO CONSOLIDADO', 40, 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225);
    doc.text('EMPRESA PRODUCTORA DE HORMIGÓN: HORMILOJA • RESPONSABLE: ING. JUAN F. CARRERA', 40, 52);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(40, 95, 515, 86, 6, 6, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(40, 95, 515, 86, 6, 6, 'D');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 41, 59);
    doc.text(`TIPO DE INFORME: ${tituloTexto}`, 55, 115);

    const fIniDMY = formatearFechaDMY(fechaInicioStr);
    const fFinDMY = formatearFechaDMY(fechaFinStr);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`• Rango de Fechas (Día/Mes/Año): ${fIniDMY} al ${fFinDMY}`, 55, 133);
    doc.text(`• Total de Actas Consolidadas: ${itemsHidratados.length} registros`, 55, 148);
    doc.text(`• Cliente Filtrado: ${clienteFiltro ? clienteFiltro : 'Todos los clientes'}`, 55, 163);
    doc.text(`• Elaborado por: Ing. Juan F. Carrera`, 325, 133);
    doc.text(`• Emisión: ${formatearFechaHoraGuionDMY(new Date())}`, 325, 148);
    doc.text(`• Empresa Productora: Hormiloja`, 325, 163);

    const clientesUnicos = new Set(
      itemsHidratados.map((e) => normalizarCliente(e.cliente || e.obra)).filter(Boolean)
    ).size;
    const conFotosCount = itemsHidratados.filter(
      (e) => e.itemOriginal.fotos && e.itemOriginal.fotos.length > 0
    ).length;

    doc.setFillColor(226, 241, 231);
    doc.roundedRect(40, 190, 165, 52, 5, 5, 'F');
    doc.setDrawColor(27, 77, 62);
    doc.roundedRect(40, 190, 165, 52, 5, 5, 'D');
    doc.setTextColor(27, 77, 62);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`${itemsHidratados.length}`, 55, 214);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('Actas / Registros Validados', 55, 230);

    doc.setFillColor(254, 243, 199);
    doc.roundedRect(215, 190, 165, 52, 5, 5, 'F');
    doc.setDrawColor(217, 119, 6);
    doc.roundedRect(215, 190, 165, 52, 5, 5, 'D');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`${clientesUnicos}`, 230, 214);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('Clientes / Frentes Controlados', 230, 230);

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(390, 190, 165, 52, 5, 5, 'F');
    doc.setDrawColor(148, 163, 184);
    doc.roundedRect(390, 190, 165, 52, 5, 5, 'D');
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`${conFotosCount}`, 405, 214);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('Con Respaldo Fotográfico', 405, 230);

    // Tabla de Índice Cronológico por Fecha, Cliente y Despacho
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(30, 41, 59);
    doc.text('ÍNDICE CRONOLÓGICO POR FECHA Y DESPACHO:', 40, 266);

    const drawIndexHeader = (headerY: number) => {
      doc.setFillColor(30, 41, 59);
      doc.rect(40, headerY, 515, 20, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text('#', 44, headerY + 13);
      doc.text('Fecha / Hora', 62, headerY + 13);
      doc.text('Código', 150, headerY + 13);
      doc.text('Ensayo / Norma', 238, headerY + 13);
      doc.text('Cliente / Destino', 328, headerY + 13);
      doc.text('Resultado Clave', 436, headerY + 13);
    };

    drawIndexHeader(276);
    let indexY = 307;

    itemsHidratados.forEach((ensayo, idx) => {
      const entObjIdx = (ensayo.itemOriginal.datosEntrada || {}) as Record<string, any>;
      let normaTexto = ensayo.norma;
      if (ensayo.modulo === 'humedad') {
        const tipoAr = (entObjIdx.tipoArido as string) || (ensayo.resultadoPrincipal.includes('Grava') ? 'Grava' : 'Arena');
        normaTexto = `Humedad (${tipoAr})`;
      } else if (ensayo.modulo === 'dosificacion') {
        normaTexto = 'Dosificación (ACI 211.1)';
      } else if (ensayo.modulo === 'abrams') {
        normaTexto = 'Cono Abrams (ASTM C143)';
      } else if (ensayo.modulo === 'compresion') {
        normaTexto = 'Probetas (ASTM C31)';
      } else if (ensayo.modulo === 'roturas') {
        normaTexto = 'Roturas (ASTM C39)';
      }

      doc.setFontSize(7.2);
      doc.setFont('helvetica', 'normal');
      const fechaLines = doc.splitTextToSize(ensayo.fechaTexto, 84) as string[];
      doc.setFont('helvetica', 'bold');
      const codLines = doc.splitTextToSize(ensayo.codigoMuestra, 84) as string[];
      doc.setFont('helvetica', 'normal');
      const normaLines = doc.splitTextToSize(normaTexto, 86) as string[];
      const cliText = ensayo.cliente
        ? `${ensayo.cliente}${ensayo.obra && ensayo.modulo !== 'humedad' ? ` • ${ensayo.obra}` : ''}`
        : ensayo.obra;
      const cliLines = doc.splitTextToSize(cliText || '-', 104) as string[];
      const resLines = doc.splitTextToSize(ensayo.resultadoPrincipal || '-', 114) as string[];

      const maxLines = Math.max(
        fechaLines.length,
        codLines.length,
        normaLines.length,
        cliLines.length,
        resLines.length
      );
      const rowH = Math.max(15, maxLines * 9.5 + 6);

      if (indexY + rowH > 760) {
        doc.addPage();
        drawIndexHeader(42);
        indexY = 73;
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(40, indexY - 9, 515, rowH, 'F');
      }

      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'normal');
      doc.text(`${idx + 1}`, 44, indexY);
      doc.text(fechaLines, 62, indexY);
      doc.setFont('helvetica', 'bold');
      doc.text(codLines, 150, indexY);
      doc.setFont('helvetica', 'normal');
      doc.text(normaLines, 238, indexY);
      doc.text(cliLines, 328, indexY);
      doc.text(resLines, 436, indexY);

      indexY += rowH;
    });

    // ========================================================
    // PÁGINAS SIGUIENTES: CADA ENSAYO EN SU SECUENCIA POR FECHA Y DESPACHO
    // ========================================================
    let ultimoBloqueKey = '';

    itemsHidratados.forEach((ensayo, nro) => {
      doc.addPage();

      const entObj = (ensayo.itemOriginal.datosEntrada || {}) as Record<string, any>;
      const resObj = (ensayo.itemOriginal.resultado || {}) as Record<string, any>;
      const ubicacion = entObj.ubicacionObra || resObj.ubicacionObra || entObj.ubicacion || 'No indicada';
      const cliente = ensayo.cliente || entObj.cliente || resObj.cliente || '';
      const modTexto = CivilLabExporter.formatUltimaModificacion(ensayo.modificaciones);

      const bloqueActual =
        ensayo.bloqueKey ||
        `${claveFechaLocal(ensayo.fechaDate)}::${normalizarCliente(cliente || ensayo.obra)}`;
      const esInicioBloque = bloqueActual !== ultimoBloqueKey;
      ultimoBloqueKey = bloqueActual;

      // Cabecera de Acta Técnica Individual dentro del Dossier (sin repetir Cliente aquí)
      doc.setFillColor(30, 41, 59);
      doc.rect(0, 0, 595, 55, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(`CIVILLAB JF • ACTA #${nro + 1} DE ${itemsHidratados.length} [${ensayo.norma}]`, 40, 30);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(203, 213, 225);
      doc.text(
        `${ensayo.nombreModulo.toUpperCase()} • CÓDIGO: ${ensayo.codigoMuestra}`,
        40,
        46
      );

      let metaTopY = 66;
      if (esInicioBloque && !(tipo === 'humedad' && !normalizarCliente(clienteFiltro))) {
        const bannerTxt = `BLOQUE DEL ${ensayo.bloqueLabel || `${formatearFechaDMY(ensayo.fechaDate)} • CLIENTE / FRENTE: ${(cliente || ensayo.obra || 'General').toUpperCase()}`}`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        const bannerLines = doc.splitTextToSize(bannerTxt, 498) as string[];
        const bannerH = Math.max(20, bannerLines.length * 11 + 8);
        doc.setFillColor(255, 247, 237);
        doc.roundedRect(40, metaTopY, 515, bannerH, 4, 4, 'F');
        doc.setDrawColor(251, 146, 60);
        doc.roundedRect(40, metaTopY, 515, bannerH, 4, 4, 'D');
        doc.setTextColor(154, 52, 18);
        doc.text(bannerLines, 48, metaTopY + 13);
        metaTopY += bannerH + 10;
      }

      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);

      const leftLinesArr: string[] = [];
      if (ensayo.modulo === 'granulometria' || ensayo.modulo === 'absorcion') {
        leftLinesArr.push(`• Material / Árido: ${ensayo.obra}`);
        leftLinesArr.push(`• Ensayo de Laboratorio (${ensayo.norma})`);
      } else if (ensayo.modulo === 'humedad') {
        const acopio = entObj.acopioProcedencia || ensayo.obra || 'Acopio Principal de Planta';
        const clima = entObj.condicionClimatica || 'Condición estándar registrada';
        leftLinesArr.push(`• Acopio / Procedencia: ${acopio}`);
        leftLinesArr.push(`• Condición Climática: ${clima}`);
      } else {
        leftLinesArr.push(`• Elementos a fundir: ${ensayo.obra}`);
        leftLinesArr.push(`• Ubicación de la Obra: ${ubicacion}`);
      }
      leftLinesArr.push(`• Fecha y hora del ensayo: ${ensayo.fechaTexto}`);

      let leftY = metaTopY + 8;
      leftLinesArr.forEach((rawLine) => {
        const wrapped = doc.splitTextToSize(rawLine, 268) as string[];
        doc.text(wrapped, 40, leftY);
        leftY += wrapped.length * 12 + 2;
      });

      let rightY = metaTopY + 8;
      if (cliente) {
        const cliLabel = ensayo.modulo === 'humedad' ? 'Vinculado a Cliente' : 'Cliente';
        const wrappedCli = doc.splitTextToSize(`• ${cliLabel}: ${cliente}`, 232) as string[];
        doc.text(wrappedCli, 320, rightY);
        rightY += wrappedCli.length * 12 + 2;
      }
      if (ensayo.modulo === 'humedad') {
        const tipoAridoHum = (entObj.tipoArido as string) || (ensayo.resultadoPrincipal.includes('Grava') ? 'Grava' : 'Arena');
        const esGravaHum = tipoAridoHum.toLowerCase().includes('grava');
        const etiquetaAridoHum = esGravaHum ? 'GRAVA (ÁRIDO GRUESO)' : 'ARENA (ÁRIDO FINO)';
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(esGravaHum ? 194 : 3, esGravaHum ? 65 : 105, esGravaHum ? 12 : 161);
        doc.text(`• Tipo de Árido: ${etiquetaAridoHum}`, 320, rightY);
        rightY += 14;
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
      }
      doc.text('• Control: Hormiloja en Sitio / Laboratorio', 320, rightY);
      rightY += 14;

      let currentY = Math.max(leftY, rightY) + 4;
      if (modTexto) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`Modificado el: ${modTexto}`, 40, currentY);
        doc.setFont('helvetica', 'normal');
        currentY += 13;
      }

      // Renderizar cuerpo según módulo
      if (ensayo.modulo === 'humedad') {
        const res = ensayo.itemOriginal.resultado as HumedadResult;
        const tipoArido = (entObj.tipoArido as string) || (ensayo.resultadoPrincipal.includes('Grava') ? 'Grava' : 'Arena');
        const esGrava = tipoArido.toLowerCase().includes('grava');
        const etiquetaArido = esGrava ? 'GRAVA (ÁRIDO GRUESO)' : 'ARENA (ÁRIDO FINO)';

        const aguaLibre = res?.humedadSuperficialLibrePct;
        const boxH = aguaLibre !== undefined ? 82 : 65;

        doc.setFillColor(226, 241, 231);
        doc.roundedRect(40, currentY, 515, boxH, 5, 5, 'F');
        doc.setDrawColor(27, 77, 62);
        doc.roundedRect(40, currentY, 515, boxH, 5, 5, 'D');

        doc.setTextColor(27, 77, 62);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(`RESULTADO DE CONTENIDO DE HUMEDAD DE PLANTA • ${etiquetaArido}:`, 55, currentY + 22);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10.5);
        doc.text(`• Masa de Agua (Pa): ${res?.masaAgua?.toFixed(2) ?? '-'} g`, 60, currentY + 44);
        doc.setFont('helvetica', 'bold');
        doc.text(`• Contenido de Humedad (w): ${res?.contenidoHumedadFormatted ?? '-'}`, 320, currentY + 44);

        if (aguaLibre !== undefined) {
          doc.setFontSize(9.5);
          doc.setTextColor(3, 105, 161);
          doc.text(
            `• Humedad Superficial / Agua Libre (w - Abs ${res.absorcionReferenciaPct?.toFixed(2) ?? '-'}%): ${aguaLibre >= 0 ? '+' : ''}${aguaLibre.toFixed(2)} %`,
            60,
            currentY + 66
          );
        }

        currentY += boxH + 18;

        if (res?.detalleCalculo) {
          doc.setTextColor(30, 41, 59);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10);
          doc.text('DESGLOSE MATEMÁTICO (ASTM D2216):', 40, currentY);
          currentY += 15;

          doc.setFont('courier', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(51, 65, 85);
          for (const rawLine of sanitizarTextoFormula(res.detalleCalculo)) {
            const wrapped = doc.splitTextToSize(rawLine, 505) as string[];
            for (const subLine of wrapped) {
              currentY = this.checkPageSpace(doc, currentY, 15);
              doc.text(subLine, 45, currentY);
              currentY += 14;
            }
          }
        }
      } else if (ensayo.modulo === 'granulometria') {
        const res = ensayo.itemOriginal.resultado as GranulometriaResult;

        doc.setFillColor(241, 245, 249);
        doc.rect(40, currentY, 515, 18, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text('Tamiz', 45, currentY + 12);
        doc.text('Abertura (mm)', 140, currentY + 12);
        doc.text('Peso Retenido (g)', 260, currentY + 12);
        doc.text('% Ret. Acum.', 380, currentY + 12);
        doc.text('% Que Pasa', 470, currentY + 12);

        currentY += 22;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);

        if (res?.tamicesProcesados) {
          res.tamicesProcesados.forEach((t, i) => {
            currentY = this.checkPageSpace(doc, currentY, 15);
            if (i % 2 === 1) {
              doc.setFillColor(248, 250, 252);
              doc.rect(40, currentY - 8, 515, 14, 'F');
            }
            doc.text(t.nombre, 45, currentY + 2);
            doc.text(t.aberturaMm.toFixed(3), 140, currentY + 2);
            doc.text(t.pesoRetenidoG.toFixed(2), 260, currentY + 2);
            doc.text(`${t.porcentajeRetenidoAcum.toFixed(1)} %`, 380, currentY + 2);
            doc.text(`${t.porcentajePasa.toFixed(1)} %`, 470, currentY + 2);
            currentY += 14;
          });
        }

        currentY += 8;
        if (res?.balance) {
          const tieneMf = res.moduloFinura !== undefined;
          const alertaPerdida = res.balance.porcentajePerdida > 0.3;
          const boxH = 45 + (tieneMf ? 14 : 0) + (alertaPerdida ? 14 : 0);
          currentY = this.checkPageSpace(doc, currentY, boxH + 10);
          doc.setFillColor(226, 241, 231);
          doc.roundedRect(40, currentY, 515, boxH, 4, 4, 'F');
          doc.setDrawColor(27, 77, 62);
          doc.roundedRect(40, currentY, 515, boxH, 4, 4, 'D');

          doc.setTextColor(27, 77, 62);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.text(
            `BALANCE: Pi = ${res.balance.pesoInicialSeco.toFixed(1)} g | Pr = ${res.balance.pesoTotalRecuperado.toFixed(1)} g`,
            50,
            currentY + 16
          );
          doc.setFont('helvetica', 'normal');
          doc.text(
            `• Pérdida: ${res.balance.porcentajePerdida.toFixed(2)} % | Recuperación: ${res.balance.porcentajeRecuperacion.toFixed(2)} %`,
            50,
            currentY + 32
          );
          let lineY = currentY + 46;
          if (tieneMf) {
            const evalMf = res.moduloFinuraEvaluacion ?? validarModuloFinuraAstmc33(res.moduloFinura!);
            doc.setFont('helvetica', 'bold');
            doc.text(`• Módulo de Finura (MF): ${res.moduloFinura!.toFixed(2)} — ${evalMf.mensajePdf}`, 50, lineY);
            lineY += 13;
          }
          if (alertaPerdida) {
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(180, 83, 9);
            doc.text('• ADVERTENCIA ASTM C136: Pérdida de masa > 0.3% (Revisar balanza/tamizado)', 50, lineY);
          }
          currentY += boxH + 10;

          if (res?.tamicesProcesados && res.tamicesProcesados.length > 0) {
            currentY = this.checkPageSpace(doc, currentY, 145);
            CivilLabExporter.dibujarCurvaGranulometricaPdf(doc, res, 40, currentY + 10, 515, 120);
            currentY += 140;
          }
        }
      } else if (ensayo.modulo === 'absorcion') {
        const res = ensayo.itemOriginal.resultado as AbsorcionResult;
        doc.setFillColor(226, 241, 231);
        doc.roundedRect(40, currentY, 515, 92, 5, 5, 'F');
        doc.setDrawColor(13, 148, 136);
        doc.roundedRect(40, currentY, 515, 92, 5, 5, 'D');

        doc.setTextColor(15, 118, 110);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(`DETERMINACIÓN DE ABSORCIÓN (${res?.normaAplicable || 'ASTM C127/C128'}):`, 55, currentY + 20);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(51, 65, 85);
        doc.text(`• Tipo de Agregado: ${res?.tipoAgregadoLabel || '-'}`, 55, currentY + 38);
        doc.text(`• Peso SSS: ${res?.pesoSssG?.toFixed(2) ?? '-'} g  |  Peso Seco: ${res?.pesoSecoG?.toFixed(2) ?? '-'} g`, 55, currentY + 54);
        doc.text(`• Diferencia de Masa: ${res?.diferenciaMasaG?.toFixed(2) ?? '-'} g`, 55, currentY + 70);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        doc.setTextColor(15, 118, 110);
        doc.text(`Absorción: ${res?.absorcionPct?.toFixed(2) ?? '-'} %`, 350, currentY + 58);
        currentY += 106;
      } else if (ensayo.modulo === 'compresion') {
        const res = ensayo.itemOriginal.resultado as MoldeoProbetasData;
        const resAny = (res || {}) as any;
        const dosifSnap = resAny.trazabilidadDosificacion || entObj.trazabilidadDosificacion;
        const abrSnap = resolverAbramsSeguroParaEnsayo(
          {
            ...entObj,
            codigoDosificacion: entObj.codigoDosificacion || resAny.codigoDosificacion || dosifSnap?.codigoDosificacion,
          },
          resAny
        );
        const volObra = dosifSnap?.volumenTotalObraM3 ?? resAny.volumenRequeridoM3;
        const volM3 = volObra ? `${volObra} m³` : 'No indicado';
        const slumpTxt = abrSnap
          ? `${abrSnap.asentamientoObtenidoCm.toFixed(1)} cm (${abrSnap.consistencia})`
          : 'No registrado';

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const moldeTxt = `• Molde: ${normalizarTipoCilindro(res?.tipoCilindro).etiqueta}`;
        const slumpLines = doc.splitTextToSize(`• Slump (Abrams): ${slumpTxt}`, 205) as string[];
        const moldeLines = doc.splitTextToSize(moldeTxt, 255) as string[];
        const leftH = 38 + 15 + 15 + slumpLines.length * 13;
        const rightH = 38 + moldeLines.length * 13 + 32;
        const boxH = Math.max(88, leftH, rightH) + 6;

        doc.setFillColor(254, 243, 199);
        doc.roundedRect(40, currentY, 515, boxH, 5, 5, 'F');
        doc.setDrawColor(217, 119, 6);
        doc.roundedRect(40, currentY, 515, boxH, 5, 5, 'D');

        doc.setTextColor(146, 64, 14);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('ACTA DE MUESTREO Y MOLDEO DE PROBETAS:', 55, currentY + 20);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(71, 85, 105);
        doc.text(`• Volumen Obra: ${volM3}`, 55, currentY + 38);
        doc.text(`• Conductor / Mixer: ${normalizarNombreConductor(res?.mixer)}`, 55, currentY + 53);
        doc.text(slumpLines, 55, currentY + 68);

        doc.text(moldeLines, 275, currentY + 38);
        const yRightNext = currentY + 38 + moldeLines.length * 13 + 2;
        doc.text(`• Cantidad: ${res?.cantidadProbetas || 2} cilindros`, 275, yRightNext);
        doc.text(`• Resistencia f'c: ${res?.resistenciaDiseno || '210 kg/cm²'}`, 275, yRightNext + 15);

        currentY += boxH + 12;

        if (dosifSnap) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          const slumpBanner = abrSnap
            ? `Slump: ${abrSnap.asentamientoObtenidoCm.toFixed(1)} cm`
            : 'Slump: No registrado';
          const redTxt = `• TRAZABILIDAD AGUA REAL EN MÁQUINA: ${dosifSnap.aguaRealMaquinaL.toFixed(1)} L/m³ | a/c efectiva: ${dosifSnap.relacionAcEfectivaReal?.toFixed(2) ?? '-'} | ${slumpBanner}`;
          const redLines = doc.splitTextToSize(redTxt, 492) as string[];
          const redH = Math.max(28, redLines.length * 12 + 14);
          doc.setFillColor(254, 226, 226);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'F');
          doc.setDrawColor(220, 38, 38);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'D');
          doc.setTextColor(185, 28, 28);
          doc.text(redLines, 52, currentY + 17);
          currentY += redH + 10;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59);
        doc.text('IDENTIFICACIÓN DE ESPECÍMENES PARA CURADO Y ROTURA:', 40, currentY);
        currentY += 15;

        const cant = res?.cantidadProbetas || 2;
        for (let i = 0; i < cant; i++) {
          const letra = String.fromCharCode(65 + (i % 26));
          const colX = i % 2 === 0 ? 50 : 300;
          doc.setFont('courier', 'bold');
          doc.text(`• Probeta ${i + 1}: ${ensayo.codigoMuestra}-${letra}`, colX, currentY);
          if (i % 2 === 1) currentY += 16;
        }
        if (cant % 2 === 1) currentY += 16;
        currentY += 10;

        const dens = resAny.densidadFresco || entObj.densidadFresco;
        if (dens?.habilitada) {
          const metodoTxt =
            dens.metodoPesaje === 'tara_y_muestra'
              ? 'Con peso del molde (Tara + Muestra)'
              : 'Balanza encerada / Tarada';
          const pesosTxt =
            dens.metodoPesaje === 'tara_y_muestra'
              ? `Molde: ${Number(dens.pesoMoldeVacioG ?? 0).toFixed(1)} g | Molde+Horm.: ${Number(dens.pesoMoldeMasHormigonG ?? 0).toFixed(1)} g | Neto (M): ${Number(dens.pesoNetoHormigonG).toFixed(1)} g`
              : `Peso Neto Hormigón (M): ${Number(dens.pesoNetoHormigonG).toFixed(1)} g`;
          const formulaTxt = `ASTM C138: rho = M / V = ${Number(dens.pesoNetoHormigonG).toFixed(1)} g / ${Number(dens.volumenCm3).toFixed(2)} cm³ = ${Number(dens.densidadGCm3).toFixed(2)} g/cm³ = ${Number(dens.densidadKgM3).toFixed(0)} kg/m³`;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.2);
          const pesosLines = doc.splitTextToSize(`• ${metodoTxt}: ${pesosTxt}`, 490) as string[];
          const formulaLines = doc.splitTextToSize(`• ${formulaTxt}`, 490) as string[];
          const alertaLines = dens.fueraDeRangoNormal
            ? (doc.splitTextToSize('• Nota técnica: Valor fuera del rango típico de hormigón normal (2200 - 2500 kg/m³).', 490) as string[])
            : [];
          const densH =
            46 +
            pesosLines.length * 11 +
            formulaLines.length * 11 +
            (alertaLines.length > 0 ? alertaLines.length * 11 + 3 : 0);

          currentY = this.checkPageSpace(doc, currentY, densH + 8);
          doc.setFillColor(240, 249, 255);
          doc.roundedRect(40, currentY, 515, densH, 4, 4, 'F');
          doc.setDrawColor(14, 165, 233);
          doc.roundedRect(40, currentY, 515, densH, 4, 4, 'D');

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(3, 105, 161);
          doc.text(
            `DENSIDAD DEL HORMIGÓN FRESCO (ASTM C138) — ${dens.probetaId}: ${Number(dens.densidadKgM3).toFixed(0)} kg/m³ (${Number(dens.densidadGCm3).toFixed(2)} g/cm³)`,
            50,
            currentY + 17
          );
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.2);
          doc.setTextColor(30, 41, 59);
          doc.text(`• Volumen nominal molde (V): ${Number(dens.volumenCm3).toFixed(2)} cm³ (${Number(dens.volumenM3).toFixed(7)} m³)`, 50, currentY + 31);
          let dy = currentY + 43;
          doc.text(pesosLines, 50, dy);
          dy += pesosLines.length * 11 + 1;
          doc.setFont('courier', 'normal');
          doc.setFontSize(7.8);
          doc.text(formulaLines, 50, dy);
          if (alertaLines.length > 0) {
            dy += formulaLines.length * 11 + 2;
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(180, 83, 9);
            doc.text(alertaLines, 50, dy);
          }
          currentY += densH + 10;
        }
      } else if (ensayo.modulo === 'dosificacion') {
        const res = ensayo.itemOriginal.resultado as any;
        const volObra = entObj.volumenTotalObraM3 ?? res?.volumenTotalObraM3;
        const volM3 = volObra ? `${volObra} m³ (Bache 1 m³)` : entObj.volumenMezclaM3 ? `${entObj.volumenMezclaM3} m³` : '1.0 m³';
        const fc = entObj.resistenciaDiseno || '210 kg/cm²';
        const rawGrava = String(entObj.tipoGrava || res?.tipoGrava || '25.00 mm (1")');
        const tGrava = rawGrava.replace(/(\d+(?:\.\d+)?)\s*m(?![a-zA-Z])/g, '$1 mm');

        const tieneDatosMaquina =
          res?.aguaRealMaquinaL !== undefined || res?.porcentajeArenaAgregadoTotal !== undefined;
        const trazHum = entObj.trazabilidadHumedad || res?.trazabilidadHumedad;
        const conductorDosif = normalizarNombreConductor(entObj.mixer || res?.mixer);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        const volLines = doc.splitTextToSize(`• Vol. Obra: ${volM3}`, 240) as string[];
        const gravaLines = doc.splitTextToSize(`• TMN Grava: ${tGrava}`, 240) as string[];
        const propLines = doc.splitTextToSize(
          `• a/c: ${res?.relacionAguaCementoFormatted || '-'} | Prop: ${res?.proporcionGravimetrica || '-'}`,
          235
        ) as string[];
        const condLines = doc.splitTextToSize(`• Conductor: ${conductorDosif}`, 235) as string[];

        const arT = trazHum?.arena ? `Arena ${trazHum.arena.humedadPct.toFixed(2)}% (${trazHum.arena.codigoMuestra})` : '-';
        const grT = trazHum?.grava ? `Grava ${trazHum.grava.humedadPct.toFixed(2)}% (${trazHum.grava.codigoMuestra})` : '-';
        doc.setFontSize(8.5);
        const humLines =
          trazHum?.arena || trazHum?.grava
            ? (doc.splitTextToSize(`• Humedad Planta Aplicada: ${arT} | ${grT}`, 485) as string[])
            : [];

        const yColIzqH = 34 + (volLines.length + gravaLines.length) * 13;
        const yColDerH = 34 + 14 + (propLines.length + condLines.length) * 13;
        const baseCardH = Math.max(76, yColIzqH, yColDerH);
        const boxH = baseCardH + (humLines.length > 0 ? humLines.length * 12 + 8 : 6);

        doc.setFillColor(240, 253, 244);
        doc.roundedRect(40, currentY, 515, boxH, 5, 5, 'F');
        doc.setDrawColor(16, 185, 129);
        doc.roundedRect(40, currentY, 515, boxH, 5, 5, 'D');

        doc.setTextColor(6, 95, 70);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('DOSIFICACIÓN Y DISEÑO DE MEZCLA (ACI 211.1 / ASTM C94):', 55, currentY + 18);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(51, 65, 85);
        let dyIzq = currentY + 36;
        doc.text(volLines, 55, dyIzq);
        dyIzq += volLines.length * 13 + 2;
        doc.text(gravaLines, 55, dyIzq);

        doc.setFont('helvetica', 'bold');
        let dyDer = currentY + 36;
        doc.text(`• Resistencia f'c: ${fc}`, 310, dyDer);
        dyDer += 14;
        doc.text(propLines, 310, dyDer);
        dyDer += propLines.length * 13 + 2;
        doc.text(condLines, 310, dyDer);

        if (humLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(12, 74, 110);
          doc.text(humLines, 55, currentY + baseCardH + 2);
        }

        currentY += boxH + 10;

        if (tieneDatosMaquina) {
          const agMaq = res?.aguaRealMaquinaL !== undefined ? `${Number(res.aguaRealMaquinaL).toFixed(1)} L/m³` : '-';
          const agEf = res?.aguaTotalEfectivaL !== undefined ? `${Number(res.aguaTotalEfectivaL).toFixed(1)} L/m³` : '-';
          const acEf = res?.relacionAcEfectivaReal !== undefined ? Number(res.relacionAcEfectivaReal).toFixed(2) : '-';
          const pctAr = res?.porcentajeArenaAgregadoTotal !== undefined ? `${Number(res.porcentajeArenaAgregadoTotal).toFixed(1)}%` : '-';
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          const maqLines = doc.splitTextToSize(
            `AGUA REAL EN MÁQUINA: ${agMaq}  |  Agua Efectiva: ${agEf}  |  a/c Efectiva: ${acEf}  |  %Arena: ${pctAr}`,
            492
          ) as string[];
          const redH = Math.max(32, maqLines.length * 12 + 14);
          doc.setFillColor(254, 226, 226);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'F');
          doc.setDrawColor(220, 38, 38);
          doc.setLineWidth(1.2);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'D');
          doc.setLineWidth(1);
          doc.setTextColor(185, 28, 28);
          doc.text(maqLines, 52, currentY + 19);
          currentY += redH + 10;
        }

        if (res?.detalleCalculo) {
          currentY = this.checkPageSpace(doc, currentY, 45);
          doc.setTextColor(30, 41, 59);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.text('MEMORIA TÉCNICA DE CARGA Y MATERIALES:', 40, currentY);
          currentY += 14;

          doc.setFont('courier', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(51, 65, 85);
          for (const rawLine of sanitizarTextoFormula(res.detalleCalculo)) {
            const wrapped = doc.splitTextToSize(rawLine, 505) as string[];
            for (const subLine of wrapped) {
              currentY = this.checkPageSpace(doc, currentY, 13);
              doc.text(subLine, 45, currentY);
              currentY += 12;
            }
          }
        }
      } else if (ensayo.modulo === 'abrams') {
        const res = ensayo.itemOriginal.resultado as AbramsResult;
        const dosifSnap = entObj.trazabilidadDosificacion;
        const volM3 = dosifSnap?.volumenTotalObraM3
          ? `${dosifSnap.volumenTotalObraM3} m³`
          : entObj.volumenRequeridoM3
            ? `${entObj.volumenRequeridoM3} m³`
            : 'No indicado';

        doc.setFillColor(226, 241, 231);
        doc.roundedRect(40, currentY, 515, 70, 5, 5, 'F');
        doc.setDrawColor(27, 77, 62);
        doc.roundedRect(40, currentY, 515, 70, 5, 5, 'D');

        doc.setTextColor(27, 77, 62);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('ASENTAMIENTO MEDIDO (SLUMP ASTM C143):', 55, currentY + 18);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text(`• Volumen Obra: ${volM3}`, 55, currentY + 36);
        doc.text(`• Asentamiento: ${res?.asentamientoCm?.toFixed(1) ?? '-'} cm (${res?.asentamientoMm?.toFixed(0) ?? '-'} mm)`, 55, currentY + 52);

        doc.setFont('helvetica', 'bold');
        doc.text(`• Consistencia: ${res?.consistencia || '-'}`, 300, currentY + 36);
        doc.text(`• Conductor / Mixer: ${normalizarNombreConductor(entObj.mixer)}`, 300, currentY + 52);
        doc.setFontSize(8.5);
        doc.text(`• Resistencia f'c: ${entObj.resistenciaDiseno || '210 kg/cm²'}`, 300, currentY + 64);

        currentY += 82;

        if (dosifSnap) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          const redLines = doc.splitTextToSize(
            `• AGUA REAL EN MÁQUINA (DESPACHO ${dosifSnap.codigoDosificacion}): ${dosifSnap.aguaRealMaquinaL.toFixed(1)} L/m³ | a/c efectiva: ${dosifSnap.relacionAcEfectivaReal?.toFixed(2) ?? '-'}`,
            492
          ) as string[];
          const redH = Math.max(28, redLines.length * 12 + 14);
          doc.setFillColor(254, 226, 226);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'F');
          doc.setDrawColor(220, 38, 38);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'D');
          doc.setTextColor(185, 28, 28);
          doc.text(redLines, 52, currentY + 17);
          currentY += redH + 10;
        }

        if (res?.detalleCalculo) {
          doc.setTextColor(30, 41, 59);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.text('OBSERVACIONES DE CAMPO:', 40, currentY);
          currentY += 14;

          doc.setFont('courier', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(51, 65, 85);
          for (const line of res.detalleCalculo.split('\n')) {
            if (line.includes('Tiempo de transporte') || line.includes('Temperatura del hormigón') || line.includes('Asentamiento Objetivo')) {
              continue;
            }
            const wrapped = doc.splitTextToSize(line, 505) as string[];
            for (const subLine of wrapped) {
              currentY = this.checkPageSpace(doc, currentY, 14);
              doc.text(subLine, 45, currentY);
              currentY += 13;
            }
          }
        }
      } else if (ensayo.modulo === 'roturas') {
        const res = (ensayo.itemOriginal.resultado || {}) as any;
        const probetas = (res?.probetas || entObj?.probetas || []) as any[];
        const fc = entObj?.resistenciaDiseno || res?.resistenciaDiseno || '210 kg/cm²';
        const promKg = res?.promedioResistenciaKgCm2 ?? res?.resistenciaPromedioKgCm2 ?? 0;
        const promPct = res?.promedioPorcentajeCumplimiento ?? res?.porcentajePromedioFc ?? 0;
        const dosifSnap = entObj?.trazabilidadDosificacion || res?.trazabilidadDosificacion;
        const abrSnap = resolverAbramsSeguroParaEnsayo(
          {
            ...entObj,
            codigoDosificacion: entObj?.codigoDosificacion || res?.codigoDosificacion || dosifSnap?.codigoDosificacion,
          },
          res
        );
        const infoMolde = normalizarTipoCilindro(entObj?.tipoCilindro || res?.tipoCilindro);
        const slumpRotTxt = abrSnap
          ? `${abrSnap.asentamientoObtenidoCm.toFixed(1)} cm (${abrSnap.consistencia})`
          : 'No registrado';

        doc.setFillColor(238, 242, 255);
        doc.roundedRect(40, currentY, 515, 70, 5, 5, 'F');
        doc.setDrawColor(99, 102, 241);
        doc.roundedRect(40, currentY, 515, 70, 5, 5, 'D');

        doc.setTextColor(67, 56, 202);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('CONTROL DE ROTURAS A COMPRESIÓN (ASTM C39 / ACI 318):', 55, currentY + 18);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(51, 65, 85);
        doc.text(`• Resistencia f'c diseño: ${fc}`, 55, currentY + 35);
        doc.text(`• Conductor / Mixer: ${normalizarNombreConductor(entObj?.mixer || res?.mixer || dosifSnap?.mixer)}`, 55, currentY + 50);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(30, 41, 59);
        doc.text(`• Resistencia Promedio: ${promKg.toFixed(1)} kg/cm²`, 300, currentY + 35);
        doc.text(`• Cumplimiento Promedio: ${promPct.toFixed(1)} %`, 300, currentY + 50);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.text(`• Slump (Abrams): ${slumpRotTxt}`, 300, currentY + 63);

        currentY += 80;

        if (dosifSnap) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          const redLines = doc.splitTextToSize(
            `• AGUA REAL EN MÁQUINA (${dosifSnap.codigoDosificacion}): ${dosifSnap.aguaRealMaquinaL.toFixed(1)} L/m³ | a/c efectiva: ${dosifSnap.relacionAcEfectivaReal?.toFixed(2) ?? '-'}`,
            492
          ) as string[];
          const redH = Math.max(28, redLines.length * 12 + 14);
          doc.setFillColor(254, 226, 226);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'F');
          doc.setDrawColor(220, 38, 38);
          doc.roundedRect(40, currentY, 515, redH, 4, 4, 'D');
          doc.setTextColor(185, 28, 28);
          doc.text(redLines, 52, currentY + 17);
          currentY += redH + 10;
        }

        if (probetas && probetas.length > 0) {
          currentY = this.checkPageSpace(doc, currentY, 40 + probetas.length * 15);
          doc.setFillColor(30, 41, 59);
          doc.rect(40, currentY, 515, 18, 'F');
          doc.setTextColor(255, 255, 255);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.text('CILINDRO', 45, currentY + 12);
          doc.text('EDAD', 155, currentY + 12);
          doc.text('CARGA (kN)', 210, currentY + 12);
          doc.text('RESISTENCIA (kg/cm²)', 285, currentY + 12);
          doc.text('% f\'c', 415, currentY + 12);
          doc.text('ESTADO', 485, currentY + 12);
          currentY += 20;

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          probetas.forEach((p, idx) => {
            currentY = this.checkPageSpace(doc, currentY, 18);
            if (idx % 2 === 1) {
              doc.setFillColor(248, 250, 252);
              doc.rect(40, currentY - 6, 515, 14, 'F');
            }
            const resVal = p.resistenciaCalculadaKgCm2 ?? p.resistenciaKgCm2 ?? 0;
            const cargaKnVal =
              p.cargaKn && p.cargaKn > 0
                ? p.cargaKn
                : resVal > 0
                  ? (resVal * infoMolde.areaCm2) / 101.97162
                  : 0;
            const pctVal = p.porcentajeCumplimiento ?? p.porcentajeFc ?? 0;
            const cumpleVal = p.cumple ?? p.cumpleDiseno ?? false;

            doc.setTextColor(30, 41, 59);
            doc.text(`${p.probetaId || p.codigo || `Cilindro ${idx + 1}`}`, 45, currentY + 4);
            doc.text(`${p.edadDias} d`, 155, currentY + 4);
            doc.text(`${cargaKnVal > 0 ? cargaKnVal.toFixed(1) : '-'}`, 210, currentY + 4);
            doc.setFont('helvetica', 'bold');
            doc.text(`${resVal > 0 ? resVal.toFixed(1) : '-'}`, 285, currentY + 4);
            doc.text(`${pctVal > 0 ? `${pctVal.toFixed(1)}%` : '-'}`, 415, currentY + 4);

            if (cumpleVal) {
              doc.setTextColor(16, 185, 129);
              doc.text('CUMPLE', 485, currentY + 4);
            } else if (resVal > 0) {
              doc.setTextColor(239, 68, 68);
              doc.text('BAJO f\'c', 485, currentY + 4);
            } else {
              doc.setTextColor(156, 163, 175);
              doc.text('PENDIENTE', 485, currentY + 4);
            }
            currentY += 15;
          });
          currentY += 10;
        }
      }

      if (ensayo.itemOriginal.fotos && ensayo.itemOriginal.fotos.length > 0) {
        if (ensayo.modulo === 'compresion') {
          const { fotosMoldeo, fotosDensidad } = clasificarFotosProbetas(ensayo.itemOriginal.fotos);
          const densHabilitada = Boolean(resObj.densidadFresco?.habilitada || entObj.densidadFresco?.habilitada);
          if (fotosMoldeo.length > 0) {
            currentY = this.renderizarFotosEnDoc(
              doc,
              fotosMoldeo,
              currentY + 15,
              'REGISTRO FOTOGRÁFICO DE MOLDEO DE PROBETAS (ASTM C31):'
            );
          }
          if (densHabilitada && fotosDensidad.length > 0) {
            currentY = this.renderizarFotosEnDoc(
              doc,
              fotosDensidad,
              currentY + 15,
              'REGISTRO FOTOGRÁFICO DE DENSIDAD EN BALANZA (ASTM C138):'
            );
          }
        } else {
          currentY = this.renderizarFotosEnDoc(doc, ensayo.itemOriginal.fotos, currentY + 15);
        }
      }
    });

    // Estampar pies de página consistentes en todas las páginas del dossier
    const totalPags = doc.getNumberOfPages();
    for (let p = 1; p <= totalPags; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      const label =
        p === 1
          ? `CivilLab JF • Dossier Consolidado de Calidad • Página 1 de ${totalPags} (Portada y Resumen)`
          : `CivilLab JF • Dossier Consolidado • Hormiloja • Página ${p} de ${totalPags}`;
      doc.text(label, 40, 790);
    }

    const cliSuffix = clienteFiltro
      ? `_${clienteFiltro.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}`
      : '';
    const nombreArchivo = `Dossier_Consolidado_${tipo}${cliSuffix}_${fechaInicioStr}_a_${fechaFinStr}.pdf`;
    const isNative =
      typeof window !== 'undefined' &&
      (window as any).Capacitor?.isNativePlatform?.();

    if (isNative) {
      const pdfBlob = doc.output('blob');
      try {
        await InformesFolderStorage.guardarPdf(doc, nombreArchivo, {
          modulo: 'Consolidado',
          codigoMuestra: `${fechaInicioStr}_${fechaFinStr}`,
          cliente: clienteFiltro || undefined,
          soloArchivar: true,
        });
      } catch (e) {
        console.warn('Error archivando consolidado interno en nativo:', e);
      }
      await compartirPdfNativoCapacitor(pdfBlob, nombreArchivo);
    } else {
      await InformesFolderStorage.guardarPdf(doc, nombreArchivo, {
        modulo: 'Consolidado',
        codigoMuestra: `${fechaInicioStr}_${fechaFinStr}`,
        cliente: clienteFiltro || undefined,
      });
    }
  }

  /**
   * Exporta a CSV/Excel consolidado agrupado por Fecha + Cliente y secuencia exacta
   */
  static exportarCsvConsolidado(
    ensayosSeleccionados: EnsayoFiltrado[],
    tipo: TipoEnsayoInforme,
    fechaInicioStr: string,
    fechaFinStr: string,
    clienteFiltro = ''
  ): void {
    const ensayosOrdenados = this.reordenarYAgruparParaConsolidado(
      ensayosSeleccionados,
      tipo,
      clienteFiltro
    );

    const rows = [
      `CIVILLAB JF - DOSSIER CONSOLIDADO DE CONTROL DE CALIDAD (${tipo.toUpperCase()})`,
      `Rango de Fechas: ${formatearFechaDMY(fechaInicioStr)} a ${formatearFechaDMY(fechaFinStr)}`,
      `Cliente Filtrado: ${clienteFiltro || 'Todos los clientes'}`,
      `Fecha de Emision: ${formatearFechaHoraGuionDMY(new Date())}`,
      `Total Registros: ${ensayosOrdenados.length}`,
      '',
      'NRO,FECHA Y HORA DEL ENSAYO,MODIFICADO EL,CLIENTE,MODULO,NORMA,CODIGO MUESTRA,OBRA / ELEMENTO,RESULTADO PRINCIPAL,DETALLE SECUNDARIO',
    ];

    ensayosOrdenados.forEach((e, idx) => {
      const modStr = CivilLabExporter.formatUltimaModificacion(e.modificaciones) || '';
      rows.push(
        `${idx + 1},"${e.fechaTexto}","${modStr}","${(e.cliente || 'General').replace(/"/g, '""')}","${e.nombreModulo}","${e.norma}","${e.codigoMuestra}","${e.obra.replace(/"/g, '""')}","${e.resultadoPrincipal.replace(/"/g, '""')}","${e.resultadoSecundario.replace(/"/g, '""')}"`
      );
    });

    const cliSuffix = clienteFiltro
      ? `_${clienteFiltro.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20)}`
      : '';
    void exportarExcelDesdeCsv(
      rows.join('\n'),
      `Consolidado_${tipo}${cliSuffix}_${fechaInicioStr}_a_${fechaFinStr}`
    );
  }

  /**
   * Exporta y comparte un único ensayo individual directamente desde Informes
   * garantizando hidratación de fotos y exportación nativa con Capacitor
   */
  static async exportarEnsayoIndividual(ensayo: EnsayoFiltrado): Promise<void> {
    const item = await HistoryStorage.hidratarItem(ensayo.itemOriginal);
    const fechaOriginal = item.createdAt || item.fecha;
    const mods = item.modificaciones;
    const ent = (item.datosEntrada || {}) as Record<string, any>;
    const res = (item.resultado || {}) as Record<string, any>;

    switch (ensayo.modulo) {
      case 'humedad': {
        await CivilLabExporter.exportarHumedadPdf(
          item.resultado as HumedadResult,
          fechaOriginal,
          ent.codigoMuestra || ensayo.codigoMuestra,
          ent.acopioProcedencia || ent.elementosAFundir || ent.obra || 'Acopio Principal de Planta',
          item.fotos,
          ent.tipoArido || 'Arena',
          ent.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
          ent.empresaElaboradora || CivilLabExporter.EMPRESA_DEFECTO,
          ent.volumenFundicion,
          ent.cliente,
          ent.condicionClimatica || ent.ubicacionObra,
          {
            acopioProcedencia: ent.acopioProcedencia,
            condicionClimatica: ent.condicionClimatica,
            pesoTaraG: ent.pesoTara ? parseFloat(ent.pesoTara) : undefined,
            pesoHumedoG: ent.pesoHumedo ? parseFloat(ent.pesoHumedo) : (ent.pesoHumedoG ?? undefined),
            pesoSecoG: ent.pesoSeco ? parseFloat(ent.pesoSeco) : (ent.pesoSecoG ?? undefined),
            absorcionReferenciaPct: ent.absorcionReferencia ? parseFloat(ent.absorcionReferencia) : ent.absorcionReferenciaPct,
            modificaciones: mods,
          }
        );
        return;
      }

      case 'granulometria': {
        await CivilLabExporter.exportarGranulometriaPdf(
          item.resultado as GranulometriaResult,
          fechaOriginal,
          ent.codigoMuestra || ensayo.codigoMuestra,
          item.fotos,
          ent.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
          ent.empresaElaboradora || CivilLabExporter.EMPRESA_DEFECTO,
          mods
        );
        return;
      }

      case 'dosificacion': {
        const inputDosif: DosificacionInput = {
          codigoMuestra: ent.codigoMuestra || ensayo.codigoMuestra,
          cliente: ent.cliente || 'No especificado',
          obra: ent.obra || ent.elementosAFundir || 'Estructural',
          ubicacionObra: ent.ubicacionObra,
          elementosAFundir: ent.elementosAFundir || ent.obra || 'Estructural',
          resistenciaDiseno: ent.resistenciaDiseno || '210 kg/cm²',
          volumenMezclaM3: Number(ent.volumenMezclaM3 || 1),
          volumenTotalObraM3: ent.volumenTotalObraM3 ? Number(ent.volumenTotalObraM3) : res.volumenTotalObraM3,
          slumpObjetivoCm: ent.slumpObjetivoCm || res.slumpObjetivoCm,
          tipoGrava: ent.tipoGrava || res.tipoGrava || '25.00 mm (1")',
          mixer: traducirConductorSiLegacy(ent.mixer || res.mixer),
          materiales: ent.materiales || {
            cementoKg: Number(ent.cementoKg || 0),
            arenaKg: Number(ent.arenaKg || 0),
            gravaKg: Number(ent.gravaKg || 0),
            aguaLitros: Number(ent.aguaLitros || 0),
            plastificanteCc: Number(ent.plastificanteCc || 0),
            retardanteCc: Number(ent.retardanteCc || 0),
            impermeabilizanteCc: Number(ent.impermeabilizanteCc || 0),
          },
          elaboradoPor: ent.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
          empresa: ent.empresa || CivilLabExporter.EMPRESA_DEFECTO,
          aguaRealMaquinaL: res.aguaRealMaquinaL ?? (ent.aguaRealMaquinaL ? Number(ent.aguaRealMaquinaL) : undefined),
          trazabilidadHumedad: ent.trazabilidadHumedad || res.trazabilidadHumedad,
          laboratorioMateriales: ent.laboratorioMateriales || res.laboratorioMateriales,
        };
        CivilLabExporter.exportarDosificacionPdf(
          inputDosif,
          item.resultado as DosificacionResult,
          fechaOriginal,
          mods
        );
        return;
      }

      case 'abrams': {
        const dosifSnap =
          ent.trazabilidadDosificacion ||
          buscarDosificacionSnapshotPorCodigo(ent.codigoDosificacion, ent.cliente);
        await CivilLabExporter.exportarAbramsPdf(
          item.resultado as AbramsResult,
          fechaOriginal,
          normalizarNombreConductor(ent.mixer),
          ent.codigoMuestra || ensayo.codigoMuestra,
          ent.elementosAFundir || ent.obra || 'Control en Obra',
          ent.resistenciaDiseno || '210 kg/cm²',
          item.fotos,
          ent.volumenRequeridoM3,
          ent.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
          ent.empresaElaboradora || CivilLabExporter.EMPRESA_DEFECTO,
          ent.cliente,
          ent.ubicacionObra,
          undefined,
          {
            codigoDosificacion: ent.codigoDosificacion || dosifSnap?.codigoDosificacion,
            trazabilidadHumedad: ent.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
            trazabilidadDosificacion: dosifSnap,
            modificaciones: mods,
          }
        );
        return;
      }

      case 'compresion': {
        const resData = (item.resultado || {}) as MoldeoProbetasData;
        const dosifSnap =
          resData.trazabilidadDosificacion ||
          ent.trazabilidadDosificacion ||
          buscarDosificacionSnapshotPorCodigo(ent.codigoDosificacion, ent.cliente);
        const abrSnap = resolverAbramsSeguroParaEnsayo(
          {
            ...ent,
            codigoDosificacion: ent.codigoDosificacion || resData.codigoDosificacion || dosifSnap?.codigoDosificacion,
          },
          resData as Record<string, any>
        );
        await CivilLabExporter.exportarMoldeoProbetasPdf(
          {
            ...resData,
            codigoMuestra: resData.codigoMuestra || ent.codigoMuestra || ensayo.codigoMuestra,
            cliente: resData.cliente || ent.cliente,
            elementosAFundir: resData.elementosAFundir || ent.elementosAFundir || ent.obra || 'Estructural',
            mixer: normalizarNombreConductor(resData.mixer || ent.mixer),
            tipoCilindro: resData.tipoCilindro || ent.tipoCilindro || '15x30 cm',
            cantidadProbetas: resData.cantidadProbetas || Number(ent.cantidadProbetas || 2),
            fechaHora: fechaOriginal,
            modificaciones: mods,
            densidadFresco: resData.densidadFresco || ent.densidadFresco,
            trazabilidadHumedad: resData.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
            trazabilidadDosificacion: dosifSnap,
            trazabilidadAbrams: abrSnap,
            codigoAbrams: abrSnap?.codigoAbrams,
          },
          item.fotos,
          resData.elaboradoPor || ent.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
          resData.empresaElaboradora || ent.empresaElaboradora || CivilLabExporter.EMPRESA_DEFECTO
        );
        return;
      }

      case 'roturas': {
        const resData = (item.resultado || {}) as RoturasEnsayoData;
        const dosifSnap =
          resData.trazabilidadDosificacion ||
          ent.trazabilidadDosificacion ||
          buscarDosificacionSnapshotPorCodigo(ent.codigoDosificacion, ent.cliente);
        const abrSnap = resolverAbramsSeguroParaEnsayo(
          {
            ...ent,
            codigoDosificacion: ent.codigoDosificacion || resData.codigoDosificacion || dosifSnap?.codigoDosificacion,
          },
          resData as Record<string, any>
        );
        await CivilLabExporter.exportarRoturasPdf(
          {
            ...resData,
            codigoEnsayo: resData.codigoEnsayo || ent.codigoEnsayo || ensayo.codigoMuestra,
            codigoMuestraProbeta: resData.codigoMuestraProbeta || ent.codigoMuestraProbeta || '',
            cliente: resData.cliente || ent.cliente || 'No especificado',
            elementosAFundir: resData.elementosAFundir || ent.elementosAFundir || 'Estructural',
            mixer: normalizarNombreConductor(resData.mixer || ent.mixer || dosifSnap?.mixer),
            fechaEnsayo: fechaOriginal,
            modificaciones: mods,
            trazabilidadHumedad: resData.trazabilidadHumedad || dosifSnap?.trazabilidadHumedad,
            trazabilidadDosificacion: dosifSnap,
            trazabilidadAbrams: abrSnap,
            codigoAbrams: abrSnap?.codigoAbrams,
          },
          item.fotos,
          resData.elaboradoPor || ent.elaboradoPor || CivilLabExporter.RESPONSABLE_DEFECTO,
          resData.empresa || CivilLabExporter.EMPRESA_DEFECTO
        );
        return;
      }

      case 'absorcion': {
        CivilLabExporter.exportarAbsorcionPdf(
          item.resultado as AbsorcionResult,
          fechaOriginal,
          ent.codigoMuestra || ensayo.codigoMuestra,
          mods
        );
        return;
      }
    }
  }
}
