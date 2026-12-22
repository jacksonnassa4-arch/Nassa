import React from 'react';
import { AlertTriangle, PhoneCall, X } from 'lucide-react';

interface UnitReminderBannerProps {
  message: string | null;
  onClose: () => void;
}

export const UnitReminderBanner: React.FC<UnitReminderBannerProps> = ({ message, onClose }) => {
  if (!message) return null;

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-11/12 max-w-xl animate-in slide-in-from-top duration-300">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-amber-600 to-amber-700 p-4 text-white shadow-2xl ring-2 ring-amber-400">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20">
            <AlertTriangle className="h-6 w-6 text-amber-100" />
          </div>
          <div>
            <h4 className="font-bold text-sm tracking-wide uppercase text-amber-200">
              Kikumbusho cha Malipo ya Units
            </h4>
            <p className="text-sm font-medium text-white mt-0.5 leading-snug">
              {message}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="tel:0748275080"
            className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-amber-800 shadow hover:bg-amber-50 active:scale-95 transition"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            Piga Simu
          </a>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-amber-200 hover:bg-white/20 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
