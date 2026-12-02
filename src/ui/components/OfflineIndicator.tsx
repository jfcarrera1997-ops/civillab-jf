import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="w-full bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2 border-b border-amber-500">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Modo sin conexión — CivilLab funcionando con memoria local del dispositivo</span>
    </div>
  );
};
