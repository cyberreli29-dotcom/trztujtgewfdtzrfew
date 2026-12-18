import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTailMotionPose,
  createInitialSnakeState,
  enqueueSnakeDirection,
  resolveCountdownDigit,
  resolveSegmentPose,
  shouldOpenMouthTowardFood,
  SNAKE_DEFAULT_CONFIG,
  SNAKE_QUIZ_COUNTDOWN_STEP_SEC,
  SNAKE_QUIZ_COUNTDOWN_TOTAL_SEC,
  stepSnakeSwipeGesture,
  stepSnakeTick,
  type GridPoint,
  type SnakeDirection,
} from './snakeEngine';

test('initial snake state spawns 12x12 grid, valid 3-segment snake, and non-overlapping Erlenmeyer food', () => {
  const s = createInitialSnakeState({}, () => 0.25);
  assert.equal(SNAKE_DEFAULT_CONFIG.cols, 12);
  assert.equal(SNAKE_DEFAULT_CONFIG.rows, 12);
  assert.equal(s.cols, 12);
  assert.equal(s.rows, 12);
  assert.equal(s.alive, true);
  assert.equal(s.segments.length, 3);
  assert.equal(s.dir, 'RIGHT');
  assert.equal(s.flasksEaten, 0);
  const overlaps = s.segments.some(
    (seg) => seg.x === s.food.x && seg.y === s.food.y
  );
  assert.equal(overlaps, false);
});

test('enqueueSnakeDirection strictly blocks 180-degree reversal across all 4 headings and queued turns', () => {
  const pairs: Array<[SnakeDirection, SnakeDirection]> = [
    ['RIGHT', 'LEFT'],
    ['LEFT', 'RIGHT'],
    ['UP', 'DOWN'],
    ['DOWN', 'UP'],
  ];

  for (const [heading, opposite] of pairs) {
    let s = { ...createInitialSnakeState(), dir: heading, turnQueue: [] as SnakeDirection[] };
    s = enqueueSnakeDirection(s, opposite);
    assert.deepEqual(s.turnQueue, [], `Must block immediate ${heading} -> ${opposite}`);
  }

  // Rapid W then S while heading RIGHT keeps ONLY ['UP'] and rejects opposing ['DOWN']
  let s = createInitialSnakeState();
  s = enqueueSnakeDirection(s, 'UP');
  s = enqueueSnakeDirection(s, 'DOWN');
  assert.deepEqual(s.turnQueue, ['UP']);

  // Valid L-turn U-turn queue (UP then LEFT) buffers safely up to capacity 2
  s = enqueueSnakeDirection(s, 'LEFT');
  assert.deepEqual(s.turnQueue, ['UP', 'LEFT']);

  // Third turn beyond queue capacity 2 is ignored
  s = enqueueSnakeDirection(s, 'DOWN');
  assert.deepEqual(s.turnQueue, ['UP', 'LEFT']);
});

test('shouldOpenMouthTowardFood opens ONLY within 1..3 grid cells straight ahead', () => {
  const head = { x: 5, y: 6 };

  assert.equal(shouldOpenMouthTowardFood(head, 'RIGHT', { x: 6, y: 6 }), true);
  assert.equal(shouldOpenMouthTowardFood(head, 'RIGHT', { x: 7, y: 6 }), true);
  assert.equal(shouldOpenMouthTowardFood(head, 'RIGHT', { x: 8, y: 6 }), true);
  assert.equal(shouldOpenMouthTowardFood(head, 'RIGHT', { x: 9, y: 6 }), false);
  assert.equal(shouldOpenMouthTowardFood(head, 'RIGHT', { x: 7, y: 7 }), false);
  assert.equal(shouldOpenMouthTowardFood(head, 'RIGHT', { x: 3, y: 6 }), false);

  assert.equal(shouldOpenMouthTowardFood(head, 'UP', { x: 5, y: 3 }), true);
  assert.equal(shouldOpenMouthTowardFood(head, 'UP', { x: 5, y: 2 }), false);
  assert.equal(shouldOpenMouthTowardFood(head, 'UP', { x: 6, y: 5 }), false);
});

test('eating Erlenmeyer flask grows snake by +1 and triggers quiz every 5 flasks', () => {
  let s = createInitialSnakeState({}, () => 0);
  for (let i = 1; i <= 5; i++) {
    s = {
      ...s,
      food: { x: s.segments[0].x + 1, y: s.segments[0].y },
      dir: 'RIGHT',
      turnQueue: [],
    };
    const prevLen = s.segments.length;
    const res = stepSnakeTick(s, { quizEveryFlasks: 5 }, () => 0.5);
    s = res.state;
    assert.equal(res.ateFood, true);
    assert.equal(s.flasksEaten, i);
    assert.equal(s.segments.length, prevLen + 1);
    assert.equal(res.triggeredQuiz, i === 5);
  }
});

test('stepSnakeTick detects wall collision cleanly', () => {
  let s = createInitialSnakeState({ cols: 10, rows: 10 });
  s = {
    ...s,
    segments: [
      { x: 9, y: 5 },
      { x: 8, y: 5 },
      { x: 7, y: 5 },
    ],
    dir: 'RIGHT',
    turnQueue: [],
  };
  const res = stepSnakeTick(s);
  assert.equal(res.died, true);
  assert.equal(res.state.alive, false);
  assert.equal(res.state.deathReason, 'wall');
});

test('resolveSegmentPose returns seamless head, straight, corner, and tail rotations', () => {
  const segments = [
    { x: 5, y: 4 },
    { x: 4, y: 4 },
    { x: 4, y: 3 },
  ];
  assert.deepEqual(resolveSegmentPose(segments, 0, 'RIGHT'), {
    kind: 'head',
    rotationRad: Math.PI / 2,
  });
  assert.deepEqual(resolveSegmentPose(segments, 1, 'RIGHT'), {
    kind: 'corner',
    rotationRad: -Math.PI / 2,
  });
  assert.deepEqual(resolveSegmentPose(segments, 2, 'RIGHT'), {
    kind: 'tail',
    rotationRad: Math.PI,
  });
});

test('computeTailMotionPose sweeps cleanly along quarter-circle corner arcs and straight segments', () => {
  const cornerCases: Array<{
    name: string;
    prevTail: GridPoint;
    tailCurr: GridPoint;
    afterTail: GridPoint;
  }> = [
    { name: 'RIGHT->UP', prevTail: { x: 4, y: 5 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 5, y: 4 } },
    { name: 'RIGHT->DOWN', prevTail: { x: 4, y: 5 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 5, y: 6 } },
    { name: 'LEFT->UP', prevTail: { x: 6, y: 5 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 5, y: 4 } },
    { name: 'LEFT->DOWN', prevTail: { x: 6, y: 5 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 5, y: 6 } },
    { name: 'UP->RIGHT', prevTail: { x: 5, y: 6 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 6, y: 5 } },
    { name: 'UP->LEFT', prevTail: { x: 5, y: 6 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 4, y: 5 } },
    { name: 'DOWN->RIGHT', prevTail: { x: 5, y: 4 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 6, y: 5 } },
    { name: 'DOWN->LEFT', prevTail: { x: 5, y: 4 }, tailCurr: { x: 5, y: 5 }, afterTail: { x: 4, y: 5 } },
  ];

  for (const c of cornerCases) {
    const p0 = computeTailMotionPose(c.prevTail, c.tailCurr, c.afterTail, 0);
    const pMid = computeTailMotionPose(c.prevTail, c.tailCurr, c.afterTail, 0.5);
    const p1 = computeTailMotionPose(c.prevTail, c.tailCurr, c.afterTail, 1);

    assert.equal(p0.isCorner, true, c.name);
    assert.ok(p0.cornerPivot && pMid.cornerPivot && p1.cornerPivot, c.name);
    assert.ok(Math.abs(p0.centerX - (c.prevTail.x + 0.5)) < 1e-6, `${c.name} t=0 X`);
    assert.ok(Math.abs(p0.centerY - (c.prevTail.y + 0.5)) < 1e-6, `${c.name} t=0 Y`);
    assert.ok(Math.abs(p1.centerX - (c.tailCurr.x + 0.5)) < 1e-6, `${c.name} t=1 X`);
    assert.ok(Math.abs(p1.centerY - (c.tailCurr.y + 0.5)) < 1e-6, `${c.name} t=1 Y`);

    // Verify flat base center stays at exact 0.5 cell radius from cornerPivot across midpoint
    const fxMid = Math.sin(pMid.rotationRad);
    const fyMid = -Math.cos(pMid.rotationRad);
    const baseMidX = pMid.centerX + 0.5 * fxMid;
    const baseMidY = pMid.centerY + 0.5 * fyMid;
    const distFromPivot = Math.hypot(
      baseMidX - pMid.cornerPivot!.x,
      baseMidY - pMid.cornerPivot!.y
    );
    assert.ok(Math.abs(distFromPivot - 0.5) < 1e-6, `${c.name} radial radius at t=0.5`);
  }

  // Straight segment test
  const straightMid = computeTailMotionPose({ x: 3, y: 5 }, { x: 4, y: 5 }, { x: 5, y: 5 }, 0.5);
  assert.equal(straightMid.isCorner, false);
  assert.ok(Math.abs(straightMid.centerX - 4.0) < 1e-6);
  assert.ok(Math.abs(straightMid.centerY - 5.5) < 1e-6);
});

test('resolveCountdownDigit steps snappily from 3 -> 2 -> 1 -> null', () => {
  const step = SNAKE_QUIZ_COUNTDOWN_STEP_SEC;
  assert.equal(resolveCountdownDigit(SNAKE_QUIZ_COUNTDOWN_TOTAL_SEC), 3);
  assert.equal(resolveCountdownDigit(step * 2 + 0.01), 3);
  assert.equal(resolveCountdownDigit(step * 2), 2);
  assert.equal(resolveCountdownDigit(step + 0.01), 2);
  assert.equal(resolveCountdownDigit(step), 1);
  assert.equal(resolveCountdownDigit(0.01), 1);
  assert.equal(resolveCountdownDigit(0), null);
  assert.equal(resolveCountdownDigit(-0.2), null);
});

test('stepSnakeSwipeGesture triggers immediately at threshold and chains RIGHT -> DOWN continuously', () => {
  // Initial anchor
  let anchor = { x: 100, y: 200, hasTriggeredFirst: false };

  // Micro movement < 18px does not fire
  const micro = stepSnakeSwipeGesture(anchor, 110, 203);
  assert.equal(micro.direction, null);
  assert.equal(micro.anchor.hasTriggeredFirst, false);

  // Swipe DOWN >= 18px fires immediately without finger lift and re-anchors
  const downStep = stepSnakeSwipeGesture(micro.anchor, 102, 221);
  assert.equal(downStep.direction, 'DOWN');
  assert.equal(downStep.anchor.hasTriggeredFirst, true);
  assert.equal(downStep.anchor.x, 102);
  assert.equal(downStep.anchor.y, 221);
  anchor = downStep.anchor;

  // Small wobble < 24px chain threshold is ignored
  const wobble = stepSnakeSwipeGesture(anchor, 114, 225);
  assert.equal(wobble.direction, null);

  // Chained continuous flick RIGHT >= 24px fires RIGHT in same gesture
  const rightStep = stepSnakeSwipeGesture(wobble.anchor, 130, 224);
  assert.equal(rightStep.direction, 'RIGHT');
  assert.equal(rightStep.anchor.x, 130);
  assert.equal(rightStep.anchor.y, 224);

  // Also test UP and LEFT deltas
  assert.equal(
    stepSnakeSwipeGesture({ x: 100, y: 100, hasTriggeredFirst: false }, 98, 78).direction,
    'UP'
  );
  assert.equal(
    stepSnakeSwipeGesture({ x: 100, y: 100, hasTriggeredFirst: false }, 79, 104).direction,
    'LEFT'
  );
});


