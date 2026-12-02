/**
 * Generador automático de códigos compactos para muestras de control de calidad
 * Formato: DD/MM/AA-XXX (ej: 07/11/26-A01)
 * Donde DD/MM/AA es la fecha en la que se está tomando la muestra, seguida de un guion y 3 caracteres alfanuméricos.
 */
export function obtenerPrefijoFechaActual(fecha: Date = new Date()): string {
  const dia = String(fecha.getDate()).padStart(2, '0');
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const anio = String(fecha.getFullYear()).slice(-2);
  return `${dia}/${mes}/${anio}`;
}

export function codigoTienePrefijoFecha(codigo?: string | null): boolean {
  if (!codigo) return false;
  return /^\d{2}\/\d{2}\/\d{2}-/.test(codigo.trim());
}

export function codigoCorrespondeAHoy(codigo?: string | null, ahora: Date = new Date()): boolean {
  if (!codigoTienePrefijoFecha(codigo)) {
    // Presets fijos sin prefijo de fecha (ej: 'Arena Lavada C33') no caducan por cambio de día
    return true;
  }
  const prefijoCodigo = (codigo || '').trim().slice(0, 8);
  return prefijoCodigo === obtenerPrefijoFechaActual(ahora);
}

export function limpiarBorradoresModulo(
  moduloPrefix: string,
  excludeSuffixes: string[] = ['elaboradorTipo', 'elaboradorPersonalizado']
): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  const fullPrefix = `civillab_draft_v1:${moduloPrefix}:`;
  const keysToRemove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith(fullPrefix)) {
      const suffix = key.slice(fullPrefix.length);
      if (!excludeSuffixes.includes(suffix)) {
        keysToRemove.push(key);
      }
    }
  }
  keysToRemove.forEach((k) => window.localStorage.removeItem(k));
}

export function generarCodigoMuestra(prefijo?: 'HUM' | 'GRAN' | 'PROB' | 'SLUMP' | string): string {
  void prefijo;
  const fechaPrefijo = obtenerPrefijoFechaActual(new Date());

  // 3 caracteres legibles: 1 letra + 2 números (ej: A01, B24, K82)
  const letras = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'M', 'P', 'R', 'S', 'T', 'X'];
  const letra = letras[Math.floor(Math.random() * letras.length)];
  const num = Math.floor(10 + Math.random() * 90); // 2 dígitos
  const sufijo3 = `${letra}${num}`; // exactamente 3 caracteres

  return `${fechaPrefijo}-${sufijo3}`;
}
