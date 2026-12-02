import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, X, Check } from 'lucide-react';

export interface AutocompleteSuggestion {
  id: string;
  value: string;
  label: string;
  tipo?: string;
  count?: number;
  countSuffix?: string;
  secondaryText?: string;
  isDefaultAllOption?: boolean;
  payload?: any;
}

export function normalizarTextoBusqueda(str?: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:]+/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function coincideTextoBusqueda(texto: string | undefined, query: string): boolean {
  const qNorm = normalizarTextoBusqueda(query);
  if (!qNorm) return true;
  const tNorm = normalizarTextoBusqueda(texto);
  if (!tNorm) return false;
  if (tNorm.includes(qNorm)) return true;
  const tokens = qNorm.split(' ').filter(Boolean);
  return tokens.length > 1 && tokens.every((tk) => tNorm.includes(tk));
}

function construirMapaNormalizado(texto: string): { norm: string; map: number[] } {
  let norm = '';
  const map: number[] = [];
  let lastWasSpace = true;

  for (let i = 0; i < texto.length; i++) {
    const rawChar = texto[i];
    if (/[.,;:]/.test(rawChar)) {
      continue;
    }
    const clean = rawChar
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    for (let j = 0; j < clean.length; j++) {
      const c = clean[j];
      if (/\s/.test(c)) {
        if (!lastWasSpace) {
          norm += ' ';
          map.push(i);
          lastWasSpace = true;
        }
      } else {
        norm += c;
        map.push(i);
        lastWasSpace = false;
      }
    }
  }

  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1);
    map.pop();
  }

  return { norm, map };
}

function TextoResaltado({ texto, query }: { texto: string; query: string }) {
  const qNorm = normalizarTextoBusqueda(query);
  if (!qNorm || !texto) {
    return <span>{texto}</span>;
  }

  const { norm, map } = construirMapaNormalizado(texto);
  if (!norm || map.length === 0) {
    return <span>{texto}</span>;
  }

  const rangos: Array<[number, number]> = [];

  const agregarOcurrencias = (needle: string) => {
    if (!needle) return;
    let startPos = 0;
    while (startPos < norm.length) {
      const idx = norm.indexOf(needle, startPos);
      if (idx === -1) break;
      const origStart = map[idx];
      const origEnd = map[idx + needle.length - 1] + 1;
      rangos.push([origStart, origEnd]);
      startPos = idx + needle.length;
    }
  };

  agregarOcurrencias(qNorm);
  if (rangos.length === 0) {
    const tokens = qNorm.split(' ').filter((t) => t.length >= 2);
    tokens.forEach((tk) => agregarOcurrencias(tk));
  }

  if (rangos.length === 0) {
    return <span>{texto}</span>;
  }

  rangos.sort((a, b) => a[0] - b[0]);
  const combinados: Array<[number, number]> = [];
  for (const r of rangos) {
    const prev = combinados[combinados.length - 1];
    if (!prev || r[0] > prev[1]) {
      combinados.push([...r]);
    } else {
      prev[1] = Math.max(prev[1], r[1]);
    }
  }

  const partes: React.ReactNode[] = [];
  let cursor = 0;
  combinados.forEach(([ini, fin], idx) => {
    if (ini > cursor) {
      partes.push(<span key={`n-${idx}`}>{texto.slice(cursor, ini)}</span>);
    }
    partes.push(
      <strong key={`b-${idx}`} className="font-black text-slate-950 bg-amber-100/80 rounded-xs px-0.5">
        {texto.slice(ini, fin)}
      </strong>
    );
    cursor = fin;
  });
  if (cursor < texto.length) {
    partes.push(<span key="tail">{texto.slice(cursor)}</span>);
  }

  return <>{partes}</>;
}

interface GoogleAutocompleteInputProps {
  value: string;
  onChange: (newValue: string) => void;
  onSelectSuggestion?: (suggestion: AutocompleteSuggestion) => void;
  onClear?: () => void;
  suggestions: AutocompleteSuggestion[];
  placeholder?: string;
  allOption?: AutocompleteSuggestion;
  activeSelectedValue?: string;
  inputClassName?: string;
  iconClassName?: string;
  accentHighlightClassName?: string;
  emptyMessage?: string;
  maxDropdownItems?: number;
}

export const GoogleAutocompleteInput: React.FC<GoogleAutocompleteInputProps> = ({
  value,
  onChange,
  onSelectSuggestion,
  onClear,
  suggestions,
  placeholder = 'Buscar por cliente, obra o código...',
  allOption,
  activeSelectedValue,
  inputClassName = 'w-full pl-9 pr-9 py-2.5 text-xs sm:text-sm bg-slate-50 border-2 border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white font-semibold text-slate-900 shadow-2xs',
  iconClassName = 'text-slate-400',
  accentHighlightClassName = 'bg-emerald-50 text-emerald-950',
  emptyMessage = 'No se encontraron coincidencias en los registros guardados.',
  maxDropdownItems = 40,
}) => {
  const [abierto, setAbierto] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAbierto(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const sugerenciasFiltradas = useMemo(() => {
    const qNorm = normalizarTextoBusqueda(value);
    const lista: AutocompleteSuggestion[] = [];

    if (allOption) {
      if (!qNorm || coincideTextoBusqueda(allOption.label, value)) {
        lista.push(allOption);
      }
    }

    const coincidencias = suggestions.filter((s) => {
      if (!qNorm) return true;
      return (
        coincideTextoBusqueda(s.label, value) ||
        coincideTextoBusqueda(s.value, value) ||
        coincideTextoBusqueda(s.secondaryText, value)
      );
    });

    for (const item of coincidencias) {
      if (lista.length >= maxDropdownItems) break;
      lista.push(item);
    }

    return lista;
  }, [suggestions, value, allOption, maxDropdownItems]);

  const handleSelect = (item: AutocompleteSuggestion) => {
    setAbierto(false);
    if (onSelectSuggestion) {
      onSelectSuggestion(item);
    } else {
      onChange(item.isDefaultAllOption ? '' : item.value);
    }
    inputRef.current?.blur();
  };

  const handleClear = () => {
    if (onClear) {
      onClear();
    } else {
      onChange('');
    }
    setAbierto(true);
    inputRef.current?.focus();
  };

  const mostrarLimpiar = Boolean(value || activeSelectedValue);

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className={`w-4 h-4 absolute left-3 pointer-events-none ${iconClassName}`} />
        <input
          ref={inputRef}
          type="text"
          value={value}
          onFocus={() => setAbierto(true)}
          onClick={() => setAbierto(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!abierto) setAbierto(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setAbierto(false);
              inputRef.current?.blur();
            } else if (e.key === 'Enter' && abierto && sugerenciasFiltradas.length > 0) {
              const firstNonAll =
                sugerenciasFiltradas.find((s) => !s.isDefaultAllOption) || sugerenciasFiltradas[0];
              if (firstNonAll) {
                e.preventDefault();
                handleSelect(firstNonAll);
              }
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={inputClassName}
        />
        {mostrarLimpiar && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 cursor-pointer transition-colors"
            title="Limpiar búsqueda"
            aria-label="Limpiar búsqueda"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {abierto && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-slate-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
          {sugerenciasFiltradas.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-slate-500 text-center">{emptyMessage}</div>
          ) : (
            sugerenciasFiltradas.map((item) => {
              const isSelected =
                item.isDefaultAllOption
                  ? !activeSelectedValue && !value.trim()
                  : Boolean(
                      activeSelectedValue &&
                        normalizarTextoBusqueda(activeSelectedValue) ===
                          normalizarTextoBusqueda(item.value)
                    );

              const metaParts: string[] = [];
              if (typeof item.count === 'number') {
                metaParts.push(
                  `${item.count} ${
                    item.countSuffix || (item.count === 1 ? 'registro' : 'registros')
                  }`
                );
              }
              if (item.tipo) {
                metaParts.push(item.tipo);
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(item)}
                  className={`w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                    isSelected
                      ? accentHighlightClassName
                      : 'bg-white hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <div className="min-w-0 flex-1 flex items-start gap-2">
                    <Search
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        item.isDefaultAllOption ? 'text-orange-600' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs leading-snug break-words text-slate-800">
                        {item.isDefaultAllOption ? (
                          <span className="font-bold text-slate-900">{item.label}</span>
                        ) : (
                          <TextoResaltado texto={item.label} query={value} />
                        )}
                        {metaParts.length > 0 && (
                          <span className="text-[11px] text-slate-500 font-medium ml-1.5">
                            ({metaParts.join(' • ')})
                          </span>
                        )}
                      </div>
                      {item.secondaryText && (
                        <div className="text-[10.5px] text-slate-500 truncate mt-0.5">
                          <TextoResaltado texto={item.secondaryText} query={value} />
                        </div>
                      )}
                    </div>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
