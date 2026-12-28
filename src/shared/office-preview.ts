// Read-only content for the native file viewer. The original stays in its Office format.
export type OfficePreview =
  | { kind: 'word'; markdown: string; images: Record<string, string> }
  | { kind: 'slides'; sections: { name: string; text: string }[] }
  | { kind: 'sheets'; sections: { name: string; rows: string[][] }[] };

export function canPreviewOffice(path: string): boolean {
  return /\.(docx|xlsx|pptx)$/i.test(path);
}
