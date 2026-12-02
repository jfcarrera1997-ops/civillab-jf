import React, { useState, useEffect } from 'react';
import { GranulometriaScreen } from './ui/screens/GranulometriaScreen';
import { HumedadScreen } from './ui/screens/HumedadScreen';
import { DosificacionesScreen } from './ui/screens/DosificacionesScreen';
import { ConoAbramsScreen } from './ui/screens/ConoAbramsScreen';
import { CompresionScreen } from './ui/screens/CompresionScreen';
import { TiempoScreen } from './ui/screens/TiempoScreen';
import { RoturasScreen } from './ui/screens/RoturasScreen';
import { AbsorcionScreen } from './ui/screens/AbsorcionScreen';
import { InformesScreen } from './ui/screens/InformesScreen';
import {
  Menu,
  X,
  Check,
  HardHat,
  ChevronRight,
} from 'lucide-react';
import { OfflineIndicator } from './ui/components/OfflineIndicator';
import { App as CapacitorApp } from '@capacitor/app';
import { PhotoStorage } from './core/storage/PhotoStorage';

const ACTIVE_TAB_KEY = 'civillab_active_tab';

export default function App() {
  const [selectedTab, setSelectedTab] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const saved = window.localStorage.getItem(ACTIVE_TAB_KEY);
      if (saved !== null) {
        const parsed = parseInt(saved, 10);
        if (!isNaN(parsed) && parsed >= 0 && parsed <= 8) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return 0;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_TAB_KEY, String(selectedTab));
    } catch {
      // ignore
    }
  }, [selectedTab]);

  useEffect(() => {
    void PhotoStorage.migrarFotosLegacy();

    const emitirVerificacionFecha = () => {
      window.dispatchEvent(new CustomEvent('civillab_date_rollover_check'));
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        emitirVerificacionFecha();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', emitirVerificacionFecha);

    let appStateListener: { remove: () => Promise<void> } | null = null;
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        emitirVerificacionFecha();
      }
    })
      .then((handle) => {
        appStateListener = handle;
      })
      .catch(() => {
        // En entorno Web sin contenedor nativo, visibilitychange y focus cubren la detección
      });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', emitirVerificacionFecha);
      if (appStateListener) {
        void appStateListener.remove();
      }
    };
  }, []);
  const [menuAbierto, setMenuAbierto] = useState<boolean>(false);
  const [dosificacionParaProbetas, setDosificacionParaProbetas] = useState<
    | {
        codigo: string;
        cliente: string;
        fc: string;
        elementos?: string;
        volumenM3?: string;
        tipoGrava?: string;
        ubicacionObra?: string;
        mixer?: string;
      }
    | undefined
  >(undefined);
  const [dosificacionParaEditarId, setDosificacionParaEditarId] = useState<string | null>(null);
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  const handleIrADosificacion = (id?: string) => {
    if (id) {
      setDosificacionParaEditarId(id);
    }
    setSelectedTab(3); // Cambiar a pestaña Dosificación
  };

  // Módulos de CivilLab con orden especificado por el usuario
  const tabs = [
    {
      id: 0,
      label: 'Granulometría',
      norm: 'ASTM C136 / ACI',
    },
    {
      id: 1,
      label: 'Absorción de Agregados',
      norm: 'ASTM C128 / C127',
    },
    {
      id: 2,
      label: 'Humedad',
      norm: 'ASTM D2216',
    },
    {
      id: 3,
      label: 'Dosificación',
      norm: 'ACI 211.1 / Trazabilidad',
    },
    {
      id: 4,
      label: 'Cono de Abrams',
      norm: 'ASTM C143',
    },
    {
      id: 5,
      label: 'Probetas',
      norm: 'ASTM C31 / Moldeo',
    },
    {
      id: 6,
      label: 'Tiempo',
      norm: 'ASTM C31 / Curado y Edades',
    },
    {
      id: 7,
      label: 'Roturas',
      norm: 'ASTM C39 / Resistencia',
    },
    {
      id: 8,
      label: 'Informes',
      norm: 'Consolidado PDF',
    },
  ];

  const currentTab = tabs.find((t) => t.id === selectedTab) ?? tabs[0];

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center justify-start p-0 sm:p-4 md:p-6 font-sans antialiased">
      {/* Contenedor principal de la aplicación CivilLab */}
      <main
        className="w-full max-w-5xl rounded-none sm:rounded-2xl bg-slate-50 border-0 sm:border border-slate-200 shadow-xl overflow-hidden text-slate-900 flex flex-col"
        style={{ minHeight: isStandalone ? '100vh' : '760px' }}
      >
        {/* Barra superior con botón de tres rayitas (Menú Lateral) */}
        <header className="bg-slate-900 text-white px-3 sm:px-6 py-3 flex items-center justify-between border-b border-slate-800 shadow-sm sticky top-0 z-30">
          <div className="flex items-center space-x-3">
            {/* Botón de tres rayitas (estilo Facebook) para abrir el menú lateral */}
            <button
              type="button"
              onClick={() => setMenuAbierto(true)}
              className="p-2 -ml-1 rounded-xl text-slate-200 hover:text-white hover:bg-slate-800 active:bg-slate-700 transition-colors cursor-pointer flex items-center justify-center focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              aria-label="Abrir menú de módulos"
              title="Abrir módulos"
            >
              <Menu className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>

            {/* Nombre del módulo actual seleccionado */}
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight">
                  {currentTab.label}
                </h1>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono font-bold border border-emerald-500/30">
                  {currentTab.norm}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                CivilLab JF • Control de Calidad • Hormiloja
              </p>
            </div>
          </div>
        </header>

        {/* Indicador de conexión offline (inline, nunca flotante) */}
        <OfflineIndicator />

        {/* MENÚ LATERAL (DRAWER TIPO FACEBOOK CON LAS TRES RAYITAS) */}
        {menuAbierto && (
          <div className="fixed inset-0 z-50 flex">
            {/* Fondo oscurecido con click para cerrar */}
            <div
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
              onClick={() => setMenuAbierto(false)}
              aria-hidden="true"
            />

            {/* Panel lateral que se despliega desde la izquierda */}
            <aside
              className="relative w-72 sm:w-80 max-w-[85vw] bg-slate-900 text-white h-full shadow-2xl flex flex-col border-r border-slate-800 z-50 animate-in slide-in-from-left duration-200"
              aria-label="Menú de navegación de módulos"
            >
              {/* Cabecera del menú lateral */}
              <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
                <div className="flex items-center space-x-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center text-white shadow-md">
                    <HardHat className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-white leading-tight">
                      CivilLab JF
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      Control de Calidad • Hormiloja
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setMenuAbierto(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label="Cerrar menú"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Lista limpia de módulos: SOLAMENTE el nombre del módulo para seleccionar */}
              <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
                <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Seleccionar Módulo
                </div>

                {tabs.map((tab) => {
                  const isSelected = selectedTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setSelectedTab(tab.id);
                        setMenuAbierto(false);
                      }}
                      className={`w-full flex items-center justify-between px-4 py-3.5 rounded-xl text-left font-semibold text-base transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40 ring-1 ring-emerald-400'
                          : 'text-slate-200 hover:bg-slate-800 hover:text-white active:bg-slate-700/80'
                      }`}
                    >
                      <span className="truncate">{tab.label}</span>
                      {isSelected ? (
                        <Check className="w-5 h-5 text-white shrink-0 ml-2" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 ml-2" />
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Pie del menú lateral */}
              <div className="p-3 bg-slate-950/40 border-t border-slate-800 text-center">
                <p className="text-[11px] text-slate-400">
                  Control de Calidad en Ingeniería Civil
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* Área de contenido del Módulo Activo - Con toda la pantalla disponible para escribir */}
        <div className="flex-1 overflow-y-auto bg-slate-50">
          {selectedTab === 0 && <GranulometriaScreen />}
          {selectedTab === 1 && <AbsorcionScreen />}
          {selectedTab === 2 && <HumedadScreen />}
          {selectedTab === 3 && (
            <DosificacionesScreen
              dosificacionParaEditarId={dosificacionParaEditarId}
              onIrAProbetas={(codigo, cliente, fc, elementos, volumenM3, tipoGrava, ubicacionObra, mixer) => {
                setDosificacionParaProbetas({
                  codigo,
                  cliente,
                  fc,
                  elementos,
                  volumenM3,
                  tipoGrava,
                  ubicacionObra,
                  mixer,
                });
                setSelectedTab(5); // Cambiar al módulo Probetas (tab 5)
              }}
            />
          )}
          {selectedTab === 4 && (
            <ConoAbramsScreen onIrADosificacion={handleIrADosificacion} />
          )}
          {selectedTab === 5 && (
            <CompresionScreen
              dosificacionInicial={dosificacionParaProbetas}
              onIrADosificacion={handleIrADosificacion}
            />
          )}
          {selectedTab === 6 && <TiempoScreen />}
          {selectedTab === 7 && <RoturasScreen />}
          {selectedTab === 8 && <InformesScreen />}
        </div>
      </main>

      {/* Footer informativo */}
      <footer className="mt-4 text-center text-xs text-slate-500 max-w-xl">
        <p>
          CivilLab JF • Control de Calidad de Hormigón para Hormiloja • Ing. Juan F. Carrera • ASTM D2216, ASTM C136, ASTM C31, ASTM C143 y ACI 318.
        </p>
      </footer>
    </div>
  );
}
