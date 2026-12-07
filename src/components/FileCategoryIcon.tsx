import React from 'react';
import {
  FileText,
  FileSpreadsheet,
  Presentation,
  FileImage,
  FileVideo,
  FileAudio,
  FileArchive,
  FileCode2,
  File,
} from 'lucide-react';
import { FileCategory } from '../types/studentVault';

interface FileCategoryIconProps {
  category: FileCategory;
  size?: 'sm' | 'md' | 'lg';
}

export const FileCategoryIcon: React.FC<FileCategoryIconProps> = ({
  category,
  size = 'md',
}) => {
  const boxClass =
    size === 'lg'
      ? 'w-14 h-14 rounded-xl'
      : size === 'sm'
      ? 'w-9 h-9 rounded-lg'
      : 'w-11 h-11 rounded-lg';

  const iconClass =
    size === 'lg' ? 'w-7 h-7' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';

  const styleMap: Record<FileCategory, string> = {
    pdf: 'bg-red-50 text-red-700 border-red-200',
    word: 'bg-blue-50 text-blue-700 border-blue-200',
    excel: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    powerpoint: 'bg-orange-50 text-orange-700 border-orange-200',
    text: 'bg-slate-100 text-slate-700 border-slate-200',
    image: 'bg-sky-50 text-sky-700 border-sky-200',
    video: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    audio: 'bg-amber-50 text-amber-700 border-amber-200',
    archive: 'bg-stone-100 text-stone-700 border-stone-300',
    other: 'bg-slate-100 text-slate-600 border-slate-200',
  };

  const renderIcon = () => {
    switch (category) {
      case 'pdf':
      case 'word':
        return <FileText className={iconClass} />;
      case 'excel':
        return <FileSpreadsheet className={iconClass} />;
      case 'powerpoint':
        return <Presentation className={iconClass} />;
      case 'text':
        return <FileCode2 className={iconClass} />;
      case 'image':
        return <FileImage className={iconClass} />;
      case 'video':
        return <FileVideo className={iconClass} />;
      case 'audio':
        return <FileAudio className={iconClass} />;
      case 'archive':
        return <FileArchive className={iconClass} />;
      default:
        return <File className={iconClass} />;
    }
  };

  return (
    <div
      className={`${boxClass} border flex items-center justify-center shrink-0 ${styleMap[category]}`}
      aria-hidden="true"
    >
      {renderIcon()}
    </div>
  );
};
