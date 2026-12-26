import React from 'react';
import {
  FileText,
  FileSpreadsheet,
  FileArchive,
  FileCode,
  FileAudio,
  File,
  Presentation,
} from 'lucide-react';

interface FileTypeDisplayProps {
  fileName?: string;
  contentType?: string;
  fileSize?: number;
}

const getFileVisualMeta = (fileName = '', contentType = '') => {
  const lowerName = fileName.toLowerCase();
  const lowerMime = contentType.toLowerCase();
  const extMatch = lowerName.match(/\.([a-z0-9]{1,8})$/i);
  const ext = extMatch ? extMatch[1].toUpperCase() : '';

  if (lowerMime.includes('pdf') || ext === 'PDF') {
    return {
      Icon: FileText,
      label: 'PDF',
      colorClass: 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400',
    };
  }
  if (
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    lowerMime.includes('csv') ||
    ['XLS', 'XLSX', 'CSV', 'ODS'].includes(ext)
  ) {
    return {
      Icon: FileSpreadsheet,
      label: ext || 'Sheet',
      colorClass: 'bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400',
    };
  }
  if (
    lowerMime.includes('presentation') ||
    lowerMime.includes('powerpoint') ||
    ['PPT', 'PPTX', 'KEY', 'ODP'].includes(ext)
  ) {
    return {
      Icon: Presentation,
      label: ext || 'Slides',
      colorClass: 'bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400',
    };
  }
  if (
    lowerMime.includes('zip') ||
    lowerMime.includes('archive') ||
    lowerMime.includes('compressed') ||
    ['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext)
  ) {
    return {
      Icon: FileArchive,
      label: ext || 'Archive',
      colorClass: 'bg-violet-500/12 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400',
    };
  }
  if (
    lowerMime.includes('json') ||
    lowerMime.includes('javascript') ||
    lowerMime.includes('xml') ||
    ['JS', 'TS', 'TSX', 'JSX', 'JSON', 'XML', 'HTML', 'CSS', 'PY', 'CS', 'JAVA', 'SQL'].includes(ext)
  ) {
    return {
      Icon: FileCode,
      label: ext || 'Code',
      colorClass: 'bg-sky-500/12 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400',
    };
  }
  if (lowerMime.includes('audio') || ['MP3', 'WAV', 'OGG', 'M4A', 'AAC', 'FLAC', 'OPUS'].includes(ext)) {
    return {
      Icon: FileAudio,
      label: ext || 'Audio',
      colorClass: 'bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400',
    };
  }
  if (lowerMime.includes('word') || lowerMime.includes('text') || ['DOC', 'DOCX', 'TXT', 'RTF', 'MD'].includes(ext)) {
    return {
      Icon: FileText,
      label: ext || 'Document',
      colorClass: 'bg-blue-500/12 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400',
    };
  }
  return {
    Icon: File,
    label: ext || 'File',
    colorClass: 'bg-zinc-500/12 text-zinc-700 dark:bg-zinc-500/25 dark:text-zinc-200',
  };
};

const formatFileSize = (bytes?: number) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

export function FileTypeDisplay({ fileName = 'File', contentType, fileSize }: FileTypeDisplayProps) {
  const { Icon, label, colorClass } = getFileVisualMeta(fileName, contentType);
  const sizeText = formatFileSize(fileSize);

  return (
    <div className="flex flex-col items-center justify-center gap-4 px-8 max-w-sm text-center select-none">
      <div className={`w-28 h-28 rounded-3xl flex items-center justify-center shadow-sm ${colorClass}`}>
        <Icon size={54} strokeWidth={1.6} />
      </div>
      <div className="flex flex-col items-center gap-1 min-w-0 max-w-full">
        <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100 break-words leading-snug max-w-[280px]">
          {fileName}
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          {sizeText ? `${sizeText} · ${label}` : label}
        </p>
      </div>
    </div>
  );
}
