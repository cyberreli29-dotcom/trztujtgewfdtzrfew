import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FolderUp,
  GraduationCap,
  Headphones,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Link2,
  Loader2,
  Music,
  Network,
  Pen,
  PenTool,
  Plus,
  Presentation,
  ShieldCheck,
  StickyNote,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { SUBJECTS, SUBJECT_MAP } from '../constants/subjects';
import { GAME_ART_ASSETS } from '../game/gameTypes';
import type {
  StudentNoteDoc,
  SubjectId,
  TeacherSubjectId,
  TestItem,
} from '../types';
import {
  type AdminMaterialItem,
  createAdminMaterialNote,
  deleteAdminMaterial,
  uploadAdminMaterialFile,
} from '../utils/adminMaterialsStore';
import { filterNotesBySubject } from '../utils/mitschriftStore';
import {
  filterMaterialsForSubject,
  getHighlightedSubjectIds,
} from '../utils/teacherSubjects';
import { getMaterialBadgeInfo } from '../utils/materialTypes';
import { filterTestsBySubject } from '../utils/validation';
import { MascotAvatar } from './MascotAvatar';
import type { StudioStepId } from './studio/LearningUnitStudio';
import { UploadedPptxViewerModal } from './studio/UploadedPptxViewerModal';

interface TestsViewProps {
  tests: TestItem[];
  loading: boolean;
  isAdmin?: boolean;
  hasCloudAdminAccess?: boolean;
  canViewClassNotes?: boolean;
  ownedTeacherSubjects?: TeacherSubjectId[];
  isGoogleAuthenticated?: boolean;
  teacherEmail?: string;
  ownNotes?: StudentNoteDoc[];
  classNotes?: StudentNoteDoc[];
  notesLoading?: boolean;
  onCreateNote?: (subject: SubjectId) => void;
  onOpenNote?: (note: StudentNoteDoc, readOnly?: boolean) => void;
  onDeleteNote?: (noteId: string) => void;
  onOpenAdminUpload?: () => void;
  onConnectTeacherGoogle?: () => Promise<void>;
  onMaterialsChanged?: () => Promise<void>;
  sharedMaterials?: AdminMaterialItem[];
  onSelectTest: (test: TestItem, initialStep?: StudioStepId) => void;
  onLaunchGame: (unitId?: string, openLeaderboard?: boolean) => void;
}

const TEACHER_DROP_ACCEPT =
  '.mp3,.m4a,.wav,.ogg,.aac,.pdf,.pptx,.ppt,.docx,.png,.jpg,.jpeg,.webp,.mp4,.txt,.md';

const DEFAULT_ANATOMY_HERO_IMAGE = '/src/assets/images/anatomy_bone_hero_1797007995497.jpg';

function hasMediaContent(unit: NonNullable<TestItem['unit']>): boolean {
  return unit.slides.length > 0 || Boolean(unit.audioUrl) || Boolean(unit.videoUrl);
}

function buildQuickTiles(unit: NonNullable<TestItem['unit']>): {
  step: StudioStepId;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] {
  if (!hasMediaContent(unit) || unit.hideMedia) {
    const isOpenSections = unit.practiceTests.some(
      (v) => v.mode === 'open_sections'
    );
    const isThreeColumn = unit.hideFlashcards || unit.flashcardDecks.length === 0;
    const tiles: {
      step: StudioStepId;
      title: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
    }[] = [
      {
        step: 'summary',
        title: isThreeColumn ? 'Lernzettel' : 'Lernzettel & Labore',
        subtitle: unit.quickTileSummarySubtitle || '8 Kapitel · Interaktive Labore',
        icon: BookOpen,
      },
      {
        step: 'mindmap',
        title: isThreeColumn ? 'Mindmap' : 'Interaktive Mindmap',
        subtitle: 'Alle Themenäste vernetzt',
        icon: Network,
      },
    ];
    if (!unit.hideFlashcards && unit.flashcardDecks.length > 0) {
      tiles.push({
        step: 'flashcards',
        title: '3-Level Karten',
        subtitle: 'Grün · Orange · Rot',
        icon: Layers,
      });
    }
    tiles.push({
      step: 'powerpoint',
      title: 'PowerPoint',
      subtitle: `${unit.summarySections.length} Folien · .pptx Export`,
      icon: Presentation,
    });
    tiles.push({
      step: 'practice',
      title: isThreeColumn ? 'Probetests' : 'Probetests & Note',
      subtitle: isOpenSections
        ? 'Rechnungen · Theorie · Beispiele'
        : 'Rechnungen, Theorie & Diagramme',
      icon: ClipboardCheck,
    });
    return tiles;
  }

  return [
    {
      step: 'media',
      title: `Audio & ${unit.slides.length} Folien`,
      subtitle: 'Podcast + PowerPoint 1:1',
      icon: Headphones,
    },
    {
      step: 'powerpoint',
      title: 'PowerPoint & Export',
      subtitle: `${unit.slides.length} Folien · .pptx & PNG`,
      icon: Presentation,
    },
    {
      step: 'summary',
      title: 'Zusammenfassung',
      subtitle: unit.quickTileSummarySubtitle || 'Aufbau, B-K-B & 5 Typen',
      icon: BookOpen,
    },
    {
      step: 'flashcards',
      title: '3-Level Karten',
      subtitle: 'Grün · Orange · Rot',
      icon: Layers,
    },
    {
      step: 'practice',
      title: 'Probetests & Note',
      subtitle: 'Fragen, Bilder & Maskottchen',
      icon: ClipboardCheck,
    },
  ];
}

function formatNoteUpdated(ms?: number): string {
  if (!ms) return 'Gerade eben';
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function TestsView({
  tests,
  loading,
  isAdmin = false,
  hasCloudAdminAccess = false,
  canViewClassNotes = isAdmin,
  ownedTeacherSubjects = [],
  isGoogleAuthenticated = false,
  teacherEmail = '',
  ownNotes = [],
  classNotes = [],
  notesLoading = false,
  onCreateNote,
  onOpenNote,
  onDeleteNote,
  onOpenAdminUpload,
  onConnectTeacherGoogle,
  onMaterialsChanged,
  sharedMaterials = [],
  onSelectTest,
  onLaunchGame,
}: TestsViewProps) {
  const highlightedSubjectIds = useMemo(
    () => getHighlightedSubjectIds(ownedTeacherSubjects),
    [ownedTeacherSubjects]
  );
  const highlightedKey = useMemo(
    () => Array.from(highlightedSubjectIds).join(','),
    [highlightedSubjectIds]
  );
  const autoSelectedKeyRef = useRef<string>('');

  const [selectedSubject, setSelectedSubject] = useState<SubjectId>(() => {
    const firstHighlighted = Array.from(getHighlightedSubjectIds(ownedTeacherSubjects))[0];
    return firstHighlighted || SUBJECTS[0]?.id || 'anatomie';
  });
  const [heroImgFailedById, setHeroImgFailedById] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const dropFileInputRef = useRef<HTMLInputElement | null>(null);
  const pptxFileInputRef = useRef<HTMLInputElement | null>(null);
  const filterStripRef = useRef<HTMLDivElement | null>(null);
  const subjectChipRefs = useRef<Partial<Record<SubjectId, HTMLButtonElement | null>>>({});
  const [dropDragActive, setDropDragActive] = useState(false);
  const [dropUnitId, setDropUnitId] = useState<string>('');
  const [dropMaterialTitle, setDropMaterialTitle] = useState('');
  const [dropBusy, setDropBusy] = useState(false);
  const [dropProgress, setDropProgress] = useState(0);
  const [dropStatusText, setDropStatusText] = useState<string>('');
  const [dropError, setDropError] = useState<string | null>(null);
  const [dropSuccess, setDropSuccess] = useState<string | null>(null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [noteComposerOpen, setNoteComposerOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteDesc, setNoteDesc] = useState('');
  const [noteUrl, setNoteUrl] = useState('');
  const [deletingMaterialId, setDeletingMaterialId] = useState<string | null>(null);
  const [previewPptxItem, setPreviewPptxItem] = useState<AdminMaterialItem | null>(null);

  useEffect(() => {
    if (!highlightedKey) {
      autoSelectedKeyRef.current = '';
      return;
    }
    if (autoSelectedKeyRef.current === highlightedKey) return;
    autoSelectedKeyRef.current = highlightedKey;
    const firstOwned = Array.from(highlightedSubjectIds)[0];
    if (firstOwned && !highlightedSubjectIds.has(selectedSubject)) {
      setSelectedSubject(firstOwned);
    }
  }, [highlightedKey, highlightedSubjectIds, selectedSubject]);

  useEffect(() => {
    const strip = filterStripRef.current;
    const activeChip = subjectChipRefs.current[selectedSubject];
    if (!strip || !activeChip) return;
    if (strip.scrollWidth <= strip.clientWidth + 2) return;
    const targetLeft = Math.max(
      0,
      activeChip.offsetLeft - strip.clientWidth / 2 + activeChip.clientWidth / 2
    );
    if (typeof strip.scrollTo === 'function') {
      strip.scrollTo({ left: targetLeft, behavior: 'smooth' });
    } else {
      strip.scrollLeft = targetLeft;
    }
  }, [selectedSubject, highlightedKey]);

  useEffect(() => {
    setDropUnitId('');
    setDropMaterialTitle('');
    setDropError(null);
    setDropSuccess(null);
    setDropDragActive(false);
    setNoteComposerOpen(false);
  }, [selectedSubject]);

  const activeSubjectMeta = SUBJECT_MAP[selectedSubject] || SUBJECTS[0];
  const isFullAdmin = Boolean(hasCloudAdminAccess);
  const isOwnedSubject = highlightedSubjectIds.has(selectedSubject);
  const canDropInSubject = isOwnedSubject;
  const canManageSubjectMaterials = isFullAdmin || isOwnedSubject;
  const firstOwnedSubjectId = useMemo(
    () => Array.from(highlightedSubjectIds)[0] || null,
    [highlightedSubjectIds]
  );
  const ownedSubjectLabels = useMemo(
    () =>
      Array.from(highlightedSubjectIds)
        .map((id) => SUBJECT_MAP[id]?.label || id)
        .join(', '),
    [highlightedSubjectIds]
  );

  const filteredTests = useMemo(
    () => filterTestsBySubject(tests, selectedSubject),
    [tests, selectedSubject]
  );

  const subjectUnits = useMemo(
    () => filteredTests.filter((t) => Boolean(t.unit)),
    [filteredTests]
  );

  const subjectOwnNotes = useMemo(
    () => filterNotesBySubject(ownNotes, selectedSubject),
    [ownNotes, selectedSubject]
  );

  const subjectClassNotes = useMemo(
    () => (canViewClassNotes ? filterNotesBySubject(classNotes, selectedSubject) : []),
    [canViewClassNotes, classNotes, selectedSubject]
  );

  const { subjectItems: subjectMaterials, generalItems: generalMaterials } = useMemo(
    () => filterMaterialsForSubject(sharedMaterials, selectedSubject, tests),
    [sharedMaterials, selectedSubject, tests]
  );

  const handleUploadDroppedFiles = async (rawFiles: FileList | File[]) => {
    const files = Array.from(rawFiles || []);
    if (files.length === 0 || !canDropInSubject) return;
    setDropError(null);
    setDropSuccess(null);
    setDropBusy(true);
    setDropProgress(0);

    let uploadedCount = 0;
    const customTitle = dropMaterialTitle.trim();
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const baseName = file.name.replace(/\.[^/.]+$/, '').trim() || file.name;
        const resolvedTitle =
          customTitle && files.length === 1
            ? customTitle
            : customTitle
            ? `${customTitle} (${i + 1})`
            : baseName;
        setDropStatusText(
          `${i + 1}/${files.length}: ${file.name} wird hochgeladen...`
        );
        await uploadAdminMaterialFile(
          {
            file,
            title: resolvedTitle.slice(0, 120),
            description: '',
            subject: selectedSubject,
            unitId: dropUnitId || null,
            visibility: 'public',
          },
          (pct) => {
            const overall = Math.round(((i + pct / 100) / files.length) * 100);
            setDropProgress(overall);
          }
        );
        uploadedCount += 1;
      }

      setDropMaterialTitle('');
      setDropSuccess(
        uploadedCount === 1
          ? `„${customTitle || files[0].name}“ wurde direkt in ${activeSubjectMeta?.label || selectedSubject} hochgeladen und für deine Klasse freigeschaltet.`
          : `${uploadedCount} Dateien wurden direkt in ${activeSubjectMeta?.label || selectedSubject} hochgeladen.`
      );
      await onMaterialsChanged?.();
    } catch (err) {
      setDropError(
        err instanceof Error
          ? err.message
          : 'Datei konnte nicht in dein Fach hochgeladen werden.'
      );
      if (uploadedCount > 0) {
        await onMaterialsChanged?.();
      }
    } finally {
      setDropBusy(false);
      setDropStatusText('');
      setDropProgress(0);
    }
  };

  const handleDropZoneDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDropDragActive(false);
    if (!canDropInSubject || dropBusy) return;
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void handleUploadDroppedFiles(e.dataTransfer.files);
    }
  };

  const handleCreateQuickTeacherNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canDropInSubject || dropBusy) return;
    setDropError(null);
    setDropSuccess(null);
    if (!noteTitle.trim()) {
      setDropError('Bitte gib einen Titel für deinen Hinweis oder Link ein.');
      return;
    }
    if (!noteDesc.trim() && !noteUrl.trim()) {
      setDropError('Bitte füge einen Link oder eine kurze Beschreibung hinzu.');
      return;
    }
    setDropBusy(true);
    try {
      await createAdminMaterialNote({
        title: noteTitle.trim(),
        description: noteDesc.trim(),
        externalUrl: noteUrl.trim(),
        subject: selectedSubject,
        unitId: dropUnitId || null,
        visibility: 'public',
      });
      setNoteTitle('');
      setNoteDesc('');
      setNoteUrl('');
      setNoteComposerOpen(false);
      setDropSuccess(
        `Hinweis/Link für ${activeSubjectMeta?.label || selectedSubject} veröffentlicht.`
      );
      await onMaterialsChanged?.();
    } catch (err) {
      setDropError(
        err instanceof Error ? err.message : 'Eintrag konnte nicht gespeichert werden.'
      );
    } finally {
      setDropBusy(false);
    }
  };

  const handleDeleteSharedMaterial = async (id: string) => {
    setDeletingMaterialId(id);
    try {
      await deleteAdminMaterial(id);
      await onMaterialsChanged?.();
    } catch (err) {
      setDropError(
        err instanceof Error ? err.message : 'Material konnte nicht gelöscht werden.'
      );
    } finally {
      setDeletingMaterialId(null);
    }
  };

  const handleConnectGoogleClick = async () => {
    if (!onConnectTeacherGoogle) return;
    setConnectingGoogle(true);
    setDropError(null);
    try {
      await onConnectTeacherGoogle();
    } catch (err) {
      setDropError(
        err instanceof Error
          ? err.message
          : 'Google-Konto konnte nicht verbunden werden.'
      );
    } finally {
      setConnectingGoogle(false);
    }
  };

  return (
    <section aria-label="Tests und Lernmaterial" className="space-y-5 sm:space-y-6">
      <div className="bg-gradient-to-br from-[#0b2545] via-[#0d9488] to-[#16a34a] text-white p-5 sm:p-7 rounded-2xl sm:rounded-3xl shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <p className="text-xs font-semibold text-emerald-200">
              Klasse 3BT1 · Prüfungsvorbereitung
            </p>
            {ownedSubjectLabels && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white/15 border border-emerald-300/60 text-[11px] font-bold text-emerald-100">
                <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />
                <span>Dein Fach leuchtet: {ownedSubjectLabels}</span>
              </span>
            )}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold mb-1.5 text-balance">
            Tests &amp; Interaktive Lernstudios
          </h2>
          <p className="text-xs sm:text-sm text-white/90 max-w-2xl leading-relaxed">
            Wähle ein Fach oder starte direkt eine Lerneinheit mit PowerPoint-Folien,
            Audio-Podcast, Mindmap, 3-Level-Karteikarten und Probetests.
          </p>
        </div>

        {(isFullAdmin || isOwnedSubject) && onOpenAdminUpload && (
          <button
            type="button"
            onClick={onOpenAdminUpload}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-white hover:bg-emerald-50 text-[#0b2545] text-xs sm:text-sm font-bold shadow-sm cursor-pointer shrink-0 self-start sm:self-center transition-colors"
          >
            <Upload className="w-4 h-4 text-[#0d9488]" />
            <span>
              {isFullAdmin
                ? 'MP3 & Material hochladen'
                : `Unterlagen · ${activeSubjectMeta?.label || ''}`}
            </span>
          </button>
        )}
      </div>

      {/* Fachauswahl — eigenes Lehrerfach leuchtet direkt auf */}
      <div
        ref={filterStripRef}
        id="test-filters"
        className="flex sm:flex-wrap gap-2.5 overflow-x-auto sm:overflow-visible no-scrollbar -mx-3.5 px-4 scroll-px-4 sm:mx-0 sm:px-0 py-3 sm:py-2"
        role="group"
        aria-label="Fach auswählen"
      >
        {SUBJECTS.map((subj) => {
          const isSelected = selectedSubject === subj.id;
          const isTeacherOwned = highlightedSubjectIds.has(subj.id);
          const noteCount = ownNotes.filter((n) => n.subject === subj.id).length;
          return (
            <button
              key={subj.id}
              ref={(el) => {
                subjectChipRefs.current[subj.id] = el;
              }}
              type="button"
              data-teacher-owned={isTeacherOwned ? 'true' : 'false'}
              onClick={() => {
                setConfirmDeleteId(null);
                setSelectedSubject(subj.id);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition-transform duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                isTeacherOwned
                  ? isSelected
                    ? 'bg-gradient-to-r from-[#0b2545] via-[#0f766e] to-[#10b981] text-white teacher-subject-glow'
                    : 'bg-emerald-50 text-[#064e3b] teacher-subject-glow hover:bg-emerald-100'
                  : isSelected
                  ? 'bg-[#0b2545] text-white border-transparent shadow-xs'
                  : 'bg-white text-slate-700 border-[#d8e6df] hover:text-[#0b2545]'
              }`}
            >
              {isTeacherOwned && (
                <GraduationCap
                  className={`w-4 h-4 shrink-0 ${
                    isSelected ? 'text-amber-300' : 'text-[#0d9488]'
                  }`}
                />
              )}
              <span>{subj.label}</span>
              {isTeacherOwned && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide ${
                    isSelected
                      ? 'bg-amber-300/25 text-amber-200 border border-amber-200/40'
                      : 'bg-emerald-600/20 text-[#065f46]'
                  }`}
                >
                  Dein Fach
                </span>
              )}
              {noteCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    isSelected
                      ? 'bg-emerald-400/25 text-emerald-200'
                      : 'bg-emerald-50 text-[#0d9488]'
                  }`}
                >
                  {noteCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Lehrer-Fach-Dropzone (nur im eigenen leuchtenden Fach sichtbar & benutzbar) */}
      {isOwnedSubject ? (
        <section
          id="teacher-subject-dropzone"
          aria-label={`Unterlagen für ${activeSubjectMeta?.label || selectedSubject} hinzufügen`}
          className="rounded-3xl border-2 border-emerald-400 bg-gradient-to-br from-emerald-50/95 via-white to-teal-50/80 p-5 sm:p-6 shadow-sm teacher-subject-glow space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0b2545] to-[#0d9488] text-white flex items-center justify-center shrink-0 shadow-xs">
                <FolderUp className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-100 text-[#0f766e] text-[11px] font-extrabold uppercase tracking-wide">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Dein Fach · {activeSubjectMeta?.label || selectedSubject}
                  </span>
                  {isGoogleAuthenticated && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[11px] font-semibold text-slate-600">
                      Google verbunden
                    </span>
                  )}
                  {teacherEmail && (
                    <span className="text-xs font-medium text-slate-500">
                      {teacherEmail}
                    </span>
                  )}
                </div>
                <h3 className="font-display text-lg sm:text-xl font-bold text-[#0b2545] mt-1">
                  Unterlagen für {activeSubjectMeta?.label || selectedSubject} hinzufügen
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Ziehe PDF, PowerPoint, Arbeitsblätter, Bilder, Videos oder Audios direkt
                  hierher — sie erscheinen sofort für deine Klasse in diesem Fach.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap self-start sm:self-center">
              {!isGoogleAuthenticated && onConnectTeacherGoogle && (
                <button
                  type="button"
                  id="teacher-connect-google-btn"
                  onClick={() => void handleConnectGoogleClick()}
                  disabled={connectingGoogle}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0b2545] cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {connectingGoogle ? 'Verbinde Google...' : 'Mit Google verknüpfen'}
                  </span>
                </button>
              )}

              {subjectUnits.length > 0 && (
                <select
                  aria-label="Lerneinheit optional zuordnen"
                  value={dropUnitId}
                  onChange={(e) => setDropUnitId(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border border-[#d8e6df] bg-white text-base sm:text-xs font-semibold text-[#0b2545] focus:outline-none focus:border-[#0d9488]"
                >
                  <option value="">Allgemein in {activeSubjectMeta?.label || 'diesem Fach'}</option>
                  {subjectUnits.map((u) => (
                    <option key={`drop-unit-${u.id}`} value={u.id}>
                      {u.title}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                id="teacher-note-toggle-btn"
                onClick={() => setNoteComposerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#d8e6df] bg-white hover:border-[#0d9488] text-xs font-bold text-[#0b2545] cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-[#0d9488]" />
                <span>{noteComposerOpen ? 'Hinweis schließen' : 'Link / Hinweis'}</span>
              </button>
            </div>
          </div>

          {dropError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-red-700"
            >
              {dropError}
            </div>
          )}

          {dropSuccess && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-emerald-900 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{dropSuccess}</span>
            </div>
          )}

          <div
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDropDragActive(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!dropDragActive) setDropDragActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDropDragActive(false);
              }
            }}
            onDrop={handleDropZoneDrop}
            className={`rounded-2xl border-2 border-dashed p-5 sm:p-7 text-center transition-all ${
              dropDragActive
                ? 'border-[#0d9488] bg-emerald-100/70 scale-[1.005]'
                : 'border-emerald-300 bg-white/90 hover:border-[#0d9488]'
            }`}
          >
            <input
              ref={pptxFileInputRef}
              id="teacher-pptx-file-input"
              type="file"
              multiple
              accept=".pptx,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleUploadDroppedFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={dropFileInputRef}
              id="teacher-all-file-input"
              type="file"
              multiple
              accept={TEACHER_DROP_ACCEPT}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleUploadDroppedFiles(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />

            {dropBusy ? (
              <div className="max-w-md mx-auto space-y-2.5">
                <Loader2 className="w-7 h-7 text-[#0d9488] animate-spin mx-auto" />
                <p className="text-sm font-bold text-[#0b2545]">
                  {dropStatusText || 'Wird hochgeladen...'}
                </p>
                <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0d9488] to-[#16a34a] transition-all duration-200"
                    style={{ width: `${Math.max(8, dropProgress)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#0d9488] flex items-center justify-center mx-auto">
                  <Presentation className="w-6 h-6" />
                </div>
                <p className="text-sm sm:text-base font-bold text-[#0b2545]">
                  PowerPoints &amp; Unterlagen für {activeSubjectMeta?.label || selectedSubject} hierhin ziehen
                </p>
                <p className="text-xs text-slate-500 max-w-lg mx-auto">
                  PowerPoint (.pptx / .ppt) wird direkt im Klassen-Viewer abspielbar · außerdem PDF, Word (.docx), MP3/Audio, Bilder &amp; MP4
                </p>
                <div className="max-w-md mx-auto">
                  <input
                    id="teacher-drop-title-input"
                    type="text"
                    maxLength={120}
                    value={dropMaterialTitle}
                    onChange={(e) => setDropMaterialTitle(e.target.value)}
                    placeholder={`Optionaler Titel (z. B. Folien ${activeSubjectMeta?.label || ''})`}
                    className="w-full min-h-[42px] px-3.5 py-2 border border-slate-300 rounded-xl text-base sm:text-xs bg-white focus:outline-none focus:border-[#0d9488]"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-0.5">
                  <button
                    type="button"
                    id="teacher-pptx-upload-btn"
                    data-testid="teacher-pptx-upload-btn"
                    onClick={() => pptxFileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#0b2545] to-[#0d9488] hover:opacity-95 text-white text-xs sm:text-sm font-bold cursor-pointer transition-all shadow-xs"
                  >
                    <Presentation className="w-4 h-4 text-amber-300" />
                    <span>PowerPoint (.pptx) hochladen</span>
                  </button>
                  <button
                    type="button"
                    id="teacher-dropzone-browse-btn"
                    onClick={() => dropFileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-[#d8e6df] bg-white hover:border-[#0d9488] text-[#0b2545] text-xs sm:text-sm font-bold cursor-pointer transition-colors"
                  >
                    <Upload className="w-4 h-4 text-[#0d9488]" />
                    <span>Weitere Dateien</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {noteComposerOpen && (
            <form
              onSubmit={handleCreateQuickTeacherNote}
              className="rounded-2xl border border-[#d8e6df] bg-white p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder={`Titel (z.B. Übungsblatt ${activeSubjectMeta?.label || ''})`}
                  maxLength={120}
                  className="px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-[#0d9488]"
                />
                <input
                  type="url"
                  value={noteUrl}
                  onChange={(e) => setNoteUrl(e.target.value)}
                  placeholder="Externer Link (optional, https://...)"
                  className="px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-[#0d9488]"
                />
              </div>
              <textarea
                value={noteDesc}
                onChange={(e) => setNoteDesc(e.target.value)}
                placeholder="Kurze Beschreibung oder Hinweis für die Klasse..."
                rows={2}
                maxLength={600}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-[#0d9488]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNoteComposerOpen(false)}
                  className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={dropBusy}
                  className="min-h-[38px] px-4 rounded-xl bg-[#0d9488] hover:bg-[#0f766e] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  In {activeSubjectMeta?.label || selectedSubject} speichern
                </button>
              </div>
            </form>
          )}
        </section>
      ) : ownedTeacherSubjects.length > 0 && !isFullAdmin ? (
        <div
          id="teacher-subject-readonly-banner"
          className="rounded-2xl border border-[#d8e6df] bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-slate-600"
        >
          <span>
            Nur Leseansicht in <strong>{activeSubjectMeta?.label || selectedSubject}</strong> — neue
            Unterlagen kannst du ausschließlich in deinem Fach (<strong>{ownedSubjectLabels}</strong>)
            hinzufügen.
          </span>
          {firstOwnedSubjectId && (
            <button
              type="button"
              onClick={() => setSelectedSubject(firstOwnedSubjectId)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-[#0f766e] text-xs font-bold hover:bg-emerald-100 cursor-pointer shrink-0 self-start sm:self-center"
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>Zu {SUBJECT_MAP[firstOwnedSubjectId]?.label || firstOwnedSubjectId}</span>
            </button>
          )}
        </div>
      ) : null}

      {/* Fachbezogene PowerPoints & Unterlagen direkt unter dem Lehrer-Upload sichtbar */}
      {subjectMaterials.length > 0 && (
        <section
          id="subject-materials-section"
          aria-label={`PowerPoints und Unterlagen in ${activeSubjectMeta?.label || selectedSubject}`}
          className="bg-white rounded-3xl border border-[#d8e6df] p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0d9488] flex items-center justify-center shrink-0">
                <Presentation className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-[#0b2545]">
                  PowerPoints &amp; Unterlagen in {activeSubjectMeta?.label || selectedSubject} ({subjectMaterials.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Folien direkt im Klassen-Viewer ansehen, Audio abspielen oder herunterladen
                </p>
              </div>
            </div>
            {(isFullAdmin || isOwnedSubject) && onOpenAdminUpload && (
              <button
                type="button"
                onClick={onOpenAdminUpload}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[#d8e6df] bg-[#f7faf9] hover:border-[#0d9488] text-xs font-bold text-[#0b2545] cursor-pointer self-start sm:self-center"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0d9488]" />
                <span>Verwalten</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {subjectMaterials.map((item) => {
              const badge = getMaterialBadgeInfo(item);
              const Icon = badge.isPowerPoint
                ? Presentation
                : item.category === 'audio'
                ? Music
                : item.category === 'video'
                ? Film
                : item.category === 'image'
                ? ImageIcon
                : item.category === 'note'
                ? StickyNote
                : FileText;

              return (
                <article
                  key={item.id}
                  data-material-kind={badge.kind}
                  className="rounded-2xl border border-[#d8e6df] bg-[#f8fbfa] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                            badge.isPowerPoint
                              ? 'bg-amber-50 border-amber-200 text-amber-700'
                              : 'bg-white border-[#d8e6df] text-[#0d9488]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                badge.isPowerPoint
                                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            >
                              {badge.badgeLabel}
                            </span>
                          </div>
                          <h4 className="font-display font-bold text-sm text-[#0b2545] truncate mt-0.5">
                            {item.title}
                          </h4>
                          {item.fileName && (
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              {item.fileName}
                            </p>
                          )}
                        </div>
                      </div>

                      {canManageSubjectMaterials && (
                        <button
                          type="button"
                          disabled={deletingMaterialId === item.id}
                          onClick={() => void handleDeleteSharedMaterial(item.id)}
                          aria-label={`${item.title} löschen`}
                          className="w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {item.description && (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {item.description}
                      </p>
                    )}

                    {item.url && item.category === 'audio' && (
                      <audio
                        src={item.url}
                        controls
                        preload="metadata"
                        className="w-full h-10"
                      />
                    )}

                    {item.url && item.category === 'video' && (
                      <video
                        src={item.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full max-h-48 rounded-xl bg-slate-950 border border-slate-200"
                      />
                    )}

                    {item.url && item.category === 'image' && (
                      <img
                        src={item.url}
                        alt={item.title}
                        className="w-full max-h-48 object-contain rounded-xl bg-white border border-[#d8e6df]"
                      />
                    )}
                  </div>

                  {(item.url || item.externalUrl) && (
                    <div className="pt-2 border-t border-slate-200/70 flex items-center gap-2 flex-wrap">
                      {badge.canPreviewSlides && (
                        <button
                          type="button"
                          data-testid="open-pptx-viewer-btn"
                          onClick={() => setPreviewPptxItem(item)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-gradient-to-r from-[#0b2545] to-[#0d9488] hover:opacity-95 text-white text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-300" />
                          <span>Folien ansehen</span>
                        </button>
                      )}
                      {item.url && (
                        <a
                          href={item.url}
                          download={item.fileName || undefined}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[#0d9488] text-xs font-bold text-[#0b2545]"
                        >
                          <Download className="w-3.5 h-3.5 text-[#0d9488]" />
                          <span>Herunterladen</span>
                        </a>
                      )}
                      {item.externalUrl && (
                        <a
                          href={item.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[#0d9488] text-xs font-bold text-[#0b2545]"
                        >
                          <Link2 className="w-3.5 h-3.5 text-[#0d9488]" />
                          <span>Link öffnen</span>
                          <ExternalLink className="w-3 h-3 text-slate-400" />
                        </a>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Fach-Workspace Header + Mitschrift schreiben (in jedem Fach verfügbar) */}
      <section
        id="mitschrift-workspace"
        aria-label={`Mitschrift schreiben in ${activeSubjectMeta?.label || selectedSubject}`}
        className="bg-white rounded-3xl border border-[#d8e6df] p-5 sm:p-6 shadow-xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0b2545] to-[#0d9488] text-white flex items-center justify-center shrink-0 shadow-xs">
              <PenTool className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-lg sm:text-xl font-bold text-[#0b2545]">
                  Mitschrift schreiben · {activeSubjectMeta?.label || selectedSubject}
                </h3>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Tablet-Stift, Marker, Formen, Stellen-Radierer, Zoom sowie Bilder- &amp;
                PowerPoint-Import — direkt für {activeSubjectMeta?.label || selectedSubject}.
              </p>
            </div>
          </div>

          {onCreateNote && (
            <button
              type="button"
              id="create-mitschrift-btn"
              onClick={() => onCreateNote(selectedSubject)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 sm:px-5 rounded-xl bg-gradient-to-r from-[#0b2545] via-[#0d9488] to-[#0f766e] hover:opacity-95 text-white text-xs sm:text-sm font-bold shadow-xs cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Neue Mitschrift</span>
            </button>
          )}
        </div>

        {notesLoading && subjectOwnNotes.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-500">
            Mitschriften werden geladen...
          </div>
        ) : subjectOwnNotes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#c9dcd4] bg-[#f8fbfa] px-4 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-[#0b2545]">
                Noch keine eigene Mitschrift in {activeSubjectMeta?.label || selectedSubject}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Starte eine leere, linierte, karierte oder gepunktete Seite — oder importiere
                eine PowerPoint-Präsentation direkt hinein.
              </p>
            </div>
            {onCreateNote && (
              <button
                type="button"
                onClick={() => onCreateNote(selectedSubject)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#0d9488] bg-white hover:bg-emerald-50 text-xs font-bold text-[#0b2545] cursor-pointer shrink-0"
              >
                <Pen className="w-3.5 h-3.5 text-[#0d9488]" />
                <span>Jetzt starten</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subjectOwnNotes.map((note) => (
              <article
                key={note.id}
                className="rounded-2xl border border-[#d8e6df] bg-[#f8fbfa] p-4 flex flex-col justify-between gap-3 hover:border-[#0d9488] transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 mb-1">
                    <span className="text-[#0d9488] font-bold">
                      {note.pageCount} {note.pageCount === 1 ? 'Seite' : 'Seiten'}
                    </span>
                    <span className="tabular-nums">
                      {formatNoteUpdated(note.updatedAtMs)}
                    </span>
                  </div>
                  <h4 className="font-display font-bold text-sm sm:text-base text-[#0b2545] line-clamp-2">
                    {note.title}
                  </h4>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#d8e6df]/70">
                  {onOpenNote && (
                    <button
                      type="button"
                      onClick={() => onOpenNote(note, false)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-[#0b2545] hover:bg-[#133868] text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Pen className="w-3.5 h-3.5" />
                      <span>Öffnen &amp; schreiben</span>
                    </button>
                  )}

                  {onDeleteNote && (
                    confirmDeleteId === note.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteNote(note.id);
                          }}
                          className="min-h-[44px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Löschen
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] px-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-semibold cursor-pointer"
                        >
                          Nein
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(note.id)}
                        aria-label={`Mitschrift ${note.title} löschen`}
                        className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Admin: alle Schüler-Mitschriften in diesem Fach einsehen */}
        {canViewClassNotes && (
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0d9488]" />
                <h4 className="font-display font-bold text-sm text-[#0b2545]">
                  Klassen-Mitschriften in {activeSubjectMeta?.label || selectedSubject} (
                  {subjectClassNotes.length})
                </h4>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Nur für Admins sichtbar
              </span>
            </div>

            {subjectClassNotes.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                In diesem Fach hat noch kein Schüler eine gespeicherte Cloud-Mitschrift erstellt.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {subjectClassNotes.map((cn) => (
                  <div
                    key={`admin-note-${cn.id}`}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-[#0f766e] truncate">
                        {cn.ownerName || 'Schüler'} · {cn.pageCount}{' '}
                        {cn.pageCount === 1 ? 'Seite' : 'Seiten'}
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-[#0b2545] truncate">
                        {cn.title}
                      </p>
                      <p className="text-[10px] text-slate-500 tabular-nums">
                        {formatNoteUpdated(cn.updatedAtMs)}
                      </p>
                    </div>
                    {onOpenNote && (
                      <button
                        type="button"
                        onClick={() => onOpenNote(cn, true)}
                        className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl bg-white border border-emerald-300 hover:border-[#0d9488] text-xs font-bold text-[#0b2545] cursor-pointer shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#0d9488]" />
                        <span>Ansehen</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {loading ? (
        <div className="bg-white border border-[#d8e6df] rounded-2xl p-10 text-center text-slate-500 text-sm">
          Tests werden geladen...
        </div>
      ) : filteredTests.length === 0 ? (
        <div
          id="test-grid"
          className="bg-white border-2 border-dashed border-[#d8e6df] rounded-2xl p-8 sm:p-10 text-center"
        >
          <div className="w-20 h-24 mx-auto mb-3 flex items-center justify-center drop-shadow-[0_8px_14px_rgba(11,37,69,0.16)] animate-mascot-float">
            <MascotAvatar mood="neutral" className="w-full h-full" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#0b2545] mb-1">
            Noch keine Tests vorhanden
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Sobald ein Test in diesem Fach ansteht, werden hier Zusammenfassungen,
            Aufgaben und Mindmaps veröffentlicht.
          </p>
        </div>
      ) : (
        <div
          id="test-grid"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {filteredTests.map((test) => {
            const meta = SUBJECT_MAP[test.subject];

            /* Visual Showcase Layout for full interactive Learning Units (like Anatomie) */
            if (test.unit) {
              const quickTiles = buildQuickTiles(test.unit);
              const unitHasMedia = hasMediaContent(test.unit);
              const defaultOpenStep: StudioStepId = unitHasMedia ? 'media' : 'summary';
              const labCount = test.unit.summarySections.filter((s) =>
                Boolean(s.visualWidget)
              ).length;
              const metaSummaryCounts = unitHasMedia
                ? `${test.unit.slides.length} Folien · 3 Karten-Level · ${test.unit.practiceTests.length} Probetests`
                : `${test.unit.summarySections.length} Kapitel · ${
                    labCount > 0 ? `${labCount} Labore` : '3 Karten-Level'
                  } · ${test.unit.practiceTests.length} Probetests`;
              const heroFailed = Boolean(heroImgFailedById[test.id]);
              const heroSrc = test.unit.heroImageUrl || DEFAULT_ANATOMY_HERO_IMAGE;
              const heroAlt =
                test.unit.heroImageAlt ||
                `Illustration zu ${test.title}`;

              return (
                <article
                  key={test.id}
                  className="md:col-span-2 lg:col-span-3 bg-white rounded-3xl border border-[#d8e6df] shadow-sm overflow-hidden transition-all"
                >
                  {/* Mobile: Clean Full-Image Card without quick-jump buttons */}
                  <button
                    type="button"
                    onClick={() => onSelectTest(test, defaultOpenStep)}
                    aria-label={`${test.title} öffnen`}
                    className="md:hidden relative block w-full aspect-[16/10] bg-[#f1f5f9] overflow-hidden group cursor-pointer text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0d9488]/40"
                  >
                    {!heroFailed ? (
                      <img
                        src={heroSrc}
                        alt={heroAlt}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setHeroImgFailedById((prev) => ({
                            ...prev,
                            [test.id]: true,
                          }))
                        }
                        className="w-full h-full object-cover object-center group-active:scale-[1.02] transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#0b2545] to-[#0d9488] flex flex-col items-center justify-center p-6 text-white">
                        <BookOpen className="w-10 h-10 opacity-90 mb-2" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b2545]/92 via-[#0b2545]/35 to-transparent" />
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-[#0b2545]/78 backdrop-blur-xs text-[11px] font-semibold text-emerald-300">
                        {test.unit.unitCode || meta?.label || test.subject}
                      </span>
                    </div>
                    <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3 text-white">
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-bold leading-snug text-balance">
                          {test.title}
                        </h3>
                        <p className="font-mono text-[11px] text-white/85 tabular-nums mt-0.5">
                          {metaSummaryCounts}
                        </p>
                      </div>
                      <span className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0">
                        <ArrowRight className="w-4 h-4 text-white" />
                      </span>
                    </div>
                  </button>

                  {/* Tablet / Desktop: Full Visual Showcase + Quick-Jump Deck */}
                  <div className="hidden md:grid grid-cols-1 lg:grid-cols-12 items-stretch">
                    {/* Visual Illustration Stage */}
                    <button
                      type="button"
                      onClick={() => onSelectTest(test, defaultOpenStep)}
                      aria-label={`${test.title} öffnen`}
                      className="lg:col-span-5 relative min-h-[220px] sm:min-h-[280px] lg:min-h-full bg-[#f1f5f9] overflow-hidden group cursor-pointer text-left"
                    >
                      {!heroFailed ? (
                        <img
                          src={heroSrc}
                          alt={heroAlt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setHeroImgFailedById((prev) => ({
                              ...prev,
                              [test.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full min-h-[220px] bg-gradient-to-br from-[#0b2545] to-[#0d9488] flex flex-col items-center justify-center p-6 text-white">
                          <BookOpen className="w-12 h-12 opacity-90 mb-2" />
                          <span className="font-display font-bold text-base">
                            {test.title}
                          </span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0b2545]/85 via-[#0b2545]/20 to-transparent" />
                      <div className="absolute bottom-4 left-4 right-4 text-white">
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                          <span>{meta?.label || test.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{test.date}</span>
                        </div>
                        <div className="font-mono text-xs text-white/90 tabular-nums mt-0.5">
                          {metaSummaryCounts}
                        </div>
                      </div>
                    </button>

                    {/* Structured Interactive Module Deck */}
                    <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1.5">
                          <span className="text-[#0d9488]">
                            {meta?.label || test.subject}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{test.unit.unitCode}</span>
                        </div>

                        <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#0b2545] text-balance leading-tight">
                          {test.title}
                        </h3>

                        <p className="text-sm text-slate-600 leading-relaxed mt-2 max-w-2xl">
                          {unitHasMedia
                            ? 'Wähle direkt einen Lernbereich oder starte Schritt für Schritt mit Audio, PowerPoint-Folien und Probetest.'
                            : test.unit.hideFlashcards
                            ? 'Lerne mit der interaktiven Lernzusammenfassung und Mindmap — und trainiere anschließend im offenen Probetest mit Rechnungen, Theorie und Beispielen.'
                            : 'Wähle direkt einen Lernbereich oder starte Schritt für Schritt mit der interaktiven Lernzusammenfassung, Laboren und Probetests.'}
                        </p>

                        {/* Visual Interactive Quick-Jump Tiles */}
                        <div
                          className={`grid grid-cols-1 ${
                            quickTiles.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                          } gap-2.5 sm:gap-3 mt-5`}
                        >
                          {quickTiles.map((tile) => {
                            const Icon = tile.icon;
                            return (
                              <button
                                key={tile.step}
                                type="button"
                                onClick={() => onSelectTest(test, tile.step)}
                                className="flex items-center gap-3 p-3.5 min-h-[56px] rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 hover:border-[#0d9488] text-left transition-colors cursor-pointer group"
                              >
                                <span className="w-10 h-10 rounded-xl bg-white border border-slate-200 group-hover:border-[#0d9488] flex items-center justify-center text-[#0d9488] shrink-0">
                                  <Icon className="w-5 h-5" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block font-display text-sm font-bold text-[#0b2545] truncate">
                                    {tile.title}
                                  </span>
                                  <span className="block text-xs text-slate-500 truncate">
                                    {tile.subtitle}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectTest(test, 'mindmap')}
                            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-[#0b2545] cursor-pointer whitespace-nowrap"
                          >
                            <Network className="w-4 h-4 text-[#0d9488]" />
                            <span>Mindmap</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onLaunchGame(test.id)}
                            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 rounded-xl border border-[#0d9488]/35 bg-emerald-50/70 hover:bg-emerald-100 text-xs sm:text-sm font-bold text-[#0f766e] cursor-pointer whitespace-nowrap"
                          >
                            <img
                              src={GAME_ART_ASSETS.iconSquare}
                              alt=""
                              className="w-5 h-5 rounded-md object-cover shrink-0"
                            />
                            <span>Lernspiel</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectTest(test, defaultOpenStep)}
                          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-[#0b2545] hover:bg-[#133868] text-white text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <span>Lernstudio öffnen</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            }

            /* Interactive 1:1 PDF Worksheet Card (Tablet Stylus + Mobile Exercises) */
            if (test.worksheet) {
              const ws = test.worksheet;
              const wsCounts = `${ws.pages.length} Seiten 1:1 · Stift & Handy-Eingabe`;
              const wsHeroFailed = Boolean(heroImgFailedById[test.id]);
              const wsQuickTiles: {
                step: StudioStepId;
                title: string;
                subtitle: string;
                icon: React.ComponentType<{ className?: string }>;
              }[] = [
                {
                  step: 'summary',
                  title: '1:1 Blatt',
                  subtitle: 'Stift, Marker & Text',
                  icon: Pen,
                },
                {
                  step: 'practice',
                  title: 'Eintippen',
                  subtitle: 'Alle Aufgaben 1:1',
                  icon: Keyboard,
                },
                {
                  step: 'mindmap',
                  title: 'Zusatzblatt',
                  subtitle: 'Bar Chart 3 (Liniert)',
                  icon: FileText,
                },
              ];

              return (
                <article
                  key={test.id}
                  className="md:col-span-2 lg:col-span-3 bg-white rounded-3xl border border-[#d8e6df] shadow-sm overflow-hidden transition-all"
                >
                  {/* Mobile Showcase Button + Quick Mode Bar */}
                  <div className="md:hidden">
                    <button
                      type="button"
                      onClick={() => onSelectTest(test, 'summary')}
                      aria-label={`${test.title} öffnen`}
                      className="relative block w-full aspect-[16/10] bg-[#f1f5f9] overflow-hidden group cursor-pointer text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0d9488]/40"
                    >
                      {!wsHeroFailed ? (
                        <img
                          src={ws.heroImageUrl}
                          alt={ws.heroImageAlt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setHeroImgFailedById((prev) => ({
                              ...prev,
                              [test.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover object-top group-active:scale-[1.02] transition-transform duration-200"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#0b2545] to-[#0d9488] flex flex-col items-center justify-center p-6 text-white">
                          <FileText className="w-10 h-10 opacity-90 mb-2" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0b2545]/92 via-[#0b2545]/35 to-transparent" />
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-[#0b2545]/82 backdrop-blur-xs text-[11px] font-semibold text-emerald-300">
                          {ws.worksheetCode}
                        </span>
                      </div>
                      <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3 text-white">
                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-bold leading-snug text-balance">
                            {test.title}
                          </h3>
                          <p className="font-mono text-[11px] text-white/85 tabular-nums mt-0.5">
                            {wsCounts}
                          </p>
                        </div>
                        <span className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0">
                          <ArrowRight className="w-4 h-4 text-white" />
                        </span>
                      </div>
                    </button>
                    <div className="p-2.5 bg-slate-50 border-t border-slate-100 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectTest(test, 'summary')}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 rounded-xl bg-[#0b2545] text-white text-xs font-bold cursor-pointer"
                      >
                        <Pen className="w-3.5 h-3.5" />
                        <span>1:1 Blatt (Stift)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectTest(test, 'practice')}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 rounded-xl bg-white border border-slate-200 text-[#0b2545] text-xs font-bold cursor-pointer"
                      >
                        <Keyboard className="w-3.5 h-3.5 text-[#0d9488]" />
                        <span>Handy-Aufgaben</span>
                      </button>
                    </div>
                  </div>

                  {/* Tablet / Desktop Full Showcase */}
                  <div className="hidden md:grid grid-cols-1 lg:grid-cols-12 items-stretch">
                    <button
                      type="button"
                      onClick={() => onSelectTest(test, 'summary')}
                      aria-label={`${test.title} öffnen`}
                      className="lg:col-span-5 relative min-h-[240px] lg:min-h-full bg-[#f1f5f9] overflow-hidden group cursor-pointer text-left"
                    >
                      {!wsHeroFailed ? (
                        <img
                          src={ws.heroImageUrl}
                          alt={ws.heroImageAlt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setHeroImgFailedById((prev) => ({
                              ...prev,
                              [test.id]: true,
                            }))
                          }
                          className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full min-h-[240px] bg-gradient-to-br from-[#0b2545] to-[#0d9488] flex flex-col items-center justify-center p-6 text-white">
                          <FileText className="w-12 h-12 opacity-90 mb-2" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0b2545]/88 via-[#0b2545]/20 to-transparent" />
                      <div className="absolute bottom-4 left-4 right-4 text-white">
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                          <span>{meta?.label || test.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{test.date}</span>
                        </div>
                        <div className="font-mono text-xs text-white/90 tabular-nums mt-0.5">
                          {wsCounts}
                        </div>
                      </div>
                    </button>

                    <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1.5">
                          <span className="text-[#0d9488]">
                            {meta?.label || test.subject}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ws.worksheetCode}</span>
                        </div>

                        <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#0b2545] text-balance leading-tight">
                          {test.title}
                        </h3>

                        <p className="text-sm text-slate-600 leading-relaxed mt-2 max-w-2xl">
                          {test.desc}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 mt-5">
                          {wsQuickTiles.map((tile) => {
                            const Icon = tile.icon;
                            return (
                              <button
                                key={tile.step}
                                type="button"
                                onClick={() => onSelectTest(test, tile.step)}
                                className="flex items-center gap-3 p-3.5 min-h-[56px] rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-emerald-50/60 hover:border-[#0d9488] text-left transition-colors cursor-pointer group"
                              >
                                <span className="w-10 h-10 rounded-xl bg-white border border-slate-200 group-hover:border-[#0d9488] flex items-center justify-center text-[#0d9488] shrink-0">
                                  <Icon className="w-5 h-5" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block font-display text-sm font-bold text-[#0b2545] truncate">
                                    {tile.title}
                                  </span>
                                  <span className="block text-xs text-slate-500 truncate">
                                    {tile.subtitle}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <a
                          href={ws.pdfUrl}
                          download="Bar_Charts_Describing_and_analysing_statistics.pdf"
                          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-[#0b2545] whitespace-nowrap"
                        >
                          <Download className="w-4 h-4 text-[#0d9488]" />
                          <span>Original-PDF herunterladen</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => onSelectTest(test, 'summary')}
                          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl bg-[#0b2545] hover:bg-[#133868] text-white text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <span>1:1 Arbeitsblatt öffnen</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            }

            /* Standard Firestore Test Card */
            return (
              <article
                key={test.id}
                onClick={() => onSelectTest(test)}
                className="bg-white rounded-2xl p-5 sm:p-6 border border-[#d8e6df] shadow-xs hover:shadow-md hover:border-[#0d9488] transition-all flex flex-col justify-between cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2 text-xs text-slate-500 font-semibold">
                    <span className="text-[#0d9488] uppercase tracking-wide">
                      {meta?.label || test.subject}
                    </span>
                    <span className="tabular-nums">{test.date}</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#0b2545] mb-1.5">
                    {test.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mb-4">
                    {test.desc}
                  </p>
                </div>

                <div className="pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTest(test);
                    }}
                    className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-semibold text-[#0d9488] hover:text-[#0b2545] cursor-pointer whitespace-nowrap"
                  >
                    <span>Lernmaterial öffnen</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Allgemeine Klassen-Materialien */}
      {generalMaterials.length > 0 && (
        <section
          aria-label="Allgemeine Klassen-Materialien"
          className="bg-white rounded-3xl border border-[#d8e6df] p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0d9488] flex items-center justify-center shrink-0">
                <FolderUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-[#0b2545]">
                  Freigegebene MP3s &amp; Zusatzmaterialien ({generalMaterials.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Direkt hier anhören, ansehen oder herunterladen
                </p>
              </div>
            </div>
            {isFullAdmin && onOpenAdminUpload && (
              <button
                type="button"
                onClick={onOpenAdminUpload}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[#d8e6df] bg-[#f7faf9] hover:border-[#0d9488] text-xs font-bold text-[#0b2545] cursor-pointer self-start sm:self-center"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#0d9488]" />
                <span>Verwalten</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {generalMaterials.map((item) => {
              const badge = getMaterialBadgeInfo(item);
              const Icon = badge.isPowerPoint
                ? Presentation
                : item.category === 'audio'
                ? Music
                : item.category === 'video'
                ? Film
                : item.category === 'image'
                ? ImageIcon
                : item.category === 'note'
                ? StickyNote
                : FileText;

              return (
                <article
                  key={item.id}
                  data-material-kind={badge.kind}
                  className="rounded-2xl border border-[#d8e6df] bg-[#f8fbfa] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                            badge.isPowerPoint
                              ? 'bg-amber-50 border-amber-200 text-amber-700'
                              : 'bg-white border-[#d8e6df] text-[#0d9488]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              badge.isPowerPoint
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                          >
                            {badge.badgeLabel}
                          </span>
                          <h4 className="font-display font-bold text-sm text-[#0b2545] truncate mt-0.5">
                            {item.title}
                          </h4>
                          {item.fileName && (
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              {item.fileName}
                            </p>
                          )}
                        </div>
                      </div>

                      {isFullAdmin && (
                        <button
                          type="button"
                          disabled={deletingMaterialId === item.id}
                          onClick={() => void handleDeleteSharedMaterial(item.id)}
                          aria-label={`${item.title} löschen`}
                          className="w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {item.description && (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {item.description}
                      </p>
                    )}

                    {item.url && item.category === 'audio' && (
                      <audio
                        src={item.url}
                        controls
                        preload="metadata"
                        className="w-full h-10"
                      />
                    )}

                    {item.url && item.category === 'video' && (
                      <video
                        src={item.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full max-h-48 rounded-xl bg-slate-950 border border-slate-200"
                      />
                    )}

                    {item.url && item.category === 'image' && (
                      <img
                        src={item.url}
                        alt={item.title}
                        className="w-full max-h-48 object-contain rounded-xl bg-white border border-[#d8e6df]"
                      />
                    )}
                  </div>

                  {(item.url || item.externalUrl) && (
                    <div className="pt-2 border-t border-slate-200/70 flex items-center gap-2 flex-wrap">
                      {badge.canPreviewSlides && (
                        <button
                          type="button"
                          data-testid="open-pptx-viewer-btn"
                          onClick={() => setPreviewPptxItem(item)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-gradient-to-r from-[#0b2545] to-[#0d9488] hover:opacity-95 text-white text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-amber-300" />
                          <span>Folien ansehen</span>
                        </button>
                      )}
                      {item.url && (
                        <a
                          href={item.url}
                          download={item.fileName || undefined}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[#0d9488] text-xs font-bold text-[#0b2545]"
                        >
                          <Download className="w-3.5 h-3.5 text-[#0d9488]" />
                          <span>Herunterladen</span>
                        </a>
                      )}
                      {item.externalUrl && (
                        <a
                          href={item.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 hover:border-[#0d9488] text-xs font-bold text-[#0b2545]"
                        >
                          <Link2 className="w-3.5 h-3.5 text-[#0d9488]" />
                          <span>Link öffnen</span>
                          <ExternalLink className="w-3 h-3 text-slate-400" />
                        </a>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <UploadedPptxViewerModal
        item={previewPptxItem}
        onClose={() => setPreviewPptxItem(null)}
      />
    </section>
  );
}
