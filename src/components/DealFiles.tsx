"use client";

import { useRef } from "react";
import { Download, FileImage, FileSpreadsheet, FileText, Paperclip, X } from "lucide-react";
import { FILE_ACCEPT, MAX_FILES_PER_MESSAGE, checkPickedFiles, fileSize } from "@/lib/order-files-shared";

export type DealAttachment = { id: string; fileName: string; mimeType: string; sizeBytes: number; url: string };

function FileIcon({ name }: { name: string }) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg" || ext === "png") return <FileImage size={15} />;
  if (ext === "xls" || ext === "xlsx" || ext === "ods") return <FileSpreadsheet size={15} />;
  return <FileText size={15} />;
}

/** Download chips for files attached to a chat message. */
export function AttachmentList({ files }: { files: DealAttachment[] }) {
  if (!files.length) return null;
  return (
    <div className="deal-files">
      {files.map((file) => (
        <a key={file.id} href={file.url} className="deal-file" download={file.fileName} title={`Скачать ${file.fileName}`}>
          <FileIcon name={file.fileName} />
          <span>{file.fileName}</span>
          <small>{fileSize(file.sizeBytes)}</small>
          <Download size={13} />
        </a>
      ))}
    </div>
  );
}

/** Attach button with the picked file list; validates type and size before upload. */
export function FilePicker({ files, onChange, onError, disabled, label = "Файл" }: {
  files: File[];
  onChange: (files: File[]) => void;
  onError: (message: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="deal-attach-btn" disabled={disabled || files.length >= MAX_FILES_PER_MESSAGE}
        onClick={() => input.current?.click()} title="PDF, Word, Excel, ODT, RTF, JPG, PNG — до 10 МБ">
        <Paperclip size={15} /> {label}
      </button>
      <input ref={input} type="file" multiple hidden accept={FILE_ACCEPT}
        onChange={(event) => {
          const next = [...files, ...Array.from(event.target.files || [])];
          event.target.value = "";
          const problem = checkPickedFiles(next);
          if (problem) { onError(problem); return; }
          onChange(next);
        }} />
    </>
  );
}

export function PickedFiles({ files, onRemove, disabled }: { files: File[]; onRemove: (index: number) => void; disabled?: boolean }) {
  if (!files.length) return null;
  return (
    <div className="deal-files deal-files-picked">
      {files.map((file, index) => (
        <span key={`${file.name}-${index}`} className="deal-file">
          <FileIcon name={file.name} />
          <span>{file.name}</span>
          <small>{fileSize(file.size)}</small>
          <button type="button" disabled={disabled} onClick={() => onRemove(index)} aria-label={`Убрать ${file.name}`}><X size={13} /></button>
        </span>
      ))}
    </div>
  );
}
