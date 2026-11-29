import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, LucideIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { triggerHaptic } from '../utils/haptics';

export interface StyledSelectOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  icon?: LucideIcon;
  iconClass?: string;
  dotColor?: string;
  tone?: 'default' | 'danger' | 'success' | 'warning';
}

interface StyledSelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: StyledSelectOption<T>[];
  icon?: LucideIcon;
  ariaLabel?: string;
  accentColor?: 'sky' | 'indigo' | 'emerald';
  align?: 'left' | 'right';
  menuTitle?: string;
  className?: string;
}

const ACCENT_STYLES = {
  sky: {
    openRing: 'border-sky-500/70 ring-2 ring-sky-500/15 dark:border-sky-400/70',
    activeItem: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
    activeIconBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
    activeBadge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    checkColor: 'text-sky-600 dark:text-sky-400',
    leadIconActive: 'text-sky-600 dark:text-sky-400',
  },
  indigo: {
    openRing: 'border-indigo-500/70 ring-2 ring-indigo-500/15 dark:border-indigo-400/70',
    activeItem: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
    activeIconBg: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
    activeBadge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    checkColor: 'text-indigo-600 dark:text-indigo-400',
    leadIconActive: 'text-indigo-600 dark:text-indigo-400',
  },
  emerald: {
    openRing: 'border-emerald-500/70 ring-2 ring-emerald-500/15 dark:border-emerald-400/70',
    activeItem: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    activeIconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
    activeBadge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    checkColor: 'text-emerald-600 dark:text-emerald-400',
    leadIconActive: 'text-emerald-600 dark:text-emerald-400',
  },
};

export function StyledSelect<T extends string = string>({
  value,
  onChange,
  options,
  icon: LeadIcon,
  ariaLabel,
  accentColor = 'sky',
  align = 'left',
  menuTitle,
  className = '',
}: StyledSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];
  const accent = ACCENT_STYLES[accentColor];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const SelectedIcon = selectedOption?.icon ?? LeadIcon;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          triggerHaptic('light');
          setOpen((prev) => !prev);
        }}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-white dark:bg-zinc-900 border rounded-xl text-xs font-bold text-zinc-800 dark:text-zinc-100 shadow-sm hover:border-zinc-300 dark:hover:border-zinc-600 transition-all active:scale-[0.98] cursor-pointer ${
          open ? accent.openRing : 'border-zinc-200/90 dark:border-zinc-700/80'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {selectedOption?.dotColor ? (
            <span className={`w-2 h-2 rounded-full shrink-0 ${selectedOption.dotColor}`} />
          ) : SelectedIcon ? (
            <SelectedIcon
              size={14}
              className={`shrink-0 transition-colors ${
                open
                  ? accent.leadIconActive
                  : selectedOption?.iconClass || 'text-zinc-400 dark:text-zinc-400'
              }`}
            />
          ) : null}
          <span
            className={`truncate ${
              selectedOption?.tone === 'danger'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-zinc-800 dark:text-zinc-100'
            }`}
          >
            {selectedOption?.label ?? 'Select'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {selectedOption?.count !== undefined && (
            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
              {selectedOption.count}
            </span>
          )}
          <ChevronDown
            size={14}
            className={`text-zinc-400 transition-transform duration-200 ${
              open ? 'rotate-180 ' + accent.leadIconActive : ''
            }`}
          />
        </div>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className={`absolute top-full mt-1.5 ${
              align === 'right' ? 'right-0' : 'left-0'
            } min-w-full w-max max-w-[260px] bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-700/80 rounded-2xl shadow-[0_16px_40px_-8px_rgba(0,0,0,0.18)] dark:shadow-[0_18px_42px_-8px_rgba(0,0,0,0.65)] z-50 overflow-hidden`}
          >
            {menuTitle && (
              <div className="px-3.5 py-2 border-b border-zinc-100 dark:border-zinc-800 text-[10px] font-black uppercase tracking-widest text-zinc-400">
                {menuTitle}
              </div>
            )}

            <div className="p-1.5 flex flex-col gap-0.5 max-h-72 overflow-y-auto">
              {options.map((option) => {
                const isSelected = option.value === value;
                const OptionIcon = option.icon;

                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      triggerHaptic('selection');
                      onChange(option.value);
                      setOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-3 text-left text-xs font-bold transition-all active:scale-[0.99] cursor-pointer ${
                      isSelected
                        ? accent.activeItem
                        : option.tone === 'danger'
                        ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {OptionIcon ? (
                        <span
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? accent.activeIconBg
                              : option.tone === 'danger'
                              ? 'bg-rose-500/10 text-rose-500'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          <OptionIcon size={13} className={!isSelected && option.iconClass ? option.iconClass : ''} />
                        </span>
                      ) : option.dotColor ? (
                        <span className={`w-2 h-2 rounded-full shrink-0 ml-1 ${option.dotColor}`} />
                      ) : null}

                      <span className="truncate">{option.label}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {option.count !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                            isSelected
                              ? accent.activeBadge
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {option.count}
                        </span>
                      )}
                      {isSelected && <Check size={14} className={accent.checkColor} strokeWidth={2.75} />}
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
