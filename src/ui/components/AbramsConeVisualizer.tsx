import React from 'react';
import { Ruler, CheckCircle2, AlertTriangle, HelpCircle } from 'lucide-react';

interface AbramsConeVisualizerProps {
  asentamientoCm: number;
  minCm?: number | null;
  maxCm?: number | null;
  enRango?: boolean | null;
  consistencia: string;
}

export const AbramsConeVisualizer: React.FC<AbramsConeVisualizerProps> = ({
  asentamientoCm,
  minCm,
  maxCm,
  enRango,
  consistencia,
}) => {
  // Dimensiones del cono real: Altura 30 cm, base inferior 20 cm, base superior 10 cm
  // En SVG: escala 1 cm = 7 px. Altura total del cono = 210 px
  const coneHeightPx = 210;
  const scale = coneHeightPx / 30; // 7 px por cm

  const slumpClamped = Math.max(0, Math.min(30, asentamientoCm));
  const slumpPx = slumpClamped * scale;
  const concreteHeightPx = Math.max(10, coneHeightPx - slumpPx);

  // SVG viewBox coordinates
  // Cono centrado en x = 160
  const topY = 30;
  const baseY = topY + coneHeightPx; // 240
  const currentConcreteTopY = topY + slumpPx;

  // Anchos del cono original
  const topHalfWidth = 35;  // 10 cm total -> 70 px
  const baseHalfWidth = 70; // 20 cm total -> 140 px

  // Coordenadas para la masa de hormigón asentada (se ensancha al bajar)
  const slumpBulge = (slumpPx / coneHeightPx) * 25;
  const concreteTopHalfWidth = topHalfWidth + (slumpPx / coneHeightPx) * 20;
  const concreteBaseHalfWidth = baseHalfWidth + slumpBulge;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm my-4">
      <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700">
            <Ruler className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-slate-800">
              Esquema de Asentamiento - Cono de Abrams
            </h4>
            <p className="text-[11px] text-slate-500">
              ASTM C143: Molde H=30 cm, D₁=10 cm, D₂=20 cm
            </p>
          </div>
        </div>

        {enRango === true && (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>En Tolerancia</span>
          </span>
        )}
        {enRango === false && (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Fuera de Rango</span>
          </span>
        )}
        {enRango === null && (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Registro Libre</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
        {/* Gráfico SVG ilustrativo */}
        <div className="flex justify-center bg-slate-50 rounded-lg p-3 border border-slate-100">
          <svg viewBox="0 0 320 270" className="w-full max-w-[280px] h-auto font-sans">
            {/* Base rígida / placa de apoyo */}
            <rect x="30" y={baseY} width="260" height="10" rx="2" fill="#64748B" />
            <line x1="20" y1={baseY + 10} x2="300" y2={baseY + 10} stroke="#94A3B8" strokeWidth="2" />

            {/* Contorno del molde metálico original (línea punteada gris) */}
            <polygon
              points={`
                ${160 - topHalfWidth},${topY}
                ${160 + topHalfWidth},${topY}
                ${160 + baseHalfWidth},${baseY}
                ${160 - baseHalfWidth},${baseY}
              `}
              fill="none"
              stroke="#94A3B8"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            {/* Manijas del cono */}
            <path d={`M ${160 - topHalfWidth - 10} ${topY + 70} C ${160 - topHalfWidth - 25} ${topY + 90}, ${160 - topHalfWidth - 25} ${topY + 120}, ${160 - topHalfWidth - 10} ${topY + 140}`} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />
            <path d={`M ${160 + topHalfWidth + 10} ${topY + 70} C ${160 + topHalfWidth + 25} ${topY + 90}, ${160 + topHalfWidth + 25} ${topY + 120}, ${160 + topHalfWidth + 10} ${topY + 140}`} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />

            {/* Masa de hormigón asentada */}
            <path
              d={`
                M ${160 - concreteTopHalfWidth} ${currentConcreteTopY}
                Q 160 ${currentConcreteTopY - 4} ${160 + concreteTopHalfWidth} ${currentConcreteTopY}
                Q ${160 + concreteBaseHalfWidth + 4} ${(currentConcreteTopY + baseY) / 2} ${160 + concreteBaseHalfWidth} ${baseY}
                L ${160 - concreteBaseHalfWidth} ${baseY}
                Q ${160 - concreteBaseHalfWidth - 4} ${(currentConcreteTopY + baseY) / 2} ${160 - concreteTopHalfWidth} ${currentConcreteTopY}
                Z
              `}
              fill="#9CA3AF"
              stroke="#4B5563"
              strokeWidth="2"
            />

            {/* Textura de agregado en el hormigón */}
            <circle cx="150" cy={baseY - 30} r="5" fill="#6B7280" />
            <circle cx="175" cy={baseY - 45} r="6" fill="#4B5563" />
            <circle cx="135" cy={baseY - 60} r="4" fill="#6B7280" />
            <circle cx="170" cy={baseY - 20} r="7" fill="#6B7280" />
            <circle cx="155" cy={Math.min(baseY - 15, currentConcreteTopY + 25)} r="5" fill="#4B5563" />

            {/* Varilla apisonadora colocada horizontalmente sobre el cono */}
            <rect x="70" y={topY - 6} width="180" height="6" rx="2" fill="#334155" stroke="#0F172A" strokeWidth="1" />
            <text x="70" y={topY - 10} fontSize="8" fill="#475569" fontWeight="bold">
              Varilla en molde (H=30cm)
            </text>

            {/* Cota de medición de asentamiento */}
            <line x1="230" y1={topY} x2="230" y2={currentConcreteTopY} stroke="#DC2626" strokeWidth="2" />
            <polygon points={`227,${topY + 6} 233,${topY + 6} 230,${topY}`} fill="#DC2626" />
            <polygon points={`227,${currentConcreteTopY - 6} 233,${currentConcreteTopY - 6} 230,${currentConcreteTopY}`} fill="#DC2626" />

            <line x1="210" y1={topY} x2="235" y2={topY} stroke="#DC2626" strokeWidth="1" strokeDasharray="2 2" />
            <line x1="180" y1={currentConcreteTopY} x2="235" y2={currentConcreteTopY} stroke="#DC2626" strokeWidth="1" strokeDasharray="2 2" />

            {/* Texto de valor de asentamiento */}
            <text x="240" y={(topY + currentConcreteTopY) / 2 + 4} fontSize="11" fill="#DC2626" fontWeight="bold">
              {asentamientoCm.toFixed(1)} cm
            </text>
            <text x="240" y={(topY + currentConcreteTopY) / 2 + 16} fontSize="8" fill="#64748B">
              ({asentamientoCm * 10} mm)
            </text>

            {/* Regla de graduación lateral */}
            <line x1="38" y1={topY} x2="38" y2={baseY} stroke="#475569" strokeWidth="1.5" />
            {[0, 5, 10, 15, 20, 25, 30].map((tickCm) => {
              const y = topY + tickCm * scale;
              return (
                <g key={tickCm}>
                  <line x1="34" y1={y} x2="42" y2={y} stroke="#475569" strokeWidth="1" />
                  <text x="30" y={y + 3} textAnchor="end" fontSize="8" fill="#64748B">
                    {tickCm}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Panel explicativo y consistencia */}
        <div className="space-y-3">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <span className="text-[11px] uppercase tracking-wider text-slate-500 font-bold block mb-1">
              Consistencia y Aplicación
            </span>
            <p className="text-sm font-semibold text-slate-800">{consistencia}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
              <span className="text-emerald-700 block text-[11px]">Asentamiento en cm</span>
              <span className="text-lg font-bold text-emerald-950">{asentamientoCm.toFixed(1)} cm</span>
            </div>
            <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-100">
              <span className="text-sky-700 block text-[11px]">Asentamiento en mm</span>
              <span className="text-lg font-bold text-sky-950">{(asentamientoCm * 10).toFixed(0)} mm</span>
            </div>
          </div>

          {minCm !== undefined && minCm !== null && maxCm !== undefined && maxCm !== null && (
            <div className="p-2.5 rounded-lg bg-slate-100 text-xs text-slate-700">
              <div className="flex justify-between items-center mb-1">
                <span>Rango Contractual:</span>
                <span className="font-semibold">{minCm.toFixed(1)} - {maxCm.toFixed(1)} cm</span>
              </div>
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden relative">
                {/* Rango permitido resaltado en verde */}
                <div
                  className="absolute top-0 bottom-0 bg-emerald-300 opacity-60"
                  style={{
                    left: `${(minCm / 30) * 100}%`,
                    width: `${((maxCm - minCm) / 30) * 100}%`,
                  }}
                />
                {/* Marcador del valor medido */}
                <div
                  className={`absolute top-0 bottom-0 w-1.5 ${
                    enRango ? 'bg-emerald-600' : 'bg-rose-600'
                  }`}
                  style={{
                    left: `calc(${(slumpClamped / 30) * 100}% - 3px)`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
