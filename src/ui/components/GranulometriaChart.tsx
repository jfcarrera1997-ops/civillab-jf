import React, { useState } from 'react';
import { TamizResultado } from '../../core/math/GranulometriaEngine';
import { LineChart, Info } from 'lucide-react';

interface GranulometriaChartProps {
  tamices: TamizResultado[];
  d10?: number;
  d30?: number;
  d60?: number;
}

export const GranulometriaChart: React.FC<GranulometriaChartProps> = ({
  tamices,
  d10,
  d30,
  d60,
}) => {
  const [hoveredTamiz, setHoveredTamiz] = useState<TamizResultado | null>(null);
  const [showLimits, setShowLimits] = useState<'none' | 'c33_sand' | 'c33_gravel'>('none');

  // Rango semilogarítmico: de 0.05 mm a 100 mm
  const minLog = Math.log10(0.05);
  const maxLog = Math.log10(100);

  // Dimensiones del SVG
  const width = 640;
  const height = 340;
  const padding = { top: 25, right: 30, bottom: 45, left: 55 };

  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  // Función para proyectar x (abertura mm en escala logarítmica)
  const getX = (aberturaMm: number) => {
    const val = Math.max(0.05, Math.min(100, aberturaMm));
    const logVal = Math.log10(val);
    const ratio = (logVal - minLog) / (maxLog - minLog);
    return padding.left + ratio * plotWidth;
  };

  // Función para proyectar y (% pasa en escala lineal de 0 a 100)
  const getY = (pasa: number) => {
    const clamped = Math.max(0, Math.min(100, pasa));
    return padding.top + plotHeight - (clamped / 100) * plotHeight;
  };

  // Puntos de tamices ordenados por abertura ascendente para trazar la curva
  const sortedByAscOpening = [...tamices].sort((a, b) => a.aberturaMm - b.aberturaMm);

  // Generar path para la curva
  const curvePath = sortedByAscOpening.reduce((acc, t, idx) => {
    const x = getX(t.aberturaMm);
    const y = getY(t.porcentajePasa);
    if (idx === 0) return `M ${x} ${y}`;
    return `${acc} L ${x} ${y}`;
  }, '');

  // Marcas fijas del eje logarítmico (tamices estándar)
  const xTicks = [
    { val: 0.075, label: 'N°200 (0.075)' },
    { val: 0.15, label: 'N°100 (0.15)' },
    { val: 0.3, label: 'N°50 (0.3)' },
    { val: 0.6, label: 'N°30 (0.6)' },
    { val: 1.18, label: 'N°16 (1.18)' },
    { val: 2.36, label: 'N°8 (2.36)' },
    { val: 4.75, label: 'N°4 (4.75)' },
    { val: 9.5, label: '3/8" (9.5)' },
    { val: 19.0, label: '3/4" (19)' },
    { val: 25.4, label: '1" (25.4)' },
    { val: 50.8, label: '2" (50.8)' },
    { val: 75.0, label: '3" (75)' },
  ];

  // Marcas del eje Y (0 a 100%)
  const yTicks = [0, 20, 40, 60, 80, 100];

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm my-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
            <LineChart className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-slate-800">
              Curva Granulométrica Semilogarítmica
            </h4>
            <p className="text-[11px] text-slate-500">
              % Que Pasa Acumulado vs Abertura Numérica (mm)
            </p>
          </div>
        </div>

        {/* Selector de bandas normativas ASTM C33 */}
        <div className="flex items-center space-x-1 text-xs">
          <span className="text-slate-400 text-[11px] mr-1">Bandas C33:</span>
          <button
            onClick={() => setShowLimits(showLimits === 'c33_sand' ? 'none' : 'c33_sand')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              showLimits === 'c33_sand'
                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Arena C33
          </button>
          <button
            onClick={() => setShowLimits(showLimits === 'c33_gravel' ? 'none' : 'c33_gravel')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              showLimits === 'c33_gravel'
                ? 'bg-indigo-100 text-indigo-800 border border-indigo-300'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Grava N°67
          </button>
        </div>
      </div>

      <div className="relative overflow-x-auto w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto max-w-full font-sans select-none"
          style={{ minWidth: '480px' }}
        >
          {/* Fondo cuadriculado */}
          <rect
            x={padding.left}
            y={padding.top}
            width={plotWidth}
            height={plotHeight}
            fill="#FAFAFA"
            stroke="#CBD5E1"
            strokeWidth="1"
          />

          {/* Grilla horizontal (Y) */}
          {yTicks.map((tick) => (
            <g key={`y-${tick}`}>
              <line
                x1={padding.left}
                y1={getY(tick)}
                x2={padding.left + plotWidth}
                y2={getY(tick)}
                stroke="#E2E8F0"
                strokeWidth={tick === 0 || tick === 100 ? '1.5' : '1'}
                strokeDasharray={tick === 0 || tick === 100 ? undefined : '3 3'}
              />
              <text
                x={padding.left - 8}
                y={getY(tick) + 4}
                textAnchor="end"
                fontSize="10"
                fill="#64748B"
                fontWeight="500"
              >
                {tick}%
              </text>
            </g>
          ))}

          {/* Grilla vertical logarítmica (X) */}
          {xTicks.map((tick) => {
            const x = getX(tick.val);
            return (
              <g key={`x-${tick.val}`}>
                <line
                  x1={x}
                  y1={padding.top}
                  x2={x}
                  y2={padding.top + plotHeight}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <line
                  x1={x}
                  y1={padding.top + plotHeight}
                  x2={x}
                  y2={padding.top + plotHeight + 4}
                  stroke="#94A3B8"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={padding.top + plotHeight + 16}
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#64748B"
                  transform={`rotate(-40, ${x}, ${padding.top + plotHeight + 16})`}
                >
                  {tick.label}
                </text>
              </g>
            );
          })}

          {/* Bandas de especificación ASTM C33 (si activadas) */}
          {showLimits === 'c33_sand' && (
            <g opacity="0.6">
              {/* Límite arena ASTM C33: 3/8": 100, N4: 95-100, N8: 80-100, N16: 50-85, N30: 25-60, N50: 5-30, N100: 0-10 */}
              <polygon
                points={`
                  ${getX(9.5)},${getY(100)}
                  ${getX(4.75)},${getY(100)}
                  ${getX(2.36)},${getY(100)}
                  ${getX(1.18)},${getY(85)}
                  ${getX(0.6)},${getY(60)}
                  ${getX(0.3)},${getY(30)}
                  ${getX(0.15)},${getY(10)}
                  ${getX(0.15)},${getY(0)}
                  ${getX(0.3)},${getY(5)}
                  ${getX(0.6)},${getY(25)}
                  ${getX(1.18)},${getY(50)}
                  ${getX(2.36)},${getY(80)}
                  ${getX(4.75)},${getY(95)}
                  ${getX(9.5)},${getY(100)}
                `}
                fill="#FEF3C7"
                stroke="#D97706"
                strokeWidth="1.5"
                strokeDasharray="4 2"
              />
              <text x={getX(0.6)} y={getY(45)} fontSize="9" fill="#B45309" fontWeight="bold">
                Banda ASTM C33 (Arena)
              </text>
            </g>
          )}

          {/* Líneas de referencia D10, D30, D60 */}
          {d10 && (
            <g>
              <line
                x1={padding.left}
                y1={getY(10)}
                x2={getX(d10)}
                y2={getY(10)}
                stroke="#0284C7"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <line
                x1={getX(d10)}
                y1={getY(10)}
                x2={getX(d10)}
                y2={padding.top + plotHeight}
                stroke="#0284C7"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle cx={getX(d10)} cy={getY(10)} r="3" fill="#0284C7" />
              <text x={getX(d10) + 4} y={getY(10) - 4} fontSize="8" fill="#0369A1" fontWeight="bold">
                D10 ({d10.toFixed(2)}mm)
              </text>
            </g>
          )}

          {d30 && (
            <g>
              <line
                x1={padding.left}
                y1={getY(30)}
                x2={getX(d30)}
                y2={getY(30)}
                stroke="#0D9488"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <line
                x1={getX(d30)}
                y1={getY(30)}
                x2={getX(d30)}
                y2={padding.top + plotHeight}
                stroke="#0D9488"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle cx={getX(d30)} cy={getY(30)} r="3" fill="#0D9488" />
              <text x={getX(d30) + 4} y={getY(30) - 4} fontSize="8" fill="#0F766E" fontWeight="bold">
                D30 ({d30.toFixed(2)}mm)
              </text>
            </g>
          )}

          {d60 && (
            <g>
              <line
                x1={padding.left}
                y1={getY(60)}
                x2={getX(d60)}
                y2={getY(60)}
                stroke="#8B5CF6"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <line
                x1={getX(d60)}
                y1={getY(60)}
                x2={getX(d60)}
                y2={padding.top + plotHeight}
                stroke="#8B5CF6"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle cx={getX(d60)} cy={getY(60)} r="3" fill="#8B5CF6" />
              <text x={getX(d60) + 4} y={getY(60) - 4} fontSize="8" fill="#7C3AED" fontWeight="bold">
                D60 ({d60.toFixed(2)}mm)
              </text>
            </g>
          )}

          {/* Trazo principal de la curva de ensayo */}
          {curvePath && (
            <path
              d={curvePath}
              fill="none"
              stroke="#059669" // Emerald-600
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Marcadores de tamices interactivos */}
          {tamices.map((t) => {
            const cx = getX(t.aberturaMm);
            const cy = getY(t.porcentajePasa);
            const isHovered = hoveredTamiz?.nombre === t.nombre;
            return (
              <g
                key={t.nombre}
                className="cursor-pointer transition-transform"
                onMouseEnter={() => setHoveredTamiz(t)}
                onMouseLeave={() => setHoveredTamiz(null)}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 6 : 4}
                  fill={isHovered ? '#047857' : '#10B981'}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              </g>
            );
          })}

          {/* Títulos de ejes */}
          <text
            x={width / 2}
            y={height - 4}
            textAnchor="middle"
            fontSize="10"
            fill="#475569"
            fontWeight="bold"
          >
            Abertura de Malla [mm] (Escala Logarítmica)
          </text>
          <text
            x={-(height / 2)}
            y="16"
            transform="rotate(-90)"
            textAnchor="middle"
            fontSize="10"
            fill="#475569"
            fontWeight="bold"
          >
            % Que Pasa Acumulado
          </text>
        </svg>
      </div>

      {/* Tooltip info del tamiz seleccionado */}
      {hoveredTamiz ? (
        <div className="mt-2 p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
          <span className="font-semibold">{hoveredTamiz.nombre}</span>
          <span>Abertura: <strong>{hoveredTamiz.aberturaMm} mm</strong></span>
          <span>Ret. Ind: <strong>{hoveredTamiz.porcentajeRetenidoInd.toFixed(2)}%</strong></span>
          <span>% Pasa: <strong className="text-emerald-700">{hoveredTamiz.porcentajePasa.toFixed(2)}%</strong></span>
        </div>
      ) : (
        <div className="mt-2 text-[11px] text-slate-400 flex items-center space-x-1.5">
          <Info className="w-3.5 h-3.5" />
          <span>Pase el cursor sobre los puntos para inspeccionar lecturas de tamiz individuales.</span>
        </div>
      )}
    </div>
  );
};
