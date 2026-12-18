import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  FlaskConical,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type { TestItem } from '../../types';
import { gameAudio } from '../../game/gameAudio';
import type { GameQuestion, GameScreenState } from '../../game/gameTypes';
import {
  buildSnakeQuizPool,
  computeTailMotionPose,
  createInitialSnakeState,
  DIR_VECTORS,
  directionToRotationRad,
  enqueueSnakeDirection,
  getSnakeTickIntervalMs,
  resolveCountdownDigit,
  resolveSegmentPose,
  shouldOpenMouthTowardFood,
  SNAKE_DEFAULT_CONFIG,
  SNAKE_QUIZ_COUNTDOWN_TOTAL_SEC,
  stepSnakeSwipeGesture,
  stepSnakeTick,
  type GridPoint,
  type SnakeDirection,
  type SnakeState,
  type SnakeSwipeAnchor,
} from '../../game/snakeEngine';
import {
  preloadSnakeSprites,
  SNAKE_ART_ASSETS,
  type LoadedSnakeSprites,
  type SnakeSpriteAsset,
} from '../../game/snakeSprites';

interface SnakeGameModalProps {
  open: boolean;
  tests: TestItem[];
  autoStart?: boolean;
  onClose: () => void;
}

interface PooledBubbleParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'bubble' | 'star';
}

interface EatShockwaveRing {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatingScorePop {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  text: string;
}

const SNAKE_HIGHSCORE_KEY = '3bt1_snake_highscore_v1';
const BUBBLE_POOL_SIZE = 72;
const RING_POOL_SIZE = 8;
const POPUP_POOL_SIZE = 8;
const DEATH_ANIM_DURATION_SEC = 0.9;

function readSnakeHighScore(): number {
  try {
    const raw = localStorage.getItem(SNAKE_HIGHSCORE_KEY);
    const val = raw ? Number(raw) : 0;
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

function writeSnakeHighScore(score: number): void {
  try {
    localStorage.setItem(SNAKE_HIGHSCORE_KEY, String(Math.floor(score)));
  } catch {
    // ignore storage errors
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function createBubblePool(): PooledBubbleParticle[] {
  return Array.from({ length: BUBBLE_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.5,
    size: 4,
    color: '#c084fc',
    kind: 'bubble',
  }));
}

function createRingPool(): EatShockwaveRing[] {
  return Array.from({ length: RING_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    life: 0,
    maxLife: 0.42,
    color: '#c084fc',
  }));
}

function createPopupPool(): FloatingScorePop[] {
  return Array.from({ length: POPUP_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    life: 0,
    maxLife: 0.72,
    text: '+1',
  }));
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function SnakeGameModal({
  open,
  tests,
  autoStart = false,
  onClose,
}: SnakeGameModalProps) {
  const [screenState, setScreenState] = useState<GameScreenState | 'PAUSED'>('LOADING');
  const [flasksEaten, setFlasksEaten] = useState(0);
  const [snakeLength, setSnakeLength] = useState(3);
  const [highScore, setHighScore] = useState(() => readSnakeHighScore());
  const [mouthOpen, setMouthOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [deathReason, setDeathReason] = useState<'wall' | 'self' | null>(null);
  const [quizCorrectCount, setQuizCorrectCount] = useState(0);
  const [activeQuestion, setActiveQuestion] = useState<GameQuestion | null>(null);
  const [selectedAnswerIdx, setSelectedAnswerIdx] = useState<number | null>(null);
  const [countdownDigit, setCountdownDigit] = useState<3 | 2 | 1 | null>(null);
  const [cleanPreviewUrls, setCleanPreviewUrls] = useState<{
    head: string;
    headImpact: string;
    flask: string;
    countdown: {
      1: string;
      2: string;
      3: string;
    };
  } | null>(null);
  const [hudGridMeta, setHudGridMeta] = useState<{
    head: string;
    food: string;
    dir: SnakeDirection;
    segments: string;
  }>(() => {
    const init = createInitialSnakeState(SNAKE_DEFAULT_CONFIG);
    return {
      head: `${init.segments[0].x},${init.segments[0].y}`,
      food: `${init.food.x},${init.food.y}`,
      dir: init.dir,
      segments: init.segments.map((s) => `${s.x},${s.y}`).join(';'),
    };
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const spritesRef = useRef<LoadedSnakeSprites | null>(null);
  const simRef = useRef<SnakeState>(createInitialSnakeState(SNAKE_DEFAULT_CONFIG));
  const screenRef = useRef<GameScreenState | 'PAUSED'>('LOADING');
  const tickAccumMsRef = useRef(0);
  const mouthAnimRef = useRef(0);
  const prevMouthFlagRef = useRef(false);
  const chompAnimRef = useRef(0);
  const flaskSpawnAnimRef = useRef(1);
  const deathTimerRef = useRef(0);
  const hitstopTimerRef = useRef(0);
  const traumaRef = useRef(0);
  const graceTimerRef = useRef(0);
  const prevCountdownDigitRef = useRef<3 | 2 | 1 | null>(null);
  const particlesRef = useRef<PooledBubbleParticle[]>(createBubblePool());
  const particleCursorRef = useRef(0);
  const ringsRef = useRef<EatShockwaveRing[]>(createRingPool());
  const ringCursorRef = useRef(0);
  const popupsRef = useRef<FloatingScorePop[]>(createPopupPool());
  const popupCursorRef = useRef(0);
  const quizCursorRef = useRef(0);
  const questionPoolRef = useRef<GameQuestion[]>([]);
  const highScoreRef = useRef(highScore);
  const swipeAnchorRef = useRef<SnakeSwipeAnchor | null>(null);
  const activeSwipePointerIdRef = useRef<number | null>(null);
  const dpadPointerIdRef = useRef<number | null>(null);
  const [activeSwipeDir, setActiveSwipeDir] = useState<SnakeDirection | null>(null);
  const swipeFeedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (swipeFeedbackTimerRef.current !== null) {
        window.clearTimeout(swipeFeedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    highScoreRef.current = highScore;
  }, [highScore]);

  useEffect(() => {
    screenRef.current = screenState;
  }, [screenState]);

  const quizPool = useMemo(() => buildSnakeQuizPool(tests), [tests]);
  useEffect(() => {
    questionPoolRef.current = quizPool;
    quizCursorRef.current = 0;
  }, [quizPool]);

  // Sync body state attribute for accessibility & automated verification
  useEffect(() => {
    if (!open) {
      delete document.body.dataset.state;
      return;
    }
    if (screenState === 'READY') {
      document.body.dataset.state = 'title';
    } else if (screenState === 'PLAYING' || screenState === 'DYING') {
      document.body.dataset.state = 'playing';
    } else if (screenState === 'PAUSED' || screenState === 'QUIZ_GATE') {
      document.body.dataset.state = 'paused';
    } else if (screenState === 'GAME_OVER') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'loading';
    }
    return () => {
      delete document.body.dataset.state;
    };
  }, [open, screenState]);

  const spawnFlaskBurst = useCallback((cell: GridPoint, cellPx: number) => {
    const cx = (cell.x + 0.5) * cellPx;
    const cy = (cell.y + 0.5) * cellPx;
    const colors = ['#c084fc', '#a855f7', '#e879f9', '#34d399', '#fde047'];
    const pool = particlesRef.current;

    for (let i = 0; i < 20; i++) {
      const p = pool[particleCursorRef.current % pool.length];
      particleCursorRef.current += 1;
      const angle = (Math.PI * 2 * i) / 20 + (Math.random() - 0.5) * 0.35;
      const speed = cellPx * (1.3 + Math.random() * 2.4);
      p.active = true;
      p.x = cx;
      p.y = cy;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - cellPx * 0.45;
      p.life = 0;
      p.maxLife = 0.38 + Math.random() * 0.25;
      p.size = Math.max(3, cellPx * (0.07 + Math.random() * 0.085));
      p.color = colors[i % colors.length];
      p.kind = i % 4 === 0 ? 'star' : 'bubble';
    }

    const ring = ringsRef.current[ringCursorRef.current % ringsRef.current.length];
    ringCursorRef.current += 1;
    ring.active = true;
    ring.x = cx;
    ring.y = cy;
    ring.life = 0;
    ring.maxLife = 0.42;
    ring.color = '#c084fc';

    const pop = popupsRef.current[popupCursorRef.current % popupsRef.current.length];
    popupCursorRef.current += 1;
    pop.active = true;
    pop.x = cx;
    pop.y = cy - cellPx * 0.15;
    pop.life = 0;
    pop.maxLife = 0.72;
    pop.text = '+1';
  }, []);

  const spawnCrashBurst = useCallback(
    (headCell: GridPoint, dir: SnakeDirection, cellPx: number) => {
      const vec = DIR_VECTORS[dir];
      const cx = (headCell.x + 0.5 + vec.x * 0.38) * cellPx;
      const cy = (headCell.y + 0.5 + vec.y * 0.38) * cellPx;
      const colors = ['#fde047', '#facc15', '#fb7185', '#ffffff'];
      const pool = particlesRef.current;

      for (let i = 0; i < 18; i++) {
        const p = pool[particleCursorRef.current % pool.length];
        particleCursorRef.current += 1;
        const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.3;
        const speed = cellPx * (1.4 + Math.random() * 2.5);
        p.active = true;
        p.x = cx;
        p.y = cy;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed - cellPx * 0.35;
        p.life = 0;
        p.maxLife = 0.45 + Math.random() * 0.32;
        p.size = Math.max(4, cellPx * (0.09 + Math.random() * 0.08));
        p.color = colors[i % colors.length];
        p.kind = i % 2 === 0 ? 'star' : 'bubble';
      }

      const ring = ringsRef.current[ringCursorRef.current % ringsRef.current.length];
      ringCursorRef.current += 1;
      ring.active = true;
      ring.x = cx;
      ring.y = cy;
      ring.life = 0;
      ring.maxLife = 0.48;
      ring.color = '#fb7185';
    },
    []
  );

  const resetAndStartGame = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const fresh = createInitialSnakeState(SNAKE_DEFAULT_CONFIG);
    simRef.current = fresh;
    tickAccumMsRef.current = 0;
    mouthAnimRef.current = 0;
    prevMouthFlagRef.current = false;
    chompAnimRef.current = 0;
    flaskSpawnAnimRef.current = 1;
    deathTimerRef.current = 0;
    hitstopTimerRef.current = 0;
    traumaRef.current = 0;
    graceTimerRef.current = 0;
    prevCountdownDigitRef.current = null;
    for (const p of particlesRef.current) p.active = false;
    for (const r of ringsRef.current) r.active = false;
    for (const pop of popupsRef.current) pop.active = false;
    setFlasksEaten(0);
    setSnakeLength(fresh.segments.length);
    setMouthOpen(false);
    setDeathReason(null);
    setQuizCorrectCount(0);
    setActiveQuestion(null);
    setSelectedAnswerIdx(null);
    setCountdownDigit(null);
    setHudGridMeta({
      head: `${fresh.segments[0].x},${fresh.segments[0].y}`,
      food: `${fresh.food.x},${fresh.food.y}`,
      dir: fresh.dir,
      segments: fresh.segments.map((s) => `${s.x},${s.y}`).join(';'),
    });
    setScreenState('PLAYING');
    screenRef.current = 'PLAYING';
  }, []);

  // Load sprites on open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setScreenState('LOADING');
    void preloadSnakeSprites().then((loaded) => {
      if (cancelled) return;
      spritesRef.current = loaded;
      try {
        setCleanPreviewUrls({
          head: loaded.headClosed.canvas.toDataURL('image/png'),
          headImpact: loaded.headImpact.canvas.toDataURL('image/png'),
          flask: loaded.flask.canvas.toDataURL('image/png'),
          countdown: loaded.countdownUrls,
        });
      } catch {
        // ignore dataURL security edge cases
      }
      if (autoStart) {
        resetAndStartGame();
      } else {
        const fresh = createInitialSnakeState(SNAKE_DEFAULT_CONFIG);
        simRef.current = fresh;
        setFlasksEaten(0);
        setSnakeLength(fresh.segments.length);
        setMouthOpen(false);
        setHudGridMeta({
          head: `${fresh.segments[0].x},${fresh.segments[0].y}`,
          food: `${fresh.food.x},${fresh.food.y}`,
          dir: fresh.dir,
          segments: fresh.segments.map((s) => `${s.x},${s.y}`).join(';'),
        });
        setScreenState('READY');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, autoStart, resetAndStartGame]);

  // Trigger quiz modal after 5 eaten flasks
  const openNextQuizQuestion = useCallback(() => {
    const pool = questionPoolRef.current;
    if (pool.length === 0) return;
    const q = pool[quizCursorRef.current % pool.length];
    quizCursorRef.current += 1;
    setActiveQuestion(q);
    setSelectedAnswerIdx(null);
    setScreenState('QUIZ_GATE');
    screenRef.current = 'QUIZ_GATE';
    gameAudio.playScore();
  }, []);

  const handleSelectQuizAnswer = useCallback(
    (idx: number) => {
      if (!activeQuestion || selectedAnswerIdx !== null) return;
      setSelectedAnswerIdx(idx);
      const isRight = idx === activeQuestion.correctIndex;
      if (isRight) {
        setQuizCorrectCount((c) => c + 1);
        gameAudio.playGateCorrect();
      } else {
        gameAudio.playGameOver();
      }
    },
    [activeQuestion, selectedAnswerIdx]
  );

  const handleContinueAfterQuiz = useCallback(() => {
    if (selectedAnswerIdx === null) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActiveQuestion(null);
    setSelectedAnswerIdx(null);
    simRef.current = { ...simRef.current, turnQueue: [] };
    graceTimerRef.current = SNAKE_QUIZ_COUNTDOWN_TOTAL_SEC;
    tickAccumMsRef.current = 0;
    prevCountdownDigitRef.current = 3;
    setCountdownDigit(3);
    gameAudio.playSnakeCountdown(3);
    setScreenState('PLAYING');
    screenRef.current = 'PLAYING';
  }, [selectedAnswerIdx]);

  const toggleMute = useCallback((e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setMuted((prev) => {
      const next = !prev;
      gameAudio.muted = next;
      return next;
    });
  }, []);

  const togglePause = useCallback((e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    if (screenRef.current === 'PLAYING') {
      setScreenState('PAUSED');
      screenRef.current = 'PAUSED';
    } else if (screenRef.current === 'PAUSED') {
      setScreenState('PLAYING');
      screenRef.current = 'PLAYING';
    }
  }, []);

  // Desktop keyboard controls: W / A / S / D + Arrow keys + Enter/Space/P/R/M/Esc
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      if (key === 'm') {
        e.preventDefault();
        toggleMute();
        return;
      }

      if (screenRef.current === 'READY' || screenRef.current === 'GAME_OVER') {
        if (key === 'enter' || key === ' ' || key === 'r') {
          e.preventDefault();
          resetAndStartGame();
          return;
        }
        if (key === 'escape') {
          e.preventDefault();
          onClose();
        }
        return;
      }

      if (screenRef.current === 'DYING') {
        if (key === 'r') {
          e.preventDefault();
          resetAndStartGame();
        } else if (key === 'escape') {
          e.preventDefault();
          onClose();
        }
        return;
      }

      if (screenRef.current === 'QUIZ_GATE') {
        if (['1', '2', '3', '4'].includes(key) && selectedAnswerIdx === null) {
          e.preventDefault();
          handleSelectQuizAnswer(Number(key) - 1);
          return;
        }
        if ((key === 'enter' || key === ' ') && selectedAnswerIdx !== null) {
          e.preventDefault();
          handleContinueAfterQuiz();
        }
        return;
      }

      if (key === 'p' || key === 'escape') {
        e.preventDefault();
        togglePause();
        return;
      }

      if (key === 'r') {
        e.preventDefault();
        resetAndStartGame();
        return;
      }

      if (screenRef.current !== 'PLAYING') return;

      let mappedDir: SnakeDirection | null = null;
      if (key === 'w' || key === 'arrowup') mappedDir = 'UP';
      else if (key === 'a' || key === 'arrowleft') mappedDir = 'LEFT';
      else if (key === 's' || key === 'arrowdown') mappedDir = 'DOWN';
      else if (key === 'd' || key === 'arrowright') mappedDir = 'RIGHT';

      if (mappedDir) {
        e.preventDefault();
        if (e.repeat) return;
        simRef.current = enqueueSnakeDirection(simRef.current, mappedDir);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    open,
    onClose,
    resetAndStartGame,
    toggleMute,
    togglePause,
    selectedAnswerIdx,
    handleSelectQuizAnswer,
    handleContinueAfterQuiz,
  ]);

  const applyControlDirection = useCallback((dir: SnakeDirection) => {
    if (screenRef.current !== 'PLAYING') return;
    const nextSim = enqueueSnakeDirection(simRef.current, dir);
    const accepted = nextSim !== simRef.current || nextSim.dir === dir;
    simRef.current = nextSim;
    if (accepted) {
      setActiveSwipeDir(dir);
      if (swipeFeedbackTimerRef.current !== null) {
        window.clearTimeout(swipeFeedbackTimerRef.current);
      }
      swipeFeedbackTimerRef.current = window.setTimeout(() => {
        setActiveSwipeDir(null);
        swipeFeedbackTimerRef.current = null;
      }, 210);
    }
  }, []);

  const handleStagePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (screenRef.current !== 'PLAYING') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, a, input, select')) return;
    if (activeSwipePointerIdRef.current !== null && activeSwipePointerIdRef.current !== e.pointerId) {
      return;
    }
    activeSwipePointerIdRef.current = e.pointerId;
    swipeAnchorRef.current = {
      x: e.clientX,
      y: e.clientY,
      hasTriggeredFirst: false,
    };
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic pointer events without active pointerId
    }
  }, []);

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (
        screenRef.current !== 'PLAYING' ||
        activeSwipePointerIdRef.current !== e.pointerId ||
        !swipeAnchorRef.current
      ) {
        return;
      }
      const res = stepSnakeSwipeGesture(swipeAnchorRef.current, e.clientX, e.clientY, 18, 24);
      swipeAnchorRef.current = res.anchor;
      if (res.direction) {
        applyControlDirection(res.direction);
      }
    },
    [applyControlDirection]
  );

  const handleStagePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
      if (activeSwipePointerIdRef.current !== e.pointerId) return;
      const anchor = swipeAnchorRef.current;
      activeSwipePointerIdRef.current = null;
      swipeAnchorRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore release errors
      }
      if (!cancelled && anchor && !anchor.hasTriggeredFirst && screenRef.current === 'PLAYING') {
        const res = stepSnakeSwipeGesture(anchor, e.clientX, e.clientY, 16, 24);
        if (res.direction) {
          applyControlDirection(res.direction);
        }
      }
    },
    [applyControlDirection]
  );

  const handleDpadElementAtPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = document.elementFromPoint(clientX, clientY);
      const btn = el?.closest?.('[data-dpad-dir]') as HTMLElement | null;
      const dir = btn?.dataset?.dpadDir as SnakeDirection | undefined;
      if (dir) {
        applyControlDirection(dir);
      }
    },
    [applyControlDirection]
  );

  // Main renderer
  const drawBoardFrame = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      boardPxW: number,
      boardPxH: number,
      cellPx: number,
      state: SnakeState,
      tickProgress: number,
      timeSec: number,
      mouthWeight: number,
      chompWeight: number,
      flaskSpawnProgress: number,
      deathProgress: number,
      shakeX: number,
      shakeY: number
    ) => {
      const sprites = spritesRef.current;
      if (!sprites) return;

      ctx.save();
      ctx.clearRect(0, 0, boardPxW, boardPxH);
      ctx.translate(shakeX, shakeY);

      // 1. User's 12x12 inner lab raster (Mach_es_14_mal_14 cropped strictly to the inner grid)
      if (sprites.boardGrid) {
        ctx.drawImage(sprites.boardGrid, 0, 0, boardPxW, boardPxH);
      } else {
        for (let row = 0; row < state.rows; row++) {
          for (let col = 0; col < state.cols; col++) {
            const isEven = (row + col) % 2 === 0;
            ctx.fillStyle = isEven ? '#f0fdf7' : '#e6f7ef';
            ctx.fillRect(col * cellPx, row * cellPx, cellPx + 0.4, cellPx + 0.4);
          }
        }
      }

      // 2. Erlenmeyer Flask Food with elastic pop-in, gentle bob + excitement pulse when mouth opens
      const fx = (state.food.x + 0.5) * cellPx;
      const fy = (state.food.y + 0.5) * cellPx;
      const spawnScale =
        flaskSpawnProgress < 1 ? Math.max(0.15, easeOutBack(clamp01(flaskSpawnProgress))) : 1;
      const bob = Math.sin(timeSec * 3.8) * cellPx * 0.036;
      const flaskScale =
        spawnScale * (0.98 + mouthWeight * 0.085 + Math.sin(timeSec * 5.2) * 0.022);

      ctx.save();
      ctx.translate(fx, fy + bob);
      const auraGrad = ctx.createRadialGradient(0, 0, cellPx * 0.1, 0, 0, cellPx * 0.56);
      auraGrad.addColorStop(
        0,
        mouthWeight > 0.1 ? 'rgba(192, 132, 252, 0.5)' : 'rgba(168, 85, 247, 0.25)'
      );
      auraGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(0, 0, cellPx * 0.56, 0, Math.PI * 2);
      ctx.fill();

      const fSize = cellPx * flaskScale;
      ctx.drawImage(sprites.flask.canvas, -fSize / 2, -fSize / 2, fSize, fSize);
      ctx.restore();

      // 3. Draw Snake smoothly from Tail -> Body -> Neck -> Head
      const segs = state.segments;
      const prevSegs = state.prevSegments;
      const isPlaying = screenRef.current === 'PLAYING';
      const t = isPlaying ? tickProgress : 1;

      const drawTileSprite = (
        asset: SnakeSpriteAsset,
        centerXCells: number,
        centerYCells: number,
        rotRad: number,
        overlapScale = 1.022,
        crossScale = 1.0,
        alongScale = 1.0
      ) => {
        ctx.save();
        ctx.translate(centerXCells * cellPx, centerYCells * cellPx);
        ctx.rotate(rotRad);
        const w = cellPx * overlapScale * crossScale;
        const h = cellPx * overlapScale * alongScale;
        ctx.drawImage(asset.canvas, -w / 2, -h / 2, w, h);
        ctx.restore();
      };

      const getSwallowScale = (segIdx: number): number => {
        let boost = 0;
        for (const pulseIdx of state.swallowPulses) {
          const smoothPulsePos = pulseIdx + t;
          const dist = Math.abs(segIdx - smoothPulsePos);
          if (dist < 1.35) {
            boost = Math.max(boost, Math.cos((dist / 1.35) * (Math.PI / 2)) * 0.13);
          }
        }
        return 1 + boost;
      };

      // 3a. Tail segment + radial-wedge / straight seamless bridge (zero gaps, zero corner overhangs)
      if (segs.length >= 2) {
        const tailIdx = segs.length - 1;
        const tailCurr = segs[tailIdx];
        const prevTail = prevSegs[prevSegs.length - 1] ?? tailCurr;
        const afterTail = segs[tailIdx - 1];
        const tailPose = resolveSegmentPose(segs, tailIdx, state.dir);
        const tailBulge = getSwallowScale(tailIdx);

        if (state.justGrew || !isPlaying || t >= 0.999 || prevSegs.length < 2) {
          const growthPlump = state.justGrew && isPlaying ? 1 + Math.sin(t * Math.PI) * 0.055 : 1;
          drawTileSprite(
            sprites.tail,
            tailCurr.x + 0.5,
            tailCurr.y + 0.5,
            tailPose.rotationRad,
            1.024,
            tailBulge * growthPlump
          );
        } else {
          const tailMotion = computeTailMotionPose(prevTail, tailCurr, afterTail, t);
          const bridgePose = resolveSegmentPose(prevSegs, prevSegs.length - 2, state.dir);
          const bridgeAsset = bridgePose.kind === 'corner' ? sprites.corner : sprites.straight;

          // Clip remaining bridge segment strictly ahead of the sweeping tail flat base
          ctx.save();
          ctx.beginPath();
          if (tailMotion.isCorner && tailMotion.cornerPivot) {
            const pv = tailMotion.cornerPivot;
            const padRad = pv.anticlockwise ? 0.065 : -0.065;
            ctx.moveTo(pv.x * cellPx, pv.y * cellPx);
            ctx.arc(
              pv.x * cellPx,
              pv.y * cellPx,
              cellPx * 1.78,
              pv.startAngle + padRad,
              pv.endAngle + (pv.anticlockwise ? -0.05 : 0.05),
              pv.anticlockwise
            );
            ctx.closePath();
          } else {
            const dx = tailCurr.x - prevTail.x;
            const dy = tailCurr.y - prevTail.y;
            const pad = cellPx * 0.14;
            const overlap = cellPx * 0.055;
            if (dx > 0) {
              const joinX = (tailCurr.x + t) * cellPx - overlap;
              ctx.rect(
                joinX,
                tailCurr.y * cellPx - pad,
                (tailCurr.x + 1) * cellPx + pad - joinX,
                cellPx + pad * 2
              );
            } else if (dx < 0) {
              const joinX = (tailCurr.x + 1 - t) * cellPx + overlap;
              ctx.rect(
                tailCurr.x * cellPx - pad,
                tailCurr.y * cellPx - pad,
                joinX - (tailCurr.x * cellPx - pad),
                cellPx + pad * 2
              );
            } else if (dy > 0) {
              const joinY = (tailCurr.y + t) * cellPx - overlap;
              ctx.rect(
                tailCurr.x * cellPx - pad,
                joinY,
                cellPx + pad * 2,
                (tailCurr.y + 1) * cellPx + pad - joinY
              );
            } else if (dy < 0) {
              const joinY = (tailCurr.y + 1 - t) * cellPx + overlap;
              ctx.rect(
                tailCurr.x * cellPx - pad,
                tailCurr.y * cellPx - pad,
                cellPx + pad * 2,
                joinY - (tailCurr.y * cellPx - pad)
              );
            } else {
              ctx.rect(
                tailCurr.x * cellPx - pad,
                tailCurr.y * cellPx - pad,
                cellPx + pad * 2,
                cellPx + pad * 2
              );
            }
          }
          ctx.clip();
          drawTileSprite(
            bridgeAsset,
            tailCurr.x + 0.5,
            tailCurr.y + 0.5,
            bridgePose.rotationRad,
            1.024,
            tailBulge,
            bridgePose.kind === 'corner' ? tailBulge : 1.0
          );
          ctx.restore();

          // Draw the smoothly rotating/sliding tail sprite
          drawTileSprite(
            sprites.tail,
            tailMotion.centerX,
            tailMotion.centerY,
            tailMotion.rotationRad,
            1.024,
            tailBulge
          );
        }
      }

      // 3b. Body & Corner segments (from tail-1 up to neck index 1)
      for (let i = segs.length - 2; i >= 1; i--) {
        const seg = segs[i];
        const pose = resolveSegmentPose(segs, i, state.dir);
        const asset = pose.kind === 'corner' ? sprites.corner : sprites.straight;
        const bulge = getSwallowScale(i);
        const alongScale = pose.kind === 'corner' ? bulge : 1.0;

        if (i === 1 && pose.kind === 'straight' && isPlaying && t < 0.999) {
          const prevHead = prevSegs[0] ?? seg;
          const headCurr = segs[0];
          const dx = headCurr.x - prevHead.x;
          const dy = headCurr.y - prevHead.y;

          ctx.save();
          ctx.beginPath();
          const pad = cellPx * 0.14;
          const overlap = cellPx * 0.055;
          if (dx > 0) {
            const joinX = (seg.x + t) * cellPx + overlap;
            ctx.rect(
              seg.x * cellPx - pad,
              seg.y * cellPx - pad,
              joinX - (seg.x * cellPx - pad),
              cellPx + pad * 2
            );
          } else if (dx < 0) {
            const joinX = (seg.x + 1 - t) * cellPx - overlap;
            ctx.rect(
              joinX,
              seg.y * cellPx - pad,
              (seg.x + 1) * cellPx + pad - joinX,
              cellPx + pad * 2
            );
          } else if (dy > 0) {
            const joinY = (seg.y + t) * cellPx + overlap;
            ctx.rect(
              seg.x * cellPx - pad,
              seg.y * cellPx - pad,
              cellPx + pad * 2,
              joinY - (seg.y * cellPx - pad)
            );
          } else if (dy < 0) {
            const joinY = (seg.y + 1 - t) * cellPx - overlap;
            ctx.rect(
              seg.x * cellPx - pad,
              joinY,
              cellPx + pad * 2,
              (seg.y + 1) * cellPx + pad - joinY
            );
          } else {
            ctx.rect(
              seg.x * cellPx - pad,
              seg.y * cellPx - pad,
              cellPx + pad * 2,
              cellPx + pad * 2
            );
          }
          ctx.clip();
          drawTileSprite(asset, seg.x + 0.5, seg.y + 0.5, pose.rotationRad, 1.024, bulge, alongScale);
          ctx.restore();
        } else {
          drawTileSprite(asset, seg.x + 0.5, seg.y + 0.5, pose.rotationRad, 1.024, bulge, alongScale);
        }
      }

      // 3c. Snake Head (Normal -> Smooth Mouth Open Anticipation -> Chomp -> Flattened Impact K.O.)
      const headCurr = segs[0];
      const prevHead = prevSegs[0] ?? headCurr;
      const hx = lerp(prevHead.x, headCurr.x, t);
      const hy = lerp(prevHead.y, headCurr.y, t);
      const headRot = directionToRotationRad(state.dir);
      const isDeadOrDying = !state.alive || screenRef.current === 'DYING' || screenRef.current === 'GAME_OVER';

      const drawHeadAsset = (
        asset: SnakeSpriteAsset,
        scaleX = 1,
        scaleY = 1,
        alpha = 1,
        extraRotRad = 0,
        forwardSlideCells = 0
      ) => {
        if (alpha <= 0.01) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate((hx + 0.5) * cellPx, (hy + 0.5) * cellPx);
        ctx.rotate(headRot + extraRotRad);
        if (forwardSlideCells !== 0) {
          ctx.translate(0, -forwardSlideCells * cellPx);
        }

        const baseScale = 1.025;
        const widthRatio = asset.cellWidthRatio ?? 1;
        const w = cellPx * baseScale * widthRatio * scaleX;
        const cellPartH = cellPx * baseScale;
        const totalH = (cellPartH / asset.cellHeightRatio) * scaleY;
        ctx.drawImage(asset.canvas, -w / 2, cellPartH / 2 - totalH, w, totalH);
        ctx.restore();
      };

      if (isDeadOrDying) {
        // Flattened cartoon K.O. face (`Flattened_face_cartoon_impact_920706e2_fcfc5600.jpg`)
        const squashBounce =
          deathProgress < 0.25
            ? 1 - Math.sin((deathProgress / 0.25) * Math.PI) * 0.14
            : 1 + Math.sin(deathProgress * Math.PI * 3) * 0.03 * (1 - deathProgress);
        const widePop =
          deathProgress < 0.25
            ? 1 + Math.sin((deathProgress / 0.25) * Math.PI) * 0.1
            : 1;
        const dizzyWobble = Math.sin(timeSec * 22) * 0.055 * Math.max(0.25, 1 - deathProgress);
        // Pull back slightly on wall crash so the squashed cheeks & K.O. stars stay 100% inside the board!
        const impactAdvance =
          state.deathReason === 'wall'
            ? -0.14 + (deathProgress < 0.18 ? Math.sin((deathProgress / 0.18) * Math.PI) * 0.08 : 0)
            : deathProgress < 0.2
            ? Math.sin((deathProgress / 0.2) * Math.PI) * 0.1
            : 0.03;
        drawHeadAsset(sprites.headImpact, widePop, squashBounce, 1, dizzyWobble, impactAdvance);
      } else {
        // Smooth chomp spring after eating + eager anticipation lunge toward Erlenmeyer flask
        const chompSqX = chompWeight > 0.01 ? 1 + Math.sin(chompWeight * Math.PI) * 0.09 : 1;
        const chompSqY = chompWeight > 0.01 ? 1 - Math.sin(chompWeight * Math.PI) * 0.08 : 1;
        const openBlend = smoothstep(0.08, 0.72, mouthWeight);
        const lungeForward = mouthWeight * 0.045;
        const lungeWide = 1 + mouthWeight * 0.035;

        if (openBlend < 0.99) {
          drawHeadAsset(
            sprites.headClosed,
            chompSqX * lungeWide,
            chompSqY * (1 + mouthWeight * 0.025),
            1 - openBlend * 0.85,
            0,
            lungeForward * (1 - openBlend)
          );
        }
        if (openBlend > 0.01) {
          drawHeadAsset(
            sprites.headOpen,
            chompSqX * (1 + mouthWeight * 0.045),
            chompSqY * (1 + mouthWeight * 0.05),
            openBlend,
            0,
            lungeForward
          );
        }
      }

      // 4. Expanding Eat / Crash Shockwave Rings
      for (const r of ringsRef.current) {
        if (!r.active) continue;
        const p = clamp01(r.life / r.maxLife);
        const radius = cellPx * (0.28 + p * 1.15);
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.75;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(2, cellPx * 0.09 * (1 - p));
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Pooled Lab Bubble & K.O. Star Particles
      for (const p of particlesRef.current) {
        if (!p.active) continue;
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        if (p.kind === 'star') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.life * 7);
          const outer = p.size * (0.9 + alpha * 0.5);
          drawStarShape(ctx, 0, 0, outer, outer * 0.45, 5);
          ctx.fill();
          ctx.strokeStyle = '#2c4251';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.6 + alpha * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Floating "+1" score popups
      for (const pop of popupsRef.current) {
        if (!pop.active) continue;
        const p = clamp01(pop.life / pop.maxLife);
        const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = `800 ${Math.round(cellPx * 0.44)}px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const drawY = pop.y - p * cellPx * 0.72;
        ctx.lineWidth = Math.max(3, cellPx * 0.08);
        ctx.strokeStyle = '#0b2545';
        ctx.strokeText(pop.text, pop.x, drawY);
        ctx.fillStyle = '#e879f9';
        ctx.fillText(pop.text, pop.x, drawY);
        ctx.restore();
      }

      ctx.restore();
    },
    []
  );

  // Main 60 FPS animation loop
  useEffect(() => {
    if (!open) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsedSec = 0;

    const loop = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(Math.max(0, rawDt), 0.05);
      elapsedSec += dt;

      const canvas = canvasRef.current;
      const stage = stageRef.current;
      if (canvas && stage && spritesRef.current) {
        const rect = stage.getBoundingClientRect();
        const cols = SNAKE_DEFAULT_CONFIG.cols;
        const rows = SNAKE_DEFAULT_CONFIG.rows;

        const maxW = Math.max(240, rect.width - 12);
        const maxH = Math.max(200, rect.height - 12);
        const cellPx = Math.max(16, Math.floor(Math.min(maxW / cols, maxH / rows)));
        const boardW = cellPx * cols;
        const boardH = cellPx * rows;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetBufW = Math.round(boardW * dpr);
        const targetBufH = Math.round(boardH * dpr);
        if (canvas.width !== targetBufW || canvas.height !== targetBufH) {
          canvas.width = targetBufW;
          canvas.height = targetBufH;
        }
        if (canvas.style.width !== `${boardW}px` || canvas.style.height !== `${boardH}px`) {
          canvas.style.width = `${boardW}px`;
          canvas.style.height = `${boardH}px`;
        }

        const tickMs = getSnakeTickIntervalMs(simRef.current.flasksEaten);

        if (hitstopTimerRef.current > 0) {
          hitstopTimerRef.current = Math.max(0, hitstopTimerRef.current - dt);
        } else if (screenRef.current === 'DYING') {
          deathTimerRef.current = Math.max(0, deathTimerRef.current - dt);
          if (deathTimerRef.current <= 0) {
            setScreenState('GAME_OVER');
            screenRef.current = 'GAME_OVER';
          }
        } else if (screenRef.current === 'PLAYING') {
          if (graceTimerRef.current > 0) {
            graceTimerRef.current = Math.max(0, graceTimerRef.current - dt);
            const nextDigit = resolveCountdownDigit(graceTimerRef.current);
            if (nextDigit !== prevCountdownDigitRef.current) {
              prevCountdownDigitRef.current = nextDigit;
              setCountdownDigit(nextDigit);
              if (nextDigit !== null) {
                gameAudio.playSnakeCountdown(nextDigit);
              } else {
                gameAudio.playSnakeCountdown('go');
              }
            }
          } else {
            tickAccumMsRef.current += dt * 1000;
            while (tickAccumMsRef.current >= tickMs && screenRef.current === 'PLAYING') {
              tickAccumMsRef.current -= tickMs;
              const prevDir = simRef.current.dir;
              const prevScore = simRef.current.flasksEaten;
              const stepRes = stepSnakeTick(simRef.current, SNAKE_DEFAULT_CONFIG);
              simRef.current = stepRes.state;

              if (stepRes.died) {
                gameAudio.playSnakeCrash();
                spawnCrashBurst(stepRes.state.segments[0], stepRes.state.dir, cellPx);
                hitstopTimerRef.current = 0.055;
                traumaRef.current = 1.0;
                deathTimerRef.current = DEATH_ANIM_DURATION_SEC;
                setDeathReason(stepRes.state.deathReason);
                setScreenState('DYING');
                screenRef.current = 'DYING';
                break;
              }

              if (stepRes.state.dir !== prevDir) {
                gameAudio.playSnakeTurn(stepRes.state.tickCount);
              }

              if (stepRes.ateFood) {
                const nextCount = stepRes.state.flasksEaten;
                gameAudio.playSnakeEat(nextCount);
                chompAnimRef.current = 1.0;
                flaskSpawnAnimRef.current = 0;
                if (stepRes.state.lastEatenPoint) {
                  spawnFlaskBurst(stepRes.state.lastEatenPoint, cellPx);
                }
                setFlasksEaten(nextCount);
                setSnakeLength(stepRes.state.segments.length);
                if (nextCount > highScoreRef.current) {
                  highScoreRef.current = nextCount;
                  setHighScore(nextCount);
                  writeSnakeHighScore(nextCount);
                }
              } else if (prevScore !== stepRes.state.flasksEaten) {
                setFlasksEaten(stepRes.state.flasksEaten);
              }

              if (stepRes.triggeredQuiz) {
                setHudGridMeta({
                  head: `${stepRes.state.segments[0].x},${stepRes.state.segments[0].y}`,
                  food: `${stepRes.state.food.x},${stepRes.state.food.y}`,
                  dir: stepRes.state.dir,
                  segments: stepRes.state.segments.map((s) => `${s.x},${s.y}`).join(';'),
                });
                openNextQuizQuestion();
                break;
              }
            }
            if (screenRef.current === 'PLAYING') {
              const cur = simRef.current;
              const nextHead = `${cur.segments[0].x},${cur.segments[0].y}`;
              const nextFood = `${cur.food.x},${cur.food.y}`;
              const nextDir = cur.dir;
              const nextSegs = cur.segments.map((s) => `${s.x},${s.y}`).join(';');
              setHudGridMeta((prev) =>
                prev.head === nextHead &&
                prev.food === nextFood &&
                prev.dir === nextDir &&
                prev.segments === nextSegs
                  ? prev
                  : { head: nextHead, food: nextFood, dir: nextDir, segments: nextSegs }
              );
            }
          }
        }

        // Advance chomp spring, flask elastic spawn, trauma shake, and VFX pools
        chompAnimRef.current = Math.max(0, chompAnimRef.current - dt * 5.2);
        flaskSpawnAnimRef.current = Math.min(1, flaskSpawnAnimRef.current + dt * 3.8);
        traumaRef.current = Math.max(0, traumaRef.current - dt * 2.2);

        for (const p of particlesRef.current) {
          if (!p.active) continue;
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += cellPx * 1.4 * dt;
          }
        }

        for (const r of ringsRef.current) {
          if (!r.active) continue;
          r.life += dt;
          if (r.life >= r.maxLife) r.active = false;
        }

        for (const pop of popupsRef.current) {
          if (!pop.active) continue;
          pop.life += dt;
          if (pop.life >= pop.maxLife) pop.active = false;
        }

        // Smooth straight-line <= 3 cells mouth opening animation + SFX cue
        const isMouthOpenNow =
          simRef.current.alive &&
          shouldOpenMouthTowardFood(
            simRef.current.segments[0],
            simRef.current.dir,
            simRef.current.food,
            SNAKE_DEFAULT_CONFIG.openMouthDistanceCells
          );

        if (isMouthOpenNow !== prevMouthFlagRef.current) {
          if (isMouthOpenNow && screenRef.current === 'PLAYING') {
            gameAudio.playSnakeMouthOpen();
          }
          prevMouthFlagRef.current = isMouthOpenNow;
          setMouthOpen(isMouthOpenNow);
        }
        const targetMouth = isMouthOpenNow ? 1 : 0;
        const speed = isMouthOpenNow ? 13 : 9;
        mouthAnimRef.current += (targetMouth - mouthAnimRef.current) * Math.min(1, dt * speed);

        const shakeStrength = traumaRef.current * traumaRef.current * cellPx * 0.24;
        const shakeX = shakeStrength > 0.1 ? (Math.random() * 2 - 1) * shakeStrength : 0;
        const shakeY = shakeStrength > 0.1 ? (Math.random() * 2 - 1) * shakeStrength : 0;

        const deathProgress =
          screenRef.current === 'DYING'
            ? clamp01(1 - deathTimerRef.current / DEATH_ANIM_DURATION_SEC)
            : screenRef.current === 'GAME_OVER'
            ? 1
            : 0;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const progress =
            screenRef.current === 'PLAYING' && graceTimerRef.current <= 0
              ? Math.min(1, tickAccumMsRef.current / Math.max(1, tickMs))
              : 1;
          drawBoardFrame(
            ctx,
            boardW,
            boardH,
            cellPx,
            simRef.current,
            progress,
            elapsedSec,
            mouthAnimRef.current,
            chompAnimRef.current,
            flaskSpawnAnimRef.current,
            deathProgress,
            shakeX,
            shakeY
          );
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [open, drawBoardFrame, spawnFlaskBurst, spawnCrashBurst, openNextQuizQuestion]);

  if (!open) return null;

  const progressTowardQuiz = flasksEaten % SNAKE_DEFAULT_CONFIG.quizEveryFlasks;

  return (
    <div
      id="snake-game-shell"
      data-testid="snake-game-shell"
      data-mouth-open={mouthOpen ? 'true' : 'false'}
      data-flasks-eaten={flasksEaten}
      data-head={hudGridMeta.head}
      data-food={hudGridMeta.food}
      data-dir={hudGridMeta.dir}
      data-segments={hudGridMeta.segments}
      data-active-swipe={activeSwipeDir || ''}
      className="fixed inset-0 z-50 bg-[#0b2545] flex flex-col overflow-hidden overscroll-none select-none"
      role="dialog"
      aria-modal="true"
      aria-label="3BT1 Lab-Snake Lernspiel"
    >
      {/* Unified Perimeter Top HUD Strip (above board, never covering playing cells) */}
      <header className="shrink-0 px-3 sm:px-6 py-2 sm:py-2.5 bg-[#081b33] border-b border-emerald-400/20 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 order-1">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center overflow-hidden shrink-0">
            <img
              src={cleanPreviewUrls?.flask || SNAKE_ART_ASSETS.flask}
              alt="Erlenmeyer-Kolben"
              className="w-7 h-7 object-contain"
            />
          </div>
          <div className="leading-tight min-w-0">
            <h2 className="font-display text-sm sm:text-base font-extrabold text-white tracking-tight whitespace-nowrap">
              <span className="sm:hidden">Lab-Snake</span>
              <span className="hidden sm:inline">3BT1 · Lab-Snake</span>
            </h2>
            <p className="hidden sm:block text-[11px] text-emerald-200/80 font-medium">
              Steuerung: W / A / S / D oder Pfeiltasten
            </p>
          </div>
        </div>

        {/* Central Tabular Telemetry Strip */}
        <div className="flex items-center justify-between sm:justify-center gap-3 sm:gap-7 w-full sm:w-auto order-3 sm:order-2 pt-1.5 sm:pt-0 border-t border-white/10 sm:border-t-0 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <img
              src={cleanPreviewUrls?.flask || SNAKE_ART_ASSETS.flask}
              alt=""
              aria-hidden="true"
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-white/95 p-0.5 object-contain shadow-xs"
            />
            <div className="flex items-baseline sm:block gap-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-purple-200 whitespace-nowrap">
                <span className="hidden sm:inline">Erlenmeyer-</span>Kolben
              </div>
              <div
                id="snake-flask-counter"
                data-testid="snake-flask-counter"
                className="font-display text-base sm:text-2xl font-extrabold text-white tabular-nums leading-none"
              >
                {flasksEaten}
              </div>
            </div>
          </div>

          <div className="hidden sm:block h-7 w-px bg-white/15" />

          <div className="flex items-baseline sm:block gap-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/85">
              <span className="sm:hidden">Frage</span>
              <span className="hidden sm:inline">Nächste Frage</span>
            </div>
            <div className="font-display text-sm sm:text-lg font-extrabold text-emerald-300 tabular-nums leading-tight">
              {progressTowardQuiz}/{SNAKE_DEFAULT_CONFIG.quizEveryFlasks}
            </div>
          </div>

          <div className="hidden md:block">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
              Länge
            </div>
            <div className="font-display text-base sm:text-lg font-extrabold text-white tabular-nums leading-tight">
              {snakeLength}
            </div>
          </div>

          <div className="flex items-baseline sm:block gap-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200/90">
              Bestwert
            </div>
            <div className="font-display text-sm sm:text-lg font-extrabold text-amber-300 tabular-nums leading-tight">
              {highScore}
            </div>
          </div>
        </div>

        {/* Right Square Utility Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 order-2 sm:order-3">
          <button
            type="button"
            tabIndex={-1}
            onClick={toggleMute}
            aria-label={muted ? 'Ton einschalten' : 'Ton stummschalten'}
            title="Ton [M]"
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {screenState === 'PLAYING' || screenState === 'PAUSED' ? (
            <button
              type="button"
              tabIndex={-1}
              onClick={togglePause}
              aria-label={screenState === 'PAUSED' ? 'Fortsetzen' : 'Pausieren'}
              title="Pause [P]"
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              {screenState === 'PAUSED' ? (
                <Play className="w-4 h-4" />
              ) : (
                <Pause className="w-4 h-4" />
              )}
            </button>
          ) : null}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              resetAndStartGame();
            }}
            aria-label="Neu starten"
            title="Neustart [R]"
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={onClose}
            aria-label="Spiel schließen"
            title="Schließen [Esc]"
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-red-500/80 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Center Playfield Stage */}
      <div
        ref={stageRef}
        data-testid="snake-swipe-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={(e) => handleStagePointerEnd(e, false)}
        onPointerCancel={(e) => handleStagePointerEnd(e, true)}
        className="relative flex-1 flex items-center justify-center p-2.5 sm:p-4 overflow-hidden overscroll-none touch-none bg-[#06182c]"
      >
        {/* Non-stretched Jungle & DNA Bio-Lab Backdrop strictly behind the chessboard */}
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        >
          <img
            src={SNAKE_ART_ASSETS.jungleBg}
            alt=""
            data-testid="snake-jungle-bg"
            className="w-full h-full object-cover object-center select-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#06182c]/40 via-[#06182c]/18 to-[#06182c]/50" />
        </div>

        <div
          className={`relative z-10 rounded-2xl p-1.5 bg-[#07182d]/92 border-2 transition-colors duration-150 shadow-[0_18px_50px_rgba(4,16,32,0.75)] ${
            activeSwipeDir ? 'border-emerald-300' : 'border-emerald-300/60'
          }`}
        >
          <canvas
            ref={canvasRef}
            data-testid="snake-canvas"
            className="block rounded-xl touch-none"
          />

          {/* Snappy Bio-Style 3 -> 2 -> 1 Resume Countdown after answering Quiz */}
          {screenState === 'PLAYING' && countdownDigit !== null && (
            <div
              key={`snake-cd-${countdownDigit}`}
              data-testid="snake-resume-countdown"
              data-countdown-digit={countdownDigit}
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#06182c]/28 rounded-2xl"
            >
              <img
                src={
                  cleanPreviewUrls?.countdown?.[countdownDigit] ||
                  (countdownDigit === 3
                    ? SNAKE_ART_ASSETS.count3
                    : countdownDigit === 2
                    ? SNAKE_ART_ASSETS.count2
                    : SNAKE_ART_ASSETS.count1)
                }
                alt={`Weiter in ${countdownDigit}`}
                className="w-32 h-32 sm:w-44 sm:h-44 object-contain drop-shadow-[0_12px_24px_rgba(6,24,44,0.55)] animate-snake-count-pop select-none"
              />
            </div>
          )}
        </div>

        {/* Loading Overlay */}
        {screenState === 'LOADING' && (
          <div className="absolute inset-0 z-20 bg-[#0b2545]/95 flex flex-col items-center justify-center gap-3 text-white">
            <div className="w-16 h-16 rounded-2xl bg-white/10 flex items-center justify-center animate-pulse">
              <FlaskConical className="w-8 h-8 text-purple-300" />
            </div>
            <p className="text-sm font-bold text-emerald-200">
              Schlangen-Bauteile &amp; Kolben werden vorbereitet...
            </p>
          </div>
        )}

        {/* Title Screen Overlay with user's bespoke Bio-Snake Start Banners */}
        {screenState === 'READY' && (
          <div className="absolute inset-0 z-20 bg-[#081b33]/92 flex items-center justify-center p-3.5 sm:p-6 overflow-y-auto touch-pan-y">
            <div className="w-full max-w-2xl max-h-[calc(100dvh-6.5rem)] overflow-y-auto my-auto rounded-3xl bg-white border border-[#d8e6df] shadow-2xl text-center">
              <button
                type="button"
                onClick={resetAndStartGame}
                aria-label="Bio-Snake starten"
                className="block w-full cursor-pointer bg-[#d5f5eb] focus:outline-none"
              >
                <img
                  src={SNAKE_ART_ASSETS.bannerWide}
                  alt="Bio-Snake Spiel starten Banner"
                  className="hidden sm:block w-full aspect-video max-h-[50vh] object-cover"
                />
                <img
                  src={SNAKE_ART_ASSETS.bannerSquare}
                  alt="Bio-Snake Spiel starten Banner"
                  className="block sm:hidden w-full aspect-square max-h-[42vh] object-cover"
                />
              </button>

              <div className="p-4 sm:p-6 space-y-3 bg-white">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">
                  Friss leuchtende Erlenmeyer-Kolben. Alle{' '}
                  <strong className="text-[#0b2545]">5 Kolben</strong> wartet eine
                  Wissensfrage aus deinen Unterrichtsfächern!
                </p>

                <button
                  type="button"
                  data-start="true"
                  onClick={resetAndStartGame}
                  className="w-full min-h-[48px] px-6 rounded-2xl bg-[#0d9488] hover:bg-[#0f766e] text-white font-display font-bold text-base shadow-md cursor-pointer transition-colors"
                >
                  Spiel starten
                </button>

                <p className="hidden sm:block text-xs font-medium text-slate-500">
                  W / A / S / D Steuern · P Pause · R Neustart · Enter / Leertaste Start
                </p>
                <p className="sm:hidden text-xs font-medium text-slate-500">
                  Überall wischen (rechts, unten, links, hoch) oder Steuerkreuz nutzen
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Pause Modal */}
        {screenState === 'PAUSED' && (
          <div className="absolute inset-0 z-20 bg-[#081b33]/80 flex items-center justify-center p-4 overflow-y-auto touch-pan-y">
            <div className="w-full max-w-sm max-h-[calc(100dvh-6.5rem)] overflow-y-auto my-auto rounded-3xl bg-white border border-[#d8e6df] p-5 sm:p-6 shadow-2xl text-center space-y-4">
              <h2 className="font-display text-2xl font-extrabold text-[#0b2545]">
                Spiel pausiert
              </h2>
              <div className="grid grid-cols-2 gap-3 text-left">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Kolben</div>
                  <div className="font-display text-xl font-extrabold text-[#0b2545] tabular-nums">
                    {flasksEaten}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] font-semibold text-slate-500">Länge</div>
                  <div className="font-display text-xl font-extrabold text-[#0b2545] tabular-nums">
                    {snakeLength}
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={togglePause}
                  className="w-full min-h-[46px] rounded-xl bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold text-sm cursor-pointer transition-colors"
                >
                  Weiter spielen
                </button>
                <button
                  type="button"
                  onClick={resetAndStartGame}
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 hover:bg-slate-50 text-[#0b2545] font-bold text-sm cursor-pointer transition-colors"
                >
                  Neu starten
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 5-Erlenmeyer Quiz Checkpoint Modal */}
        {screenState === 'QUIZ_GATE' && activeQuestion && (
          <div className="absolute inset-0 z-20 bg-[#081b33]/88 flex items-center justify-center p-3.5 sm:p-6 overflow-y-auto touch-pan-y">
            <div
              id="snake-quiz-modal"
              className="w-full max-w-xl max-h-[calc(100dvh-6.5rem)] overflow-y-auto my-auto rounded-3xl bg-white border border-emerald-300 p-5 sm:p-7 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0f766e]">
                <span>Wissens-Check nach {flasksEaten} Kolben</span>
                <span className="text-slate-500">{activeQuestion.unitLabel}</span>
              </div>

              <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#0b2545] leading-snug">
                {activeQuestion.prompt}
              </h3>

              <div className="space-y-2.5">
                {activeQuestion.options.map((opt, idx) => {
                  const answered = selectedAnswerIdx !== null;
                  const isCorrect = idx === activeQuestion.correctIndex;
                  const isPicked = idx === selectedAnswerIdx;

                  let style =
                    'border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-[#0d9488] text-[#0b2545]';
                  if (answered) {
                    if (isCorrect) {
                      style = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-bold';
                    } else if (isPicked) {
                      style = 'border-red-400 bg-red-50 text-red-900';
                    } else {
                      style = 'border-slate-200 bg-slate-50/70 text-slate-400';
                    }
                  }

                  return (
                    <button
                      key={`sq-${idx}`}
                      type="button"
                      disabled={answered}
                      onClick={() => handleSelectQuizAnswer(idx)}
                      className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl border text-left text-sm flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default transition-colors ${style}`}
                    >
                      <span>
                        <strong className="mr-2 tabular-nums">{idx + 1}.</strong>
                        {opt}
                      </span>
                      {answered && isCorrect && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      )}
                      {answered && isPicked && !isCorrect && (
                        <XCircle className="w-5 h-5 text-red-500 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedAnswerIdx !== null && (
                <div className="space-y-3 pt-1">
                  <div
                    className={`rounded-xl px-4 py-3 text-xs sm:text-sm ${
                      selectedAnswerIdx === activeQuestion.correctIndex
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                        : 'bg-amber-50 border border-amber-200 text-amber-950'
                    }`}
                  >
                    <strong>
                      {selectedAnswerIdx === activeQuestion.correctIndex
                        ? 'Richtig gelöst!'
                        : 'Knapp daneben:'}
                    </strong>{' '}
                    {activeQuestion.explanation}
                  </div>
                  <button
                    type="button"
                    onClick={handleContinueAfterQuiz}
                    className="w-full min-h-[46px] rounded-xl bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold text-sm cursor-pointer transition-colors"
                  >
                    Weiter spielen (Enter)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Game Over Modal showcasing the flattened K.O. snake expression */}
        {screenState === 'GAME_OVER' && (
          <div className="absolute inset-0 z-20 bg-[#081b33]/88 flex items-center justify-center p-4 overflow-y-auto touch-pan-y">
            <div className="w-full max-w-md max-h-[calc(100dvh-6.5rem)] overflow-y-auto my-auto rounded-3xl bg-white border border-[#d8e6df] p-5 sm:p-7 shadow-2xl text-center space-y-5">
              <div>
                <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-amber-50 border border-amber-200 p-1.5 mb-2 overflow-hidden">
                  {cleanPreviewUrls?.headImpact ? (
                    <img
                      src={cleanPreviewUrls.headImpact}
                      alt="K.O. Schlangenkopf"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Trophy className="w-7 h-7 text-amber-600" />
                  )}
                </div>
                <h2 className="font-display text-2xl font-extrabold text-[#0b2545]">
                  Runde beendet
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {deathReason === 'wall'
                    ? 'Autsch! Die Schlange ist gegen den Rand des Laborfelds geprallt.'
                    : 'Autsch! Die Schlange ist mit ihrem eigenen Körper zusammengestoßen.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-purple-50 border border-purple-200 p-3">
                  <div className="text-[11px] font-semibold text-purple-700">Kolben</div>
                  <div className="font-display text-xl font-extrabold text-[#0b2545] tabular-nums">
                    {flasksEaten}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                  <div className="text-[11px] font-semibold text-emerald-700">Bestwert</div>
                  <div className="font-display text-xl font-extrabold text-[#0b2545] tabular-nums">
                    {highScore}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] font-semibold text-slate-600">Fragen</div>
                  <div className="font-display text-xl font-extrabold text-[#0b2545] tabular-nums">
                    {quizCorrectCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  data-start="true"
                  onClick={resetAndStartGame}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#0d9488] hover:bg-[#0f766e] text-white font-bold text-sm cursor-pointer transition-colors"
                >
                  Erneut spielen
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[46px] px-5 rounded-xl border border-slate-300 hover:bg-slate-50 text-[#0b2545] font-bold text-sm cursor-pointer transition-colors"
                >
                  Schließen
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Ergonomic Mobile Thumb D-Pad + Swipe Dock during active gameplay */}
      {(screenState === 'PLAYING' || screenState === 'PAUSED' || screenState === 'DYING') && (
        <div
          data-testid="snake-mobile-dpad"
          onPointerDown={(e) => {
            dpadPointerIdRef.current = e.pointerId;
            handleDpadElementAtPoint(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (dpadPointerIdRef.current !== e.pointerId) return;
            handleDpadElementAtPoint(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (dpadPointerIdRef.current === e.pointerId) {
              dpadPointerIdRef.current = null;
            }
          }}
          onPointerCancel={(e) => {
            if (dpadPointerIdRef.current === e.pointerId) {
              dpadPointerIdRef.current = null;
            }
          }}
          className="md:hidden shrink-0 px-4 pt-1.5 pb-[max(0.55rem,env(safe-area-inset-bottom))] bg-[#081b33] border-t border-emerald-400/20 flex flex-col items-center select-none touch-none"
        >
          <p className="text-[10px] font-semibold text-emerald-200/75 tracking-wide mb-1">
            Auf dem Feld wischen oder über Tasten gleiten
          </p>
          <button
            type="button"
            data-testid="snake-dpad-up"
            data-dpad-dir="UP"
            aria-label="Nach oben steuern"
            onPointerDown={(e) => {
              e.preventDefault();
              applyControlDirection('UP');
            }}
            onClick={() => applyControlDirection('UP')}
            className={`w-15 h-11 rounded-2xl border text-white flex items-center justify-center shadow-sm cursor-pointer touch-none transition-transform duration-100 ${
              activeSwipeDir === 'UP'
                ? 'bg-[#0d9488] border-emerald-200 scale-95 shadow-[0_0_16px_rgba(16,185,129,0.55)]'
                : 'bg-white/12 active:bg-[#0d9488] border-emerald-300/35'
            }`}
          >
            <ArrowUp className="w-6 h-6" />
          </button>
          <div className="flex items-center justify-center gap-3 mt-1.5">
            <button
              type="button"
              data-testid="snake-dpad-left"
              data-dpad-dir="LEFT"
              aria-label="Nach links steuern"
              onPointerDown={(e) => {
                e.preventDefault();
                applyControlDirection('LEFT');
              }}
              onClick={() => applyControlDirection('LEFT')}
              className={`w-15 h-11 rounded-2xl border text-white flex items-center justify-center shadow-sm cursor-pointer touch-none transition-transform duration-100 ${
                activeSwipeDir === 'LEFT'
                  ? 'bg-[#0d9488] border-emerald-200 scale-95 shadow-[0_0_16px_rgba(16,185,129,0.55)]'
                  : 'bg-white/12 active:bg-[#0d9488] border-emerald-300/35'
              }`}
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              data-testid="snake-dpad-down"
              data-dpad-dir="DOWN"
              aria-label="Nach unten steuern"
              onPointerDown={(e) => {
                e.preventDefault();
                applyControlDirection('DOWN');
              }}
              onClick={() => applyControlDirection('DOWN')}
              className={`w-15 h-11 rounded-2xl border text-white flex items-center justify-center shadow-sm cursor-pointer touch-none transition-transform duration-100 ${
                activeSwipeDir === 'DOWN'
                  ? 'bg-[#0d9488] border-emerald-200 scale-95 shadow-[0_0_16px_rgba(16,185,129,0.55)]'
                  : 'bg-white/12 active:bg-[#0d9488] border-emerald-300/35'
              }`}
            >
              <ArrowDown className="w-6 h-6" />
            </button>
            <button
              type="button"
              data-testid="snake-dpad-right"
              data-dpad-dir="RIGHT"
              aria-label="Nach rechts steuern"
              onPointerDown={(e) => {
                e.preventDefault();
                applyControlDirection('RIGHT');
              }}
              onClick={() => applyControlDirection('RIGHT')}
              className={`w-15 h-11 rounded-2xl border text-white flex items-center justify-center shadow-sm cursor-pointer touch-none transition-transform duration-100 ${
                activeSwipeDir === 'RIGHT'
                  ? 'bg-[#0d9488] border-emerald-200 scale-95 shadow-[0_0_16px_rgba(16,185,129,0.55)]'
                  : 'bg-white/12 active:bg-[#0d9488] border-emerald-300/35'
              }`}
            >
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
