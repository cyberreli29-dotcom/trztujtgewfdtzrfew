export interface SnakeSpriteAsset {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  /** Fraction of height that belongs to the canonical square cell (1.0 for straight/corner/tail; <1.0 for head with overhang) */
  cellHeightRatio: number;
  /** Normalized width ratio relative to 1 grid cell (1.0 for normal tiles, >1.0 for wide squashed impact cheeks) */
  cellWidthRatio?: number;
}

export interface LoadedSnakeSprites {
  headClosed: SnakeSpriteAsset;
  headOpen: SnakeSpriteAsset;
  headImpact: SnakeSpriteAsset;
  straight: SnakeSpriteAsset;
  corner: SnakeSpriteAsset;
  tail: SnakeSpriteAsset;
  flask: SnakeSpriteAsset;
  boardGrid: HTMLCanvasElement | null;
  countdownUrls: {
    1: string;
    2: string;
    3: string;
  };
}

export const SNAKE_ART_ASSETS = {
  head: '/assets/aistudio/Adjusting_neck_and_cheek_shapes_2945650b_ff259d74.jpg',
  headImpact: '/assets/aistudio/Flattened_face_cartoon_impact_920706e2_fcfc5600.jpg',
  straight: '/assets/aistudio/Create_rectangle_with_snake_section_a01d9fef_1976ea49.jpg',
  corner: '/assets/aistudio/Viereck_mit_Kurve_erstellen_a1bef37f_2K_6213b382.jpg',
  tail: '/assets/aistudio/Selecting_snake_tail_for_design_7c9d8f3d_f2ccab3b.jpg',
  flask: '/assets/aistudio/Schwarze_Striche_entfernen_6d9a59af_88ea823b.jpg',
  boardGrid: '/assets/aistudio/Mach_es_14_mal_14_68fd0e94_c2823a9c.jpg',
  bannerWide: '/assets/aistudio/Schlange_und_Futter_Spiel_Starten_f4e2740c_9145c0d7.jpg',
  bannerSquare: '/assets/aistudio/Schlange_und_Futter_Spiel_erstellen_ef0d4166_dc1ebbb5.jpg',
  bannerAlt: '/assets/aistudio/Create_game_start_banner_75c6d28c_5795e061.jpg',
  count1: '/assets/aistudio/Create_bio_style_number_one_da3f7f0c_a9236b60.jpg',
  count2: '/assets/aistudio/mach_jetzt_die_2_f3248c2b_64b531b1.jpg',
  count3: '/assets/aistudio/mach_jetzt_die_3_dc777d9a_e9c67de5.jpg',
  jungleBg: '/assets/aistudio/Jungle_background_design_request_762f4a89_dd9743c8.jpg',
} as const;

// Measured inner guide-box coordinates on the normalized 1024x1024 sprite sheets:
// Left dark bar: x=310..316, Right bar: x=707..713, Top bar: y=262..267, Bottom bar: y=637..642
const NORM_SIZE = 1024;
const BOX_X0 = 318;
const BOX_X1 = 706;
const BOX_Y0 = 269;
const BOX_Y1 = 636;
const BOX_W = BOX_X1 - BOX_X0; // 388
const BOX_H = BOX_Y1 - BOX_Y0; // 367

// Measured 12x12 inner grid bounds in Mach_es_14_mal_14_68fd0e94_c2823a9c.jpg (1024x1024)
const GRID_CROP_X = 19;
const GRID_CROP_Y = 19;
const GRID_CROP_SIZE = 985;

// Output tile size (square grid cell in canvas pixels)
export const CANONICAL_TILE_PX = 256;
// Head extends forward by 26% of tile for the rounded snout & forked tongue
const HEAD_OVERHANG_RATIO = 0.26;
// Canonical normalized open-edge tube span [0..1] across every connecting edge (matches Straight 401..623 in 318..706)
export const CANONICAL_TUBE_LEFT = 0.214;
export const CANONICAL_TUBE_RIGHT = 0.786;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load snake sprite: ${src}`));
    img.src = src;
  });
}

function isNearWhiteBackground(r: number, g: number, b: number): boolean {
  const minC = Math.min(r, g, b);
  const maxC = Math.max(r, g, b);
  return minC >= 216 && maxC - minC <= 34;
}

/**
 * Flood-fills border white background out to alpha=0, clears isolated white pockets
 * enclosed by guide/cheek outlines, and defringes semi-transparent edges so NO
 * white halo ever leaks onto the mint-teal lab grid.
 */
function removeBorderWhiteBackground(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  extraSeeds: Array<[number, number]> = []
): void {
  const total = w * h;
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (idx: number) => {
    if (idx < 0 || idx >= total || isBg[idx]) return;
    const p = idx * 4;
    if (data[p + 3] < 20 || isNearWhiteBackground(data[p], data[p + 1], data[p + 2])) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    tryEnqueue(x);
    tryEnqueue((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    tryEnqueue(y * w);
    tryEnqueue(y * w + (w - 1));
  }
  for (const [sx, sy] of extraSeeds) {
    if (sx >= 0 && sx < w && sy >= 0 && sy < h) {
      tryEnqueue(sy * w + sx);
    }
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) tryEnqueue(idx - 1);
    if (x < w - 1) tryEnqueue(idx + 1);
    if (y > 0) tryEnqueue(idx - w);
    if (y < h - 1) tryEnqueue(idx + w);
  }

  // Zero out background RGB+alpha so bilinear interpolation never bleeds white RGB!
  for (let i = 0; i < total; i++) {
    if (isBg[i]) {
      const p = i * 4;
      data[p] = 44;
      data[p + 1] = 66;
      data[p + 2] = 81;
      data[p + 3] = 0;
    }
  }

  // 2-pass anti-halo defringing on pixels bordering transparency
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const p = idx * 4;
        if (data[p + 3] === 0) continue;
        const bordersTrans =
          data[(idx - 1) * 4 + 3] < 40 ||
          data[(idx + 1) * 4 + 3] < 40 ||
          data[(idx - w) * 4 + 3] < 40 ||
          data[(idx + w) * 4 + 3] < 40;
        if (!bordersTrans) continue;

        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const lum = (r + g + b) / 3;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > 180 && sat <= 46) {
          const factor = Math.max(0, Math.min(1, (226 - lum) / 48));
          data[p + 3] = Math.round(data[p + 3] * factor);
          // Blend remaining fringe tint toward #2c4251 slate outline instead of white
          data[p] = Math.round(r * factor + 44 * (1 - factor));
          data[p + 1] = Math.round(g * factor + 66 * (1 - factor));
          data[p + 2] = Math.round(b * factor + 81 * (1 - factor));
        }
      }
    }
  }
}

/**
 * Premultiplied-alpha bilinear sampler: prevents transparent border pixels from bleeding
 * white/gray halos onto dark snake outlines when warping tiles.
 */
function sampleBilinearPremultiplied(
  src: Uint8ClampedArray,
  sw: number,
  sh: number,
  sx: number,
  sy: number
): [number, number, number, number] {
  if (sx < -0.5 || sx > sw - 0.5 || sy < -0.5 || sy > sh - 0.5) {
    return [44, 66, 81, 0];
  }
  const cx = Math.max(0, Math.min(sw - 1.001, sx));
  const cy = Math.max(0, Math.min(sh - 1.001, sy));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(sw - 1, x0 + 1);
  const y1 = Math.min(sh - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;

  const p00 = (y0 * sw + x0) * 4;
  const p10 = (y0 * sw + x1) * 4;
  const p01 = (y1 * sw + x0) * 4;
  const p11 = (y1 * sw + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  const a00 = src[p00 + 3] / 255;
  const a10 = src[p10 + 3] / 255;
  const a01 = src[p01 + 3] / 255;
  const a11 = src[p11 + 3] / 255;

  const alphaSum = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
  if (alphaSum <= 0.002) {
    return [44, 66, 81, 0];
  }

  const rPrem =
    src[p00] * a00 * w00 +
    src[p10] * a10 * w10 +
    src[p01] * a01 * w01 +
    src[p11] * a11 * w11;
  const gPrem =
    src[p00 + 1] * a00 * w00 +
    src[p10 + 1] * a10 * w10 +
    src[p01 + 1] * a01 * w01 +
    src[p11 + 1] * a11 * w11;
  const bPrem =
    src[p00 + 2] * a00 * w00 +
    src[p10 + 2] * a10 * w10 +
    src[p01 + 2] * a01 * w01 +
    src[p11 + 2] * a11 * w11;

  return [
    Math.min(255, Math.round(rPrem / alphaSum)),
    Math.min(255, Math.round(gPrem / alphaSum)),
    Math.min(255, Math.round(bPrem / alphaSum)),
    Math.min(255, Math.round(alphaSum * 255)),
  ];
}

function measureOpaqueHorizontalSpan(
  data: Uint8ClampedArray,
  w: number,
  y: number
): [number, number] | null {
  let minX = w;
  let maxX = -1;
  const row = Math.max(0, Math.min(Math.floor(data.length / (w * 4)) - 1, y));
  for (let x = 0; x < w; x++) {
    if (data[(row * w + x) * 4 + 3] > 128) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }
  if (maxX <= minX) return null;
  return [minX / w, maxX / w];
}

function measureOpaqueVerticalSpan(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x: number
): [number, number] | null {
  let minY = h;
  let maxY = -1;
  const col = Math.max(0, Math.min(w - 1, x));
  for (let y = 0; y < h; y++) {
    if (data[(y * w + col) * 4 + 3] > 128) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxY <= minY) return null;
  return [minY / h, maxY / h];
}

function clearNeutralGuideLinePixel(
  d: Uint8ClampedArray,
  idx: number
): void {
  const p = idx * 4;
  const r = d[p];
  const g = d[p + 1];
  const b = d[p + 2];
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  // Clear neutral dark slate guide line while keeping colored snake scales / yellow stars / pink tongue
  if (maxC < 180 && maxC - minC < 44) {
    d[p] = 255;
    d[p + 1] = 255;
    d[p + 2] = 255;
  }
}

/**
 * Extracts a crop region from the normalized 1024x1024 sheet, strips any protruding
 * box guide lines, removes border white & enclosed white pockets, and returns raw ImageData.
 */
function extractNormalizedRegion(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  mode: 'standard' | 'head' | 'impact' = 'standard'
): { canvas: HTMLCanvasElement; imgData: ImageData } {
  const norm = document.createElement('canvas');
  norm.width = NORM_SIZE;
  norm.height = NORM_SIZE;
  const nCtx = norm.getContext('2d', { willReadFrequently: true })!;
  nCtx.drawImage(img, 0, 0, NORM_SIZE, NORM_SIZE);

  const crop = document.createElement('canvas');
  crop.width = sw;
  crop.height = sh;
  const cCtx = crop.getContext('2d', { willReadFrequently: true })!;
  cCtx.drawImage(norm, sx, sy, sw, sh, 0, 0, sw, sh);

  const imgData = cCtx.getImageData(0, 0, sw, sh);
  const d = imgData.data;

  if (mode === 'head') {
    // Strip the top dark guide bar around y=262..267 outside the central tongue stem (~492..532)
    const barCenterLocal = 264 - sy;
    for (let y = Math.max(0, barCenterLocal - 7); y <= Math.min(sh - 1, barCenterLocal + 7); y++) {
      for (let x = 0; x < sw; x++) {
        const globalX = sx + x;
        if (globalX < 490 || globalX > 534) {
          clearNeutralGuideLinePixel(d, y * sw + x);
        }
      }
    }
  } else if (mode === 'impact') {
    // Strip the entire top horizontal dark guide bar (y=256..275) while preserving colored pink tongue & yellow stars
    for (let y = Math.max(0, 256 - sy); y <= Math.min(sh - 1, 275 - sy); y++) {
      for (let x = 0; x < sw; x++) {
        clearNeutralGuideLinePixel(d, y * sw + x);
      }
    }
    // Strip left (304..320) & right (703..719) vertical guide bars both ABOVE (y<=332) and BELOW (y>=434) the squashed cheeks
    for (let y = Math.max(0, 256 - sy); y < sh; y++) {
      const globalY = sy + y;
      if (globalY > 332 && globalY < 434) continue;
      for (let x = 0; x < sw; x++) {
        const globalX = sx + x;
        if ((globalX >= 304 && globalX <= 320) || (globalX >= 703 && globalX <= 719)) {
          clearNeutralGuideLinePixel(d, y * sw + x);
        }
      }
    }
  }

  const extraSeeds: Array<[number, number]> =
    mode === 'impact'
      ? [
          [Math.max(0, 335 - sx), Math.max(0, 295 - sy)],
          [Math.min(sw - 1, 688 - sx), Math.max(0, 295 - sy)],
          [Math.max(0, 340 - sx), Math.min(sh - 1, 560 - sy)],
          [Math.min(sw - 1, 685 - sx), Math.min(sh - 1, 560 - sy)],
          [Math.max(0, 470 - sx), Math.max(0, 290 - sy)],
        ]
      : [
          [4, 4],
          [sw - 5, 4],
          [4, sh - 5],
          [sw - 5, sh - 5],
        ];

  removeBorderWhiteBackground(d, sw, sh, extraSeeds);
  cCtx.putImageData(imgData, 0, 0);
  return { canvas: crop, imgData };
}

function warpHorizontalSpanToCanonical(
  srcData: ImageData,
  outW: number,
  outH: number,
  options: {
    targetLeft: number;
    targetRight: number;
    influenceAtRow: (v: number) => number;
    measureRowY: number;
  }
): HTMLCanvasElement {
  const sw = srcData.width;
  const sh = srcData.height;
  const span = measureOpaqueHorizontalSpan(srcData.data, sw, options.measureRowY) ?? [
    options.targetLeft,
    options.targetRight,
  ];
  const srcL = span[0];
  const srcR = span[1];
  const srcW = Math.max(0.08, srcR - srcL);
  const dstW = options.targetRight - options.targetLeft;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oCtx = out.getContext('2d')!;
  const dstData = oCtx.createImageData(outW, outH);
  const dd = dstData.data;

  for (let y = 0; y < outH; y++) {
    const v = y / Math.max(1, outH - 1);
    const weight = options.influenceAtRow(v);
    const sy = v * (sh - 1);

    for (let x = 0; x < outW; x++) {
      const u = x / Math.max(1, outW - 1);
      const mappedInTube = srcL + ((u - options.targetLeft) / dstW) * srcW;
      const suNorm = u * (1 - weight) + mappedInTube * weight;
      const [r, g, b, a] = sampleBilinearPremultiplied(
        srcData.data,
        sw,
        sh,
        suNorm * (sw - 1),
        sy
      );
      const p = (y * outW + x) * 4;
      dd[p] = r;
      dd[p + 1] = g;
      dd[p + 2] = b;
      dd[p + 3] = a;
    }
  }
  oCtx.putImageData(dstData, 0, 0);
  return out;
}

function buildStraightTile(img: HTMLImageElement): SnakeSpriteAsset {
  const { imgData } = extractNormalizedRegion(img, BOX_X0, BOX_Y0, BOX_W, BOX_H);
  const midSpan = measureOpaqueHorizontalSpan(
    imgData.data,
    imgData.width,
    Math.floor(imgData.height / 2)
  ) ?? [CANONICAL_TUBE_LEFT, CANONICAL_TUBE_RIGHT];

  const srcL = midSpan[0];
  const srcR = midSpan[1];
  const srcW = Math.max(0.08, srcR - srcL);
  const dstW = CANONICAL_TUBE_RIGHT - CANONICAL_TUBE_LEFT;

  const out = document.createElement('canvas');
  out.width = CANONICAL_TILE_PX;
  out.height = CANONICAL_TILE_PX;
  const oCtx = out.getContext('2d')!;
  const dstData = oCtx.createImageData(CANONICAL_TILE_PX, CANONICAL_TILE_PX);
  const dd = dstData.data;

  for (let y = 0; y < CANONICAL_TILE_PX; y++) {
    const v = y / (CANONICAL_TILE_PX - 1);
    const sy = v * (imgData.height - 1);
    for (let x = 0; x < CANONICAL_TILE_PX; x++) {
      const u = x / (CANONICAL_TILE_PX - 1);
      const su = srcL + ((u - CANONICAL_TUBE_LEFT) / dstW) * srcW;
      const [r, g, b, a] = sampleBilinearPremultiplied(
        imgData.data,
        imgData.width,
        imgData.height,
        su * (imgData.width - 1),
        sy
      );
      const p = (y * CANONICAL_TILE_PX + x) * 4;
      dd[p] = r;
      dd[p + 1] = g;
      dd[p + 2] = b;
      dd[p + 3] = a;
    }
  }
  oCtx.putImageData(dstData, 0, 0);
  return { canvas: out, width: CANONICAL_TILE_PX, height: CANONICAL_TILE_PX, cellHeightRatio: 1 };
}

function buildCornerTile(img: HTMLImageElement): SnakeSpriteAsset {
  const { imgData } = extractNormalizedRegion(img, BOX_X0, BOX_Y0, BOX_W, BOX_H);
  const sw = imgData.width;
  const sh = imgData.height;

  const botSpan = measureOpaqueHorizontalSpan(imgData.data, sw, sh - 6) ?? [
    CANONICAL_TUBE_LEFT,
    CANONICAL_TUBE_RIGHT,
  ];
  const rightSpan = measureOpaqueVerticalSpan(imgData.data, sw, sh, sw - 6) ?? [
    CANONICAL_TUBE_LEFT,
    CANONICAL_TUBE_RIGHT,
  ];

  // Measure actual 45-degree outer elbow distance from inner corner pivot (1, 1)
  let maxDiagNorm = CANONICAL_TUBE_RIGHT;
  const diagSteps = Math.min(sw, sh);
  for (let d = 0; d < diagSteps; d++) {
    const sx = Math.max(0, sw - 1 - Math.round((d * sw) / diagSteps));
    const sy = Math.max(0, sh - 1 - Math.round((d * sh) / diagSteps));
    if (imgData.data[(sy * sw + sx) * 4 + 3] > 128) {
      const dx = 1 - sx / (sw - 1);
      const dy = 1 - sy / (sh - 1);
      maxDiagNorm = Math.max(maxDiagNorm, Math.hypot(dx, dy));
    }
  }
  const elbowScale = Math.max(1, Math.min(1.45, maxDiagNorm / CANONICAL_TUBE_RIGHT));

  const bL = botSpan[0];
  const bW = Math.max(0.08, botSpan[1] - botSpan[0]);
  const rT = rightSpan[0];
  const rH = Math.max(0.08, rightSpan[1] - rightSpan[0]);
  const dstSpan = CANONICAL_TUBE_RIGHT - CANONICAL_TUBE_LEFT;

  const out = document.createElement('canvas');
  out.width = CANONICAL_TILE_PX;
  out.height = CANONICAL_TILE_PX;
  const oCtx = out.getContext('2d')!;
  const dstData = oCtx.createImageData(CANONICAL_TILE_PX, CANONICAL_TILE_PX);
  const dd = dstData.data;

  for (let y = 0; y < CANONICAL_TILE_PX; y++) {
    const v = y / (CANONICAL_TILE_PX - 1);
    for (let x = 0; x < CANONICAL_TILE_PX; x++) {
      const u = x / (CANONICAL_TILE_PX - 1);

      // Radially pull boxy outer 45-degree corner elbow to a true CANONICAL_TUBE_RIGHT arc around pivot (1, 1)
      const dx = 1 - u;
      const dy = 1 - v;
      const r = Math.hypot(dx, dy);
      let uArc = u;
      let vArc = v;
      if (r > 0.001 && elbowScale > 1.01) {
        const bell = (2 * dx * dy) / (r * r); // 0 on bottom & right exit edges, 1 at 45deg
        const radialZone = smoothstep(0.24, CANONICAL_TUBE_RIGHT, r);
        const pull = 1 + (elbowScale - 1) * bell * radialZone;
        uArc = 1 - dx * pull;
        vArc = 1 - dy * pull;
      }

      const wBot = smoothstep(0.24, 1.0, vArc);
      const wRight = smoothstep(0.24, 1.0, uArc);

      const mappedU = bL + ((uArc - CANONICAL_TUBE_LEFT) / dstSpan) * bW;
      const mappedV = rT + ((vArc - CANONICAL_TUBE_LEFT) / dstSpan) * rH;

      const su = uArc * (1 - wBot) + mappedU * wBot;
      const sv = vArc * (1 - wRight) + mappedV * wRight;

      const [rCol, gCol, bCol, aCol] = sampleBilinearPremultiplied(
        imgData.data,
        sw,
        sh,
        su * (sw - 1),
        sv * (sh - 1)
      );
      const p = (y * CANONICAL_TILE_PX + x) * 4;
      dd[p] = rCol;
      dd[p + 1] = gCol;
      dd[p + 2] = bCol;
      dd[p + 3] = aCol;
    }
  }
  oCtx.putImageData(dstData, 0, 0);
  return { canvas: out, width: CANONICAL_TILE_PX, height: CANONICAL_TILE_PX, cellHeightRatio: 1 };
}

function buildTailTile(img: HTMLImageElement): SnakeSpriteAsset {
  const { imgData } = extractNormalizedRegion(img, BOX_X0, BOX_Y0, BOX_W, BOX_H);
  const canvas = warpHorizontalSpanToCanonical(
    imgData,
    CANONICAL_TILE_PX,
    CANONICAL_TILE_PX,
    {
      targetLeft: CANONICAL_TUBE_LEFT,
      targetRight: CANONICAL_TUBE_RIGHT,
      // Smoothly match canonical tube width along the top 38% of the tail so joints align 1:1
      influenceAtRow: (v) => smoothstep(0.38, 0.0, v),
      measureRowY: 6,
    }
  );
  return { canvas, width: CANONICAL_TILE_PX, height: CANONICAL_TILE_PX, cellHeightRatio: 1 };
}

function buildClosedHeadTile(img: HTMLImageElement): SnakeSpriteAsset {
  const overhangPxNorm = Math.round(BOX_H * HEAD_OVERHANG_RATIO);
  const sy = BOX_Y0 - overhangPxNorm;
  const sh = BOX_H + overhangPxNorm;
  const outH = Math.round(CANONICAL_TILE_PX * (1 + HEAD_OVERHANG_RATIO));

  const { imgData } = extractNormalizedRegion(img, BOX_X0, sy, BOX_W, sh, 'head');
  const canvas = warpHorizontalSpanToCanonical(imgData, CANONICAL_TILE_PX, outH, {
    targetLeft: CANONICAL_TUBE_LEFT,
    targetRight: CANONICAL_TUBE_RIGHT,
    influenceAtRow: (v) => smoothstep(0.72, 1.0, v),
    measureRowY: imgData.height - 6,
  });

  return {
    canvas,
    width: CANONICAL_TILE_PX,
    height: outH,
    cellHeightRatio: 1 / (1 + HEAD_OVERHANG_RATIO),
  };
}

function buildImpactHeadTile(img: HTMLImageElement): SnakeSpriteAsset {
  // Flattened impact head has wider cheeks (x=263..760) & stars above (y=189..267)
  // Keep exact horizontal symmetry around center x=512 so neck aligns 1:1 with body!
  const sidePadNorm = 76; // 318 - 76 = 242 .. 706 + 76 = 782 -> width = 540
  const sx = BOX_X0 - sidePadNorm;
  const sw = BOX_W + sidePadNorm * 2;
  const overhangPxNorm = Math.round(BOX_H * HEAD_OVERHANG_RATIO);
  const sy = BOX_Y0 - overhangPxNorm;
  const sh = BOX_H + overhangPxNorm;

  const cellWidthRatio = sw / BOX_W;
  const outW = Math.round(CANONICAL_TILE_PX * cellWidthRatio);
  const outH = Math.round(CANONICAL_TILE_PX * (1 + HEAD_OVERHANG_RATIO));

  // Target neck span inside the wider [sx .. sx+sw] crop
  const padRatio = sidePadNorm / sw;
  const cellSpanRatio = BOX_W / sw;
  const neckLeft = padRatio + CANONICAL_TUBE_LEFT * cellSpanRatio;
  const neckRight = padRatio + CANONICAL_TUBE_RIGHT * cellSpanRatio;

  const { imgData } = extractNormalizedRegion(img, sx, sy, sw, sh, 'impact');
  const canvas = warpHorizontalSpanToCanonical(imgData, outW, outH, {
    targetLeft: neckLeft,
    targetRight: neckRight,
    influenceAtRow: (v) => smoothstep(0.76, 1.0, v),
    measureRowY: imgData.height - 6,
  });

  return {
    canvas,
    width: outW,
    height: outH,
    cellHeightRatio: 1 / (1 + HEAD_OVERHANG_RATIO),
    cellWidthRatio,
  };
}

/**
 * Crafts a clean, art-matched wide-open mouth anticipation pose directly from the snake's
 * closed head scales, shading, and #2c4251 line weight without duplicate nostrils.
 */
function buildOpenMouthHeadTile(closedHead: SnakeSpriteAsset): SnakeSpriteAsset {
  const c = document.createElement('canvas');
  c.width = closedHead.width;
  c.height = closedHead.height;
  const ctx = c.getContext('2d');
  if (!ctx) return closedHead;

  const w = closedHead.width;
  const h = closedHead.height;
  const cx = w * 0.5;
  const cellTopY = h * (1 - closedHead.cellHeightRatio);

  ctx.drawImage(closedHead.canvas, 0, 0);

  // Cleanly erase only the forked tongue tip protruding above snout
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillRect(0, 0, w, cellTopY + h * 0.025);
  ctx.restore();

  ctx.save();
  const mouthCenterY = cellTopY + h * 0.044;
  const mouthRx = w * 0.162;
  const mouthRy = h * 0.088;

  // Soft cel-shaded upper snout arch seamlessly matching head's mint-lime scale palette
  const jawGrad = ctx.createLinearGradient(cx, mouthCenterY - mouthRy * 1.4, cx, mouthCenterY + mouthRy);
  jawGrad.addColorStop(0, '#aee980');
  jawGrad.addColorStop(0.55, '#82db9c');
  jawGrad.addColorStop(1, '#58c2b9');
  ctx.fillStyle = jawGrad;
  ctx.strokeStyle = '#2c4251';
  ctx.lineWidth = Math.max(3, w * 0.017);
  ctx.beginPath();
  ctx.ellipse(cx, mouthCenterY - mouthRy * 0.18, mouthRx * 1.12, mouthRy * 1.1, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Wide cartoon open mouth cavity (deep plum + crisp #2c4251 lip contour)
  ctx.fillStyle = '#471028';
  ctx.beginPath();
  ctx.ellipse(cx, mouthCenterY + h * 0.008, mouthRx * 0.94, mouthRy * 0.86, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(2.8, w * 0.016);
  ctx.strokeStyle = '#2c4251';
  ctx.stroke();

  // Clipped interior cute rounded tongue & glossy highlight
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, mouthCenterY + h * 0.008, mouthRx * 0.9, mouthRy * 0.8, 0, 0, Math.PI * 2);
  ctx.clip();

  const tongueGrad = ctx.createLinearGradient(cx, mouthCenterY, cx, mouthCenterY + mouthRy);
  tongueGrad.addColorStop(0, '#fda4af');
  tongueGrad.addColorStop(0.55, '#fb7185');
  tongueGrad.addColorStop(1, '#e11d48');
  ctx.fillStyle = tongueGrad;
  ctx.beginPath();
  ctx.ellipse(cx, mouthCenterY + mouthRy * 0.5, mouthRx * 0.7, mouthRy * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(159, 18, 57, 0.45)';
  ctx.lineWidth = Math.max(1.5, w * 0.008);
  ctx.beginPath();
  ctx.moveTo(cx, mouthCenterY + mouthRy * 0.14);
  ctx.lineTo(cx, mouthCenterY + mouthRy * 0.72);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.beginPath();
  ctx.ellipse(cx - mouthRx * 0.42, mouthCenterY - mouthRy * 0.25, w * 0.016, h * 0.01, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
  return {
    canvas: c,
    width: closedHead.width,
    height: closedHead.height,
    cellHeightRatio: closedHead.cellHeightRatio,
  };
}

function buildFlaskSprite(img: HTMLImageElement): SnakeSpriteAsset {
  const target = CANONICAL_TILE_PX;
  const work = document.createElement('canvas');
  work.width = 512;
  work.height = 512;
  const wCtx = work.getContext('2d', { willReadFrequently: true })!;
  wCtx.drawImage(img, 0, 0, 512, 512);
  const imgData = wCtx.getImageData(0, 0, 512, 512);
  removeBorderWhiteBackground(imgData.data, 512, 512);
  wCtx.putImageData(imgData, 0, 0);

  let minX = 512;
  let minY = 512;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      if (imgData.data[(y * 512 + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = 511;
    maxY = 511;
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const maxDim = Math.max(bw, bh);
  const drawScale = (target * 0.88) / maxDim;
  const dw = bw * drawScale;
  const dh = bh * drawScale;

  const out = document.createElement('canvas');
  out.width = target;
  out.height = target;
  const oCtx = out.getContext('2d')!;
  oCtx.drawImage(
    work,
    minX,
    minY,
    bw,
    bh,
    (target - dw) / 2,
    (target - dh) / 2,
    dw,
    dh
  );
  return { canvas: out, width: target, height: target, cellHeightRatio: 1 };
}

function buildBoardGridCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = NORM_SIZE;
  out.height = NORM_SIZE;
  const ctx = out.getContext('2d')!;
  const scaleX = (img.naturalWidth || NORM_SIZE) / NORM_SIZE;
  const scaleY = (img.naturalHeight || NORM_SIZE) / NORM_SIZE;
  // Crop strictly along the outer grid border lines (19..1004) so the 12x12 inner squares match 1:1!
  ctx.drawImage(
    img,
    GRID_CROP_X * scaleX,
    GRID_CROP_Y * scaleY,
    GRID_CROP_SIZE * scaleX,
    GRID_CROP_SIZE * scaleY,
    0,
    0,
    NORM_SIZE,
    NORM_SIZE
  );
  return out;
}

function createFallbackTile(color: string, label: string): SnakeSpriteAsset {
  const c = document.createElement('canvas');
  c.width = CANONICAL_TILE_PX;
  c.height = CANONICAL_TILE_PX;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(48, 0, CANONICAL_TILE_PX - 96, CANONICAL_TILE_PX);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, CANONICAL_TILE_PX / 2, CANONICAL_TILE_PX / 2);
  }
  return { canvas: c, width: CANONICAL_TILE_PX, height: CANONICAL_TILE_PX, cellHeightRatio: 1 };
}

function isCountdownOuterBackdrop(r: number, g: number, b: number): boolean {
  const minC = Math.min(r, g, b);
  const maxC = Math.max(r, g, b);
  // Strip outer pure white AND soft pale-cyan ground shadow oval while stopping cleanly at the dark slate outline
  return (minC >= 214 && maxC - minC <= 38) || (minC >= 186 && b >= r && maxC - minC <= 64);
}

function buildCountdownSpriteDataUrl(
  img: HTMLImageElement | null,
  fallbackSrc: string
): string {
  if (!img) return fallbackSrc;
  const workSize = 512;
  const work = document.createElement('canvas');
  work.width = workSize;
  work.height = workSize;
  const wCtx = work.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return fallbackSrc;

  wCtx.drawImage(img, 0, 0, workSize, workSize);
  const imgData = wCtx.getImageData(0, 0, workSize, workSize);
  const data = imgData.data;
  const total = workSize * workSize;
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (idx: number) => {
    if (idx < 0 || idx >= total || isBg[idx]) return;
    const p = idx * 4;
    if (data[p + 3] < 20 || isCountdownOuterBackdrop(data[p], data[p + 1], data[p + 2])) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < workSize; x++) {
    tryEnqueue(x);
    tryEnqueue((workSize - 1) * workSize + x);
  }
  for (let y = 1; y < workSize - 1; y++) {
    tryEnqueue(y * workSize);
    tryEnqueue(y * workSize + (workSize - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % workSize;
    const y = (idx - x) / workSize;
    if (x > 0) tryEnqueue(idx - 1);
    if (x < workSize - 1) tryEnqueue(idx + 1);
    if (y > 0) tryEnqueue(idx - workSize);
    if (y < workSize - 1) tryEnqueue(idx + workSize);
  }

  for (let i = 0; i < total; i++) {
    if (isBg[i]) {
      const p = i * 4;
      data[p] = 28;
      data[p + 1] = 55;
      data[p + 2] = 69;
      data[p + 3] = 0;
    }
  }

  // Soft 1-pass border defringe against dark outline #1c3745
  for (let y = 1; y < workSize - 1; y++) {
    for (let x = 1; x < workSize - 1; x++) {
      const idx = y * workSize + x;
      const p = idx * 4;
      if (data[p + 3] === 0) continue;
      const bordersTrans =
        data[(idx - 1) * 4 + 3] < 32 ||
        data[(idx + 1) * 4 + 3] < 32 ||
        data[(idx - workSize) * 4 + 3] < 32 ||
        data[(idx + workSize) * 4 + 3] < 32;
      if (!bordersTrans) continue;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const lum = (r + g + b) / 3;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (lum > 180 && sat <= 56) {
        const factor = Math.max(0, Math.min(1, (226 - lum) / 48));
        data[p + 3] = Math.round(data[p + 3] * factor);
        data[p] = Math.round(r * factor + 28 * (1 - factor));
        data[p + 1] = Math.round(g * factor + 55 * (1 - factor));
        data[p + 2] = Math.round(b * factor + 69 * (1 - factor));
      }
    }
  }

  wCtx.putImageData(imgData, 0, 0);

  let minX = workSize;
  let minY = workSize;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < workSize; y++) {
    for (let x = 0; x < workSize; x++) {
      if (data[(y * workSize + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return fallbackSrc;

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const outSize = 320;
  const maxDim = Math.max(bw, bh);
  const scale = (outSize * 0.9) / maxDim;
  const dw = bw * scale;
  const dh = bh * scale;

  const out = document.createElement('canvas');
  out.width = outSize;
  out.height = outSize;
  const oCtx = out.getContext('2d');
  if (!oCtx) return fallbackSrc;
  oCtx.drawImage(
    work,
    minX,
    minY,
    bw,
    bh,
    (outSize - dw) / 2,
    (outSize - dh) / 2,
    dw,
    dh
  );
  try {
    return out.toDataURL('image/png');
  } catch {
    return fallbackSrc;
  }
}

let cachedPromise: Promise<LoadedSnakeSprites> | null = null;

export function preloadSnakeSprites(): Promise<LoadedSnakeSprites> {
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    const [
      headImg,
      impactImg,
      straightImg,
      cornerImg,
      tailImg,
      flaskImg,
      gridImg,
      count1Img,
      count2Img,
      count3Img,
    ] = await Promise.all([
      loadImageElement(SNAKE_ART_ASSETS.head).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.headImpact).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.straight).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.corner).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.tail).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.flask).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.boardGrid).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.count1).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.count2).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.count3).catch(() => null),
      loadImageElement(SNAKE_ART_ASSETS.jungleBg).catch(() => null),
    ]);

    const headClosed = headImg
      ? buildClosedHeadTile(headImg)
      : createFallbackTile('#4ade80', 'Kopf');
    const headOpen = buildOpenMouthHeadTile(headClosed);
    const headImpact = impactImg
      ? buildImpactHeadTile(impactImg)
      : headClosed;
    const straight = straightImg
      ? buildStraightTile(straightImg)
      : createFallbackTile('#2dd4bf', 'Body');
    const corner = cornerImg
      ? buildCornerTile(cornerImg)
      : createFallbackTile('#14b8a6', 'Kurve');
    const tail = tailImg
      ? buildTailTile(tailImg)
      : createFallbackTile('#0d9488', 'Schwanz');
    const flask = flaskImg
      ? buildFlaskSprite(flaskImg)
      : createFallbackTile('#a855f7', 'Kolben');
    const boardGrid = gridImg ? buildBoardGridCanvas(gridImg) : null;
    const countdownUrls = {
      1: buildCountdownSpriteDataUrl(count1Img, SNAKE_ART_ASSETS.count1),
      2: buildCountdownSpriteDataUrl(count2Img, SNAKE_ART_ASSETS.count2),
      3: buildCountdownSpriteDataUrl(count3Img, SNAKE_ART_ASSETS.count3),
    };

    return {
      headClosed,
      headOpen,
      headImpact,
      straight,
      corner,
      tail,
      flask,
      boardGrid,
      countdownUrls,
    };
  })();

  return cachedPromise;
}
