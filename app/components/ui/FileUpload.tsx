'use client';

import { useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Upload,
  X,
  File as FileIcon,
  Image,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { cn } from '@/app/lib/utils';
import { Button } from '@/app/components/ui/Button';
import { Badge } from '@/app/components/ui/Badge';

export interface FileUploadProps {
  accept?: string;
  maxFiles?: number;
  maxSizeMB?: number;
  multiple?: boolean;
  onFilesChange: (files: File[]) => void;
  disabled?: boolean;
  error?: string;
  preview?: boolean;
  previews?: string[];
  onPreviewRemove?: (index: number) => void;
  className?: string;
  label?: string;
  description?: string;
}

export function FileUpload({
  accept = '*/*',
  maxFiles = 1,
  maxSizeMB = 10,
  multiple = false,
  onFilesChange,
  disabled = false,
  error,
  preview = false,
  previews = [],
  onPreviewRemove,
  className,
  label,
  description,
}: FileUploadProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const maxSizeBytes = maxSizeMB * 1024 * 1024;

  const validateFile = useCallback((file: File, index: number): string | null => {
    if (file.size > maxSizeBytes) {
      return `Ukuran file melebihi ${maxSizeMB}MB`;
    }
    if (accept !== '*/*') {
      const acceptedTypes = accept.split(',').map(t => t.trim());
      const isValidType = acceptedTypes.some(type => {
        if (type.startsWith('.')) {
          return file.name.toLowerCase().endsWith(type.toLowerCase());
        }
        return file.type.match(type.replace('*', '.*'));
      });
      if (!isValidType) {
        return `Tipe file tidak didukung. Format: ${accept}`;
      }
    }
    return null;
  }, [accept, maxSizeBytes, maxSizeMB]);

  const handleFilesChange = useCallback((newFiles: FileList | File[]) => {
    const fileArray = Array.from(newFiles);
    const newErrors: Record<number, string> = {};
    const validFiles: File[] = [];

    fileArray.forEach((file, i) => {
      const err = validateFile(file, i);
      if (err) {
        newErrors[files.length + i] = err;
      } else {
        validFiles.push(file);
      }
    });

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
    }

    const updatedFiles = [...files, ...validFiles].slice(0, maxFiles);
    setFiles(updatedFiles);
    onFilesChange(updatedFiles);
  }, [files, maxFiles, onFilesChange, validateFile]);

  const removeFile = useCallback((index: number) => {
    const updatedFiles = files.filter((_, i) => i !== index);
    setFiles(updatedFiles);
    setErrors(prev => {
      const newErrors = { ...prev };
      delete newErrors[index];
      const renumbered: Record<number, string> = {};
      Object.entries(newErrors).forEach(([key, value]) => {
        const numKey = parseInt(key);
        renumbered[numKey > index ? numKey - 1 : numKey] = value;
      });
      return renumbered;
    });
    onFilesChange(updatedFiles);
    onPreviewRemove?.(index);
  }, [files, onFilesChange, onPreviewRemove]);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesChange(e.dataTransfer.files);
    }
  }, [handleFilesChange]);

  const handleClick = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFilesChange(e.target.files);
    }
    e.target.value = '';
  }, [handleFilesChange]);

  const displayFiles = previews.length > 0 ? previews : files.map(f => URL.createObjectURL(f));

  return (
    <div className={cn('w-full', className)}>
      {(label || description) && (
        <div className="mb-2">
          {label && (
            <label className="block text-sm font-medium text-text-primary mb-1">
              {label}
              {maxFiles > 1 && <span className="text-text-tertiary font-normal ml-1">(Maks {maxFiles} file)</span>}
            </label>
          )}
          {description && <p className="text-sm text-text-tertiary">{description}</p>}
        </div>
      )}

      <div
        ref={dropzoneRef}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={!disabled ? handleClick : undefined}
        className={cn(
          'relative border-2 border-dashed rounded-xl p-6 text-center transition-all duration-200',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2',
          dragActive
            ? 'border-brand-primary bg-brand-primary/5'
            : disabled
            ? 'border-border-subtle bg-bg-surface cursor-not-allowed opacity-70'
            : 'border-border-subtle bg-bg-elevated hover:border-brand-primary/50 hover:bg-brand-primary/5 cursor-pointer'
        )}
        role="button"
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => !disabled && (e.key === 'Enter' || e.key === ' ') && handleClick()}
        aria-label="Unggah file"
      >
        <input
          type="file"
          ref={inputRef}
          accept={accept}
          multiple={multiple}
          onChange={handleInputChange}
          disabled={disabled}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-hidden="true"
        />

        <div className="flex flex-col items-center gap-3">
          <div className={cn(
            'p-3 rounded-xl flex-shrink-0 transition-colors',
            dragActive ? 'bg-brand-primary/10 text-brand-primary' : 'bg-bg-surface text-text-tertiary'
          )}>
            <Upload className="h-8 w-8 mx-auto" />
          </div>

          <div>
            <p className="font-medium text-text-primary">
              {dragActive ? 'Lepaskan file di sini' : 'Klik atau seret file ke area ini'}
            </p>
            <p className="text-sm text-text-tertiary mt-1">
              Format: {accept} • Maks: {maxSizeMB}MB per file
            </p>
          </div>

          {files.length > 0 && !preview && (
            <div className="w-full max-w-md">
              <p className="text-sm font-medium text-text-secondary mb-2">
                {files.length} file dipilih:
              </p>
              <ul className="space-y-1 max-h-40 overflow-y-auto text-left">
                {files.map((file, index) => (
                  <li key={index} className="flex items-center gap-2 p-2 bg-bg-surface rounded-lg text-sm">
                    <FileIcon className="h-4 w-4 text-text-tertiary flex-shrink-0" />
                    <span className="truncate flex-1">{file.name}</span>
                    <span className="text-text-tertiary flex-shrink-0">
                      {(file.size / 1024).toFixed(1)} KB
                    </span>
                    {errors[index] && (
                      <AlertCircle className="h-4 w-4 text-status-error flex-shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => removeFile(index)}
                      className="p-1 text-text-tertiary hover:text-status-error transition-colors"
                      aria-label={`Hapus ${file.name}`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {preview && displayFiles.length > 0 && (
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          <AnimatePresence>
            {displayFiles.map((previewSrc, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="relative group"
              >
                <div className="aspect-square rounded-lg overflow-hidden bg-bg-surface border border-border-subtle">
                  {previewSrc.startsWith('data:image') || previewSrc.match(/\.(jpg|jpeg|png|gif|webp)$/i) ? (
                    <img
                      src={previewSrc}
                      alt={`Preview ${index + 1}`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-text-tertiary">
                      <FileIcon className="h-8 w-8" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="p-2 bg-bg-elevated rounded-lg text-text-primary hover:bg-bg-hover transition-colors"
                        aria-label="Lihat fullscreen"
                      >
                        <Image className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFile(index)}
                        className="p-2 bg-status-error/90 rounded-lg text-text-inverse hover:bg-status-error transition-colors"
                        aria-label="Hapus file"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
                {errors[index] && (
                  <div className="absolute -bottom-2 -right-2 p-1 bg-status-error rounded-full">
                    <AlertCircle className="h-3 w-3 text-status-error-fg" />
                  </div>
                )}
                {!errors[index] && files[index] && (
                  <div className="absolute -bottom-2 -right-2 p-1 bg-status-success rounded-full">
                    <CheckCircle2 className="h-3 w-3 text-status-success-fg" />
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      {error && (
        <p className="mt-2 text-sm text-status-error flex items-center gap-1" role="alert">
          <AlertCircle className="h-4 w-4" />
          {error}
        </p>
      )}

      {Object.values(errors).length > 0 && (
        <div className="mt-2 space-y-1" role="alert">
          {Object.entries(errors).map(([index, err]) => (
            <p key={index} className="text-sm text-status-error flex items-center gap-1">
              <AlertCircle className="h-4 w-4" />
              {files[parseInt(index)]?.name}: {err}
            </p>
          ))}
        </div>
      )}

      {files.length > 0 && !preview && (
        <div className="mt-3 flex items-center gap-2 text-sm text-text-tertiary">
          <Badge variant="default">{files.length}/{maxFiles} file</Badge>
          {files.length >= maxFiles && (
            <Badge variant="info">Maksimal tercapai</Badge>
          )}
        </div>
      )}
    </div>
  );
}