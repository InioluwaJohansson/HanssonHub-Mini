import React from 'react';

interface ShieldHLogoProps {
  size?: number;
  className?: string;
  withBackground?: boolean;
}

export default function ShieldHLogo({ 
  size = 32, 
  className = '',
  withBackground = false 
}: ShieldHLogoProps) {
  const content = (
    <svg 
      width={size} 
      height={size} 
      viewBox="0 0 512 512" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="H Logo"
    >
      {/* Letter H in Pure White */}
      <path 
        d="M 140 96 V 416 M 372 96 V 416 M 140 256 H 372" 
        stroke="#ffffff" 
        strokeWidth="68" 
        strokeLinecap="square"
      />
    </svg>
  );

  if (withBackground) {
    return (
      <div 
        className="bg-black rounded-xl p-1.5 flex items-center justify-center border border-zinc-800 shadow-sm"
        style={{ width: size + 12, height: size + 12 }}
      >
        {content}
      </div>
    );
  }

  return content;
}
