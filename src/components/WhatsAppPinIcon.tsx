import React from 'react';

interface WhatsAppPinIconProps {
  size?: number;
  className?: string;
  slashed?: boolean;
}

/**
 * Clean WhatsApp-style tilted filled pushpin icon used on pinned chat rows and pin actions.
 */
export function WhatsAppPinIcon({ size = 15, className = '', slashed = false }: WhatsAppPinIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16 3.5L20.5 8L19.09 9.41L17.91 8.23L13.65 12.49L14.5 16.5L13.09 17.91L9.55 14.37L5.12 18.8L4 19.92L4.08 18.8L8.51 14.37L4.97 10.83L6.38 9.42L10.39 10.27L14.65 6.01L13.47 4.83L14.88 3.42L16 3.5Z"
        fill="currentColor"
      />
      {slashed && (
        <path
          d="M3.5 3.5L20.5 20.5"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
