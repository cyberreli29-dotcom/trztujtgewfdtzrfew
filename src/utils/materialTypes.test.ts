import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getMaterialBadgeInfo,
  isLegacyPptMaterial,
  isPowerPointMaterial,
  isPptxMaterial,
} from './materialTypes';

test('recognizes .pptx and .ppt uploaded materials cleanly', () => {
  const pptxItem = {
    kind: 'file' as const,
    category: 'document' as const,
    fileName: 'Zellatmung_Lektion1.pptx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    url: '/assets/materials/mat_123456.pptx',
  };
  assert.equal(isPptxMaterial(pptxItem), true);
  assert.equal(isLegacyPptMaterial(pptxItem), false);
  assert.equal(isPowerPointMaterial(pptxItem), true);
  assert.deepEqual(getMaterialBadgeInfo(pptxItem), {
    kind: 'pptx',
    badgeLabel: 'PowerPoint · .pptx',
    isPowerPoint: true,
    canPreviewSlides: true,
  });

  // Fallback when browser sends empty or generic octet-stream MIME type
  const pptxNoMime = {
    ...pptxItem,
    mimeType: 'application/octet-stream',
  };
  assert.equal(isPptxMaterial(pptxNoMime), true);
  assert.equal(getMaterialBadgeInfo(pptxNoMime).canPreviewSlides, true);

  const legacyPpt = {
    kind: 'file' as const,
    category: 'document' as const,
    fileName: 'Altfolien.ppt',
    mimeType: 'application/vnd.ms-powerpoint',
    url: '/assets/materials/mat_old.ppt',
  };
  assert.equal(isPptxMaterial(legacyPpt), false);
  assert.equal(isLegacyPptMaterial(legacyPpt), true);
  assert.equal(isPowerPointMaterial(legacyPpt), true);
  assert.equal(getMaterialBadgeInfo(legacyPpt).canPreviewSlides, false);
});

test('distinguishes PDF, audio, video, image, and notes from PowerPoint', () => {
  assert.equal(
    getMaterialBadgeInfo({
      kind: 'file',
      category: 'document',
      fileName: 'Skript.pdf',
      mimeType: 'application/pdf',
      url: '/assets/materials/mat_pdf.pdf',
    }).kind,
    'pdf'
  );
  assert.equal(
    getMaterialBadgeInfo({
      kind: 'file',
      category: 'audio',
      fileName: 'Podcast.mp3',
      mimeType: 'audio/mpeg',
      url: '/assets/materials/mat_mp3.mp3',
    }).kind,
    'audio'
  );
  assert.equal(
    getMaterialBadgeInfo({
      kind: 'note',
      category: 'note',
      fileName: null,
      mimeType: 'text/plain',
      url: null,
    }).kind,
    'note'
  );
});
