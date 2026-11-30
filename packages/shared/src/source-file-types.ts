export const SOURCE_FILE_TYPES = {
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".md": "text/markdown",
  ".txt": "text/plain",
} as const;

export type SourceFileExtension = keyof typeof SOURCE_FILE_TYPES;
export type SourceMimeType = (typeof SOURCE_FILE_TYPES)[SourceFileExtension];
export const SOURCE_FILE_EXTENSIONS = Object.keys(
  SOURCE_FILE_TYPES,
) as SourceFileExtension[];
