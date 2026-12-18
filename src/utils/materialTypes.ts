import type { AdminMaterialItem } from './adminMaterialsStore';

export type MaterialVisualKind =
  | 'pptx'
  | 'ppt'
  | 'pdf'
  | 'audio'
  | 'video'
  | 'image'
  | 'note'
  | 'document';

export interface MaterialBadgeInfo {
  kind: MaterialVisualKind;
  badgeLabel: string;
  isPowerPoint: boolean;
  canPreviewSlides: boolean;
}

const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const PPT_MIME = 'application/vnd.ms-powerpoint';

function normalizedExt(fileName: string | null | undefined): string {
  const clean = (fileName || '').trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  return dotIdx >= 0 ? clean.slice(dotIdx) : '';
}

export function isPptxMaterial(
  item: Pick<AdminMaterialItem, 'kind' | 'fileName' | 'mimeType' | 'url'>
): boolean {
  if (item.kind !== 'file' || !item.url) return false;
  const ext = normalizedExt(item.fileName) || normalizedExt(item.url);
  if (ext === '.pptx') return true;
  return (item.mimeType || '').split(';')[0].trim().toLowerCase() === PPTX_MIME;
}

export function isLegacyPptMaterial(
  item: Pick<AdminMaterialItem, 'kind' | 'fileName' | 'mimeType' | 'url'>
): boolean {
  if (item.kind !== 'file') return false;
  const ext = normalizedExt(item.fileName) || normalizedExt(item.url);
  if (ext === '.ppt') return true;
  return (item.mimeType || '').split(';')[0].trim().toLowerCase() === PPT_MIME;
}

export function isPowerPointMaterial(
  item: Pick<AdminMaterialItem, 'kind' | 'fileName' | 'mimeType' | 'url'>
): boolean {
  return isPptxMaterial(item) || isLegacyPptMaterial(item);
}

export function getMaterialBadgeInfo(
  item: Pick<AdminMaterialItem, 'kind' | 'category' | 'fileName' | 'mimeType' | 'url'>
): MaterialBadgeInfo {
  if (isPptxMaterial(item)) {
    return {
      kind: 'pptx',
      badgeLabel: 'PowerPoint · .pptx',
      isPowerPoint: true,
      canPreviewSlides: Boolean(item.url),
    };
  }
  if (isLegacyPptMaterial(item)) {
    return {
      kind: 'ppt',
      badgeLabel: 'PowerPoint · .ppt',
      isPowerPoint: true,
      canPreviewSlides: false,
    };
  }

  const ext = normalizedExt(item.fileName) || normalizedExt(item.url);
  if (ext === '.pdf' || (item.mimeType || '').toLowerCase().includes('pdf')) {
    return {
      kind: 'pdf',
      badgeLabel: 'PDF-Dokument',
      isPowerPoint: false,
      canPreviewSlides: false,
    };
  }

  if (item.category === 'audio') {
    return {
      kind: 'audio',
      badgeLabel: 'Audio / MP3',
      isPowerPoint: false,
      canPreviewSlides: false,
    };
  }
  if (item.category === 'video') {
    return {
      kind: 'video',
      badgeLabel: 'Video',
      isPowerPoint: false,
      canPreviewSlides: false,
    };
  }
  if (item.category === 'image') {
    return {
      kind: 'image',
      badgeLabel: 'Bild',
      isPowerPoint: false,
      canPreviewSlides: false,
    };
  }
  if (item.category === 'note' || item.kind === 'note') {
    return {
      kind: 'note',
      badgeLabel: 'Hinweis / Link',
      isPowerPoint: false,
      canPreviewSlides: false,
    };
  }

  return {
    kind: 'document',
    badgeLabel: ext ? `Datei (${ext.slice(1).toUpperCase()})` : 'Unterlage',
    isPowerPoint: false,
    canPreviewSlides: false,
  };
}
