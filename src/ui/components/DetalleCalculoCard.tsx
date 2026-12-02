import React, { useState } from 'react';
import { Copy, Check, Terminal, ChevronDown, ChevronUp } from 'lucide-react';

interface DetalleCalculoCardProps {
  detalleText: string;
  title?: string;
  className?: string;
}

export const DetalleCalculoCard: React.FC<DetalleCalculoCardProps> = ({
  detalleText,
  title = 'DETALLE DEL CÁLCULO',
  className = '',
}) => {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(true);

  const handleCopy = () => {
    navigator.clipboard.writeText(detalleText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={`w-full my-3 rounded-lg border border-slate-200 shadow-sm transition-all duration-200 overflow-hidden ${className}`}
      style={{ backgroundColor: '#F8F9FA' }}
    >
      <div className="px-4 py-3 flex items-center justify-between border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center space-x-2">
          <Terminal className="w-4 h-4 text-slate-700" />
          <span
            className="text-xs font-bold tracking-wider uppercase"
            style={{ color: '#1E293B' }}
          >
            {title}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium">
            SSOT / ASTM
          </span>
        </div>
        <div className="flex items-center space-x-1">
          <button
            onClick={handleCopy}
            className="inline-flex items-center space-x-1 px-2 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded transition-colors"
            title="Copiar desglose al portapapeles"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700 font-medium">Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar</span>
              </>
            )}
          </button>
          <button
            onClick={() => setExpanded(!expanded)}
            className="p-1 text-slate-500 hover:text-slate-800 rounded hover:bg-slate-200/60"
            title={expanded ? 'Colapsar' : 'Expandir'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4">
          <pre
            className="font-mono text-xs leading-relaxed whitespace-pre-wrap overflow-x-auto select-all"
            style={{ color: '#334155' }}
          >
            {detalleText}
          </pre>
        </div>
      )}
    </div>
  );
};
