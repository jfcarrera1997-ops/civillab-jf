/**
 * Utilidad centralizada para la gestión y unificación de conductores / camiones mixer
 * en todos los módulos de CivilLab JF (Dosificación, Cono de Abrams, Probetas/Cilindros,
 * Roturas, Tiempo e Informes).
 *
 * Incluye traducción automática de registros históricos antiguos ("Delta 1", "Delta 2", "Delta 3")
 * hacia los nombres completos de los choferes vigentes.
 */

export const CONDUCTORES_MIXER = [
  { corto: 'Santiago', completo: 'Santiago Alvarado' },
  { corto: 'Diego', completo: 'Diego Chicaiza' },
  { corto: 'Fernando', completo: 'Fernando Medina' },
] as const;

export const CONDUCTOR_DEFECTO = 'Santiago Alvarado';

export const NOMBRES_CONDUCTORES_COMPLETOS: string[] = CONDUCTORES_MIXER.map((c) => c.completo);

/**
 * Traduce valores legados ("Delta 1/2/3") o nombres cortos ("Santiago", "Diego", "Fernando")
 * al nombre y apellido completo correspondiente. Mantiene nombres personalizados sin alterar.
 */
export function traducirConductorSiLegacy(valor?: string | null): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const limpio = valor.trim();
  if (!limpio) return undefined;

  const lower = limpio.toLowerCase().replace(/\s+/g, ' ');
  if (lower === 'delta 1' || lower === 'delta1' || lower === 'santiago' || lower === 'santiago alvarado') {
    return 'Santiago Alvarado';
  }
  if (lower === 'delta 2' || lower === 'delta2' || lower === 'diego' || lower === 'diego chicaiza') {
    return 'Diego Chicaiza';
  }
  if (lower === 'delta 3' || lower === 'delta3' || lower === 'fernando' || lower === 'fernando medina') {
    return 'Fernando Medina';
  }
  return limpio;
}

/**
 * Normaliza un nombre de conductor/mixer garantizando un valor válido por defecto.
 */
export function normalizarNombreConductor(
  valor?: string | null,
  fallback: string = CONDUCTOR_DEFECTO
): string {
  return traducirConductorSiLegacy(valor) ?? fallback;
}

/**
 * Reemplaza menciones legadas ("Delta 1", "Delta 2", "Delta 3") dentro de textos de resumen
 * o memorias técnicas de registros antiguos.
 */
export function reemplazarMencionesDeltaEnTexto(texto?: string | null): string {
  if (!texto || typeof texto !== 'string') return '';
  return texto
    .replace(/\bDelta\s*1\b/gi, 'Santiago Alvarado')
    .replace(/\bDelta\s*2\b/gi, 'Diego Chicaiza')
    .replace(/\bDelta\s*3\b/gi, 'Fernando Medina');
}
