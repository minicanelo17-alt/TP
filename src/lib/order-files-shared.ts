/** Client-safe limits for deal-chat attachments (mirrors the server checks in order-chat.ts). */
export const FILE_EXTENSIONS = ["pdf", "doc", "docx", "xls", "xlsx", "odt", "ods", "rtf", "jpg", "jpeg", "png"] as const;
export const FILE_ACCEPT = FILE_EXTENSIONS.map((ext) => `.${ext}`).join(",");
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 5;

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`;
}

/** Validate a picked file list in the browser before upload; returns an error message or null. */
export function checkPickedFiles(files: File[]) {
  if (files.length > MAX_FILES_PER_MESSAGE) return `Можно приложить не больше ${MAX_FILES_PER_MESSAGE} файлов за раз.`;
  for (const file of files) {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!(FILE_EXTENSIONS as readonly string[]).includes(ext)) return `«${file.name}»: допустимы PDF, Word, Excel, ODT/ODS, RTF, JPG и PNG.`;
    if (file.size > MAX_FILE_BYTES) return `«${file.name}» больше 10 МБ.`;
  }
  return null;
}
