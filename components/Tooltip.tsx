import React from 'react';

interface TooltipProps {
  text: string;
  children: React.ReactNode;
}

export const Tooltip: React.FC<TooltipProps> = ({ text, children }) => {
  return (
    <div className="group/tooltip relative flex items-center justify-center">
      {children}
      {/* Positioned at bottom (top-full), aligned left (left-0) to avoid left-edge clipping, with high z-index */}
      <div className="absolute top-full left-0 mt-2 hidden group-hover/tooltip:block w-max px-2 py-1 bg-slate-800 text-white text-xs rounded shadow-xl border border-slate-700 z-[100] whitespace-nowrap pointer-events-none">
        {text}
      </div>
    </div>
  );
};