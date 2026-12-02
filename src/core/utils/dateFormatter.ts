/**
 * CivilLab JF - Formateador Universal de Fechas
 * Formato estricto obligatorio: Día/Mes/Año (DD/MM/AAAA)
 */

export function formatearFechaDMY(fechaInput?: Date | string | number | null): string {
  if (!fechaInput) {
    const ahora = new Date();
    const dia = String(ahora.getDate()).padStart(2, '0');
    const mes = String(ahora.getMonth() + 1).padStart(2, '0');
    const anio = ahora.getFullYear();
    return `${dia}/${mes}/${anio}`;
  }

  // Si ya viene formateado como DD/MM/AAAA o DD/MM/AA
  if (typeof fechaInput === 'string') {
    const trimmed = fechaInput.trim();
    // Si viene como YYYY-MM-DD (del input type="date")
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      const partes = trimmed.split('T')[0].split('-');
      return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    // Si viene con formato DD/MM/AAAA con o sin hora
    if (/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(trimmed)) {
      const match = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
      if (match) {
        const d = match[1].padStart(2, '0');
        const m = match[2].padStart(2, '0');
        let y = match[3];
        if (y.length === 2) y = `20${y}`;
        return `${d}/${m}/${y}`;
      }
    }
  }

  const d = new Date(fechaInput);
  if (isNaN(d.getTime())) {
    return String(fechaInput);
  }

  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const anio = d.getFullYear();
  return `${dia}/${mes}/${anio}`;
}

export function formatearFechaHoraDMY(fechaInput?: Date | string | number | null): string {
  if (!fechaInput) {
    const ahora = new Date();
    const f = formatearFechaDMY(ahora);
    const hora = String(ahora.getHours()).padStart(2, '0');
    const min = String(ahora.getMinutes()).padStart(2, '0');
    return `${f} ${hora}:${min}`;
  }

  if (typeof fechaInput === 'string') {
    const trimmed = fechaInput.trim();
    const matchDMY = trimmed.match(
      /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[,\s-]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm))?)?/i
    );
    if (matchDMY) {
      const d = matchDMY[1].padStart(2, '0');
      const m = matchDMY[2].padStart(2, '0');
      let y = matchDMY[3];
      if (y.length === 2) y = `20${y}`;
      if (matchDMY[4] !== undefined && matchDMY[5] !== undefined) {
        let horaNum = parseInt(matchDMY[4], 10);
        const min = matchDMY[5].padStart(2, '0');
        const ampm = (matchDMY[7] || '').toLowerCase().replace(/\./g, '').replace(/\s+/g, '');
        if (ampm === 'pm' && horaNum < 12) horaNum += 12;
        if (ampm === 'am' && horaNum === 12) horaNum = 0;
        const hora = String(horaNum).padStart(2, '0');
        return `${d}/${m}/${y} ${hora}:${min}`;
      }
      return `${d}/${m}/${y}`;
    }
  }

  const d = new Date(fechaInput);
  if (isNaN(d.getTime())) {
    return formatearFechaDMY(fechaInput);
  }

  const f = formatearFechaDMY(d);
  const hora = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${f} ${hora}:${min}`;
}

/**
 * Formato estándar para tarjetas y reportes de trazabilidad: "DD/MM/AAAA - HH:mm"
 */
export function formatearFechaHoraGuionDMY(fechaInput?: Date | string | number | null): string {
  const base = formatearFechaHoraDMY(fechaInput);
  const match = base.match(/^(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2})$/);
  if (match) {
    return `${match[1]} - ${match[2]}`;
  }
  return base;
}

/**
 * Convierte cualquier cadena DD/MM/AAAA [HH:mm] o ISO a Date con precisión de minutos
 */
export function parsearFechaFlexible(fechaInput?: Date | string | number | null): Date | null {
  if (!fechaInput) return null;
  if (fechaInput instanceof Date) {
    return isNaN(fechaInput.getTime()) ? null : fechaInput;
  }
  if (typeof fechaInput === 'number') {
    const d = new Date(fechaInput);
    return isNaN(d.getTime()) ? null : d;
  }
  const trimmed = String(fechaInput).trim();
  if (!trimmed) return null;

  // ISO u otros formatos con año primero YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) return parsed;
  }

  // DD/MM/AAAA [,- ] HH:mm[:ss] [am/pm]
  const matchDMY = trimmed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[,\s-]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm))?)?/i
  );
  if (matchDMY) {
    const dia = parseInt(matchDMY[1], 10);
    const mes = parseInt(matchDMY[2], 10) - 1;
    let anio = parseInt(matchDMY[3], 10);
    if (anio < 100) anio += 2000;
    let hora = matchDMY[4] !== undefined ? parseInt(matchDMY[4], 10) : 12;
    const min = matchDMY[5] !== undefined ? parseInt(matchDMY[5], 10) : 0;
    const seg = matchDMY[6] !== undefined ? parseInt(matchDMY[6], 10) : 0;
    const ampm = (matchDMY[7] || '').toLowerCase().replace(/\./g, '').replace(/\s+/g, '');
    if (ampm === 'pm' && hora < 12) hora += 12;
    if (ampm === 'am' && hora === 12) hora = 0;
    const d = new Date(anio, mes, dia, hora, min, seg, 0);
    return isNaN(d.getTime()) ? null : d;
  }

  const fallback = new Date(trimmed);
  return isNaN(fallback.getTime()) ? null : fallback;
}
