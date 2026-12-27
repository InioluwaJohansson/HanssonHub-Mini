import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FileText, Camera, Image as ImageIcon, Headphones } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface WhatsAppAttachmentSheetProps {
  open: boolean;
  onClose: () => void;
  onSelectDocument: () => void;
  onSelectCamera: () => void;
  onSelectGallery: () => void;
  onSelectAudio: () => void;
}

const ITEMS = [
  {
    id: 'document',
    label: 'Document',
    icon: FileText,
    bg: 'bg-indigo-500',
  },
  {
    id: 'camera',
    label: 'Camera',
    icon: Camera,
    bg: 'bg-rose-500',
  },
  {
    id: 'gallery',
    label: 'Gallery',
    icon: ImageIcon,
    bg: 'bg-purple-500',
  },
  {
    id: 'audio',
    label: 'Audio',
    icon: Headphones,
    bg: 'bg-orange-500',
  },
] as const;

export function WhatsAppAttachmentSheet({
  open,
  onClose,
  onSelectDocument,
  onSelectCamera,
  onSelectGallery,
  onSelectAudio,
}: WhatsAppAttachmentSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose]);

  const handleAction = (id: (typeof ITEMS)[number]['id']) => {
    triggerHaptic('light');
    onClose();
    if (id === 'document') onSelectDocument();
    else if (id === 'camera') onSelectCamera();
    else if (id === 'gallery') onSelectGallery();
    else if (id === 'audio') onSelectAudio();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={sheetRef}
          initial={{ opacity: 0, y: 14, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.95 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="absolute left-2.5 right-2.5 bottom-full mb-2.5 z-[60] max-w-[360px] bg-white dark:bg-[#233138] rounded-3xl shadow-2xl border border-black/8 dark:border-white/10 p-5"
        >
          <div className="grid grid-cols-4 gap-3">
            {ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleAction(item.id)}
                  className="flex flex-col items-center gap-2 group cursor-pointer active:scale-95 transition-transform"
                >
                  <div
                    className={`w-13 h-13 rounded-full ${item.bg} text-white flex items-center justify-center shadow-md group-hover:brightness-110 transition-all`}
                  >
                    <Icon size={22} strokeWidth={2} />
                  </div>
                  <span className="text-[11px] font-medium text-[#54656F] dark:text-[#D1D7DB] leading-none">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
