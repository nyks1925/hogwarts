import {useCallback, useEffect, useRef} from 'react';
import type {CSSProperties, PointerEvent as ReactPointerEvent} from 'react';
import {
  DRAWING_INK_COLORS,
  generateAnnotationId,
  getHighlightSwatch,
  isHighlightColor,
} from '../lib/annotationStore';
import {getHighlighterCursorCss} from '../lib/highlights';
import type {
  DrawingPenType,
  DrawingStroke,
  DrawingStrokeColor,
  DrawingStrokeWidth,
  DrawingToolMode,
  NormalizedStrokePoint,
} from '../types';

interface FreehandSketchLayerProps {
  active: boolean;
  strokes: DrawingStroke[];
  penType: DrawingPenType;
  color: DrawingStrokeColor;
  strokeWidth: DrawingStrokeWidth;
  toolMode: DrawingToolMode;
  isDarkSurface: boolean;
  onAddStroke: (stroke: DrawingStroke) => void;
  onRemoveStrokes: (ids: string[]) => void;
  className?: string;
  ariaLabel?: string;
}

const INK_WIDTH_PX_MAP: Record<DrawingStrokeWidth, number> = {
  1: 1.8,
  2: 3.3,
  3: 5.5,
};

const MARKER_WIDTH_PX_MAP: Record<DrawingStrokeWidth, number> = {
  1: 14,
  2: 22,
  3: 34,
};

function getStrokeColorHex(
  penType: DrawingPenType,
  color: DrawingStrokeColor,
  isDarkSurface: boolean,
): string {
  if (isHighlightColor(color)) {
    return getHighlightSwatch(color);
  }
  const entry = DRAWING_INK_COLORS.find((c) => c.id === color) ?? DRAWING_INK_COLORS[0];
  if (penType === 'marker') {
    return isDarkSurface ? entry.darkSurfaceHex : entry.hex;
  }
  return isDarkSurface ? entry.darkSurfaceHex : entry.hex;
}

function getStrokeRenderStyle(
  penType: DrawingPenType,
  color: DrawingStrokeColor,
  width: DrawingStrokeWidth,
  isDarkSurface: boolean,
): {strokeStyle: string; lineWidth: number; globalAlpha: number} {
  const strokeStyle = getStrokeColorHex(penType, color, isDarkSurface);

  if (penType === 'marker') {
    return {
      strokeStyle,
      lineWidth: MARKER_WIDTH_PX_MAP[width] ?? 22,
      globalAlpha: isDarkSurface ? 0.42 : 0.45,
    };
  }

  const base = INK_WIDTH_PX_MAP[width] ?? 3.3;
  if (penType === 'pencil') {
    return {
      strokeStyle,
      lineWidth: Math.max(1.1, base * 0.68),
      globalAlpha: 0.78,
    };
  }
  return {
    strokeStyle,
    lineWidth: base * 1.15,
    globalAlpha: 0.96,
  };
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawingStroke,
  canvasWidth: number,
  canvasHeight: number,
  isDarkSurface: boolean,
): void {
  if (stroke.points.length === 0 || canvasWidth <= 0 || canvasHeight <= 0) return;
  const pts = stroke.points.map((p) => ({x: p.x * canvasWidth, y: p.y * canvasHeight}));
  const {strokeStyle, lineWidth, globalAlpha} = getStrokeRenderStyle(
    stroke.penType,
    stroke.color,
    stroke.width,
    isDarkSurface,
  );

  ctx.save();
  ctx.globalAlpha = globalAlpha;
  ctx.strokeStyle = strokeStyle;
  ctx.fillStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, Math.max(1, lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i += 1) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  ctx.stroke();
  ctx.restore();
}

function distancePointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function FreehandSketchLayer({
  active,
  strokes,
  penType,
  color,
  strokeWidth,
  toolMode,
  isDarkSurface,
  onAddStroke,
  onRemoveStrokes,
  className = '',
  ariaLabel = 'Sayfa çizim ve fosforlu katmanı',
}: FreehandSketchLayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const markerCanvasRef = useRef<HTMLCanvasElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef({width: 0, height: 0});

  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const isDarkRef = useRef(isDarkSurface);
  isDarkRef.current = isDarkSurface;
  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;
  const penTypeRef = useRef(penType);
  penTypeRef.current = penType;
  const colorRef = useRef(color);
  colorRef.current = color;
  const strokeWidthRef = useRef(strokeWidth);
  strokeWidthRef.current = strokeWidth;

  const draftStrokeRef = useRef<{
    id: string;
    pointerId: number;
    penType: DrawingPenType;
    color: DrawingStrokeColor;
    width: DrawingStrokeWidth;
    points: NormalizedStrokePoint[];
  } | null>(null);
  const erasingPointerRef = useRef<number | null>(null);

  const redrawCanvas = useCallback(() => {
    const markerCanvas = markerCanvasRef.current;
    const inkCanvas = inkCanvasRef.current;
    if (!markerCanvas || !inkCanvas) return;
    const {width, height} = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.floor(width * dpr));
    const targetH = Math.max(1, Math.floor(height * dpr));

    if (markerCanvas.width !== targetW || markerCanvas.height !== targetH) {
      markerCanvas.width = targetW;
      markerCanvas.height = targetH;
    }
    if (inkCanvas.width !== targetW || inkCanvas.height !== targetH) {
      inkCanvas.width = targetW;
      inkCanvas.height = targetH;
    }

    const markerCtx = markerCanvas.getContext('2d');
    const inkCtx = inkCanvas.getContext('2d');
    if (!markerCtx || !inkCtx) return;

    markerCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    markerCtx.clearRect(0, 0, width, height);
    inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    inkCtx.clearRect(0, 0, width, height);

    for (const s of strokesRef.current) {
      const targetCtx = s.penType === 'marker' ? markerCtx : inkCtx;
      drawSmoothStroke(targetCtx, s, width, height, isDarkRef.current);
    }

    const draft = draftStrokeRef.current;
    if (draft && draft.points.length > 0) {
      const targetCtx = draft.penType === 'marker' ? markerCtx : inkCtx;
      drawSmoothStroke(
        targetCtx,
        {
          id: draft.id,
          penType: draft.penType,
          color: draft.color,
          width: draft.width,
          points: draft.points,
          createdAt: 0,
        },
        width,
        height,
        isDarkRef.current,
      );
    }
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      sizeRef.current = {width: rect.width, height: rect.height};
      redrawCanvas();
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [redrawCanvas]);

  useEffect(() => {
    redrawCanvas();
  }, [isDarkSurface, redrawCanvas, strokes]);

  const toNormalizedPoint = useCallback((clientX: number, clientY: number): NormalizedStrokePoint | null => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  }, []);

  const eraseAtClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const hitIds: string[] = [];

      for (const s of strokesRef.current) {
        const halfStroke =
          s.penType === 'marker'
            ? (MARKER_WIDTH_PX_MAP[s.width] ?? 22) * 0.55
            : (INK_WIDTH_PX_MAP[s.width] ?? 3) * 1.5;
        const hitThreshold = Math.max(14, halfStroke + 10);
        const pts = s.points;
        let hit = false;
        if (pts.length === 1) {
          const d = Math.hypot(px - pts[0].x * rect.width, py - pts[0].y * rect.height);
          if (d <= hitThreshold) hit = true;
        } else {
          for (let i = 0; i < pts.length - 1; i += 1) {
            const d = distancePointToSegment(
              px,
              py,
              pts[i].x * rect.width,
              pts[i].y * rect.height,
              pts[i + 1].x * rect.width,
              pts[i + 1].y * rect.height,
            );
            if (d <= hitThreshold) {
              hit = true;
              break;
            }
          }
        }
        if (hit) hitIds.push(s.id);
      }

      if (hitIds.length > 0) {
        onRemoveStrokes(hitIds);
      }
    },
    [onRemoveStrokes],
  );

  const startStroke = useCallback(
    (clientX: number, clientY: number, pointerId: number) => {
      if (toolModeRef.current === 'eraser') {
        erasingPointerRef.current = pointerId;
        eraseAtClientPoint(clientX, clientY);
        return;
      }
      const pt = toNormalizedPoint(clientX, clientY);
      if (!pt) return;
      draftStrokeRef.current = {
        id: generateAnnotationId('ink'),
        pointerId,
        penType: penTypeRef.current,
        color: colorRef.current,
        width: strokeWidthRef.current,
        points: [pt],
      };
      redrawCanvas();
    },
    [eraseAtClientPoint, redrawCanvas, toNormalizedPoint],
  );

  const moveStroke = useCallback(
    (clientX: number, clientY: number, pointerId: number) => {
      if (erasingPointerRef.current === pointerId) {
        eraseAtClientPoint(clientX, clientY);
        return;
      }
      const draft = draftStrokeRef.current;
      if (!draft || draft.pointerId !== pointerId) return;
      const pt = toNormalizedPoint(clientX, clientY);
      if (!pt) return;

      const last = draft.points[draft.points.length - 1];
      const {width, height} = sizeRef.current;
      const distPx = Math.hypot((pt.x - last.x) * width, (pt.y - last.y) * height);
      if (distPx < 1.5) return;

      draft.points.push(pt);
      redrawCanvas();
    },
    [eraseAtClientPoint, redrawCanvas, toNormalizedPoint],
  );

  const endStroke = useCallback(
    (pointerId: number, clientX?: number, clientY?: number) => {
      if (erasingPointerRef.current === pointerId) {
        if (typeof clientX === 'number' && typeof clientY === 'number') {
          eraseAtClientPoint(clientX, clientY);
        }
        erasingPointerRef.current = null;
        return;
      }
      const draft = draftStrokeRef.current;
      if (!draft || draft.pointerId !== pointerId) return;
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        const pt = toNormalizedPoint(clientX, clientY);
        if (pt) {
          const last = draft.points[draft.points.length - 1];
          if (Math.abs(pt.x - last.x) > 0.0005 || Math.abs(pt.y - last.y) > 0.0005) {
            draft.points.push(pt);
          }
        }
      }
      draftStrokeRef.current = null;
      const completed: DrawingStroke = {
        id: draft.id,
        penType: draft.penType,
        color: draft.color,
        width: draft.width,
        points: draft.points,
        createdAt: Date.now(),
      };
      onAddStroke(completed);
      redrawCanvas();
    },
    [eraseAtClientPoint, onAddStroke, redrawCanvas, toNormalizedPoint],
  );

  // Touch event guards for iPad/Safari so finger drawing never scrolls or triggers page turns
  useEffect(() => {
    if (!active) return;
    const el = containerRef.current;
    if (!el) return;

    const onTouchStart = (e: globalThis.TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      const t = e.touches[0];
      startStroke(t.clientX, t.clientY, -1);
    };
    const onTouchMove = (e: globalThis.TouchEvent) => {
      if (draftStrokeRef.current?.pointerId !== -1 && erasingPointerRef.current !== -1) return;
      e.preventDefault();
      e.stopPropagation();
      const t = e.touches[0];
      if (t) moveStroke(t.clientX, t.clientY, -1);
    };
    const onTouchEnd = (e: globalThis.TouchEvent) => {
      if (draftStrokeRef.current?.pointerId !== -1 && erasingPointerRef.current !== -1) return;
      e.preventDefault();
      e.stopPropagation();
      const t = e.changedTouches[0];
      endStroke(-1, t?.clientX, t?.clientY);
    };

    el.addEventListener('touchstart', onTouchStart, {capture: true, passive: false});
    el.addEventListener('touchmove', onTouchMove, {capture: true, passive: false});
    el.addEventListener('touchend', onTouchEnd, {capture: true, passive: false});
    el.addEventListener('touchcancel', onTouchEnd, {capture: true, passive: false});
    return () => {
      el.removeEventListener('touchstart', onTouchStart, {capture: true});
      el.removeEventListener('touchmove', onTouchMove, {capture: true});
      el.removeEventListener('touchend', onTouchEnd, {capture: true});
      el.removeEventListener('touchcancel', onTouchEnd, {capture: true});
    };
  }, [active, endStroke, moveStroke, startStroke]);

  useEffect(() => {
    if (!active) {
      draftStrokeRef.current = null;
      erasingPointerRef.current = null;
      redrawCanvas();
      return;
    }

    const onWinMove = (e: PointerEvent) => {
      if (draftStrokeRef.current?.pointerId === e.pointerId || erasingPointerRef.current === e.pointerId) {
        moveStroke(e.clientX, e.clientY, e.pointerId);
      }
    };
    const onWinUp = (e: PointerEvent) => {
      if (draftStrokeRef.current?.pointerId === e.pointerId || erasingPointerRef.current === e.pointerId) {
        endStroke(e.pointerId, e.clientX, e.clientY);
      }
    };
    window.addEventListener('pointermove', onWinMove, {passive: true});
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  }, [active, endStroke, moveStroke, redrawCanvas]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!active) return;
    if (e.pointerType === 'touch' && 'ontouchstart' in window) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    startStroke(e.clientX, e.clientY, e.pointerId);
  };

  const activeCursor = !active
    ? undefined
    : toolMode === 'eraser'
      ? getHighlighterCursorCss('eraser', 'yellow')
      : penType === 'marker'
        ? getHighlighterCursorCss('brush', isHighlightColor(color) ? color : 'yellow')
        : 'crosshair';

  const markerBlendMode = (isDarkSurface ? 'screen' : 'multiply') as CSSProperties['mixBlendMode'];

  return (
    <div
      ref={containerRef}
      data-freehand-layer={active ? 'active' : 'passive'}
      aria-label={active ? ariaLabel : undefined}
      onPointerDown={active ? handlePointerDown : undefined}
      onClick={active ? (e) => e.stopPropagation() : undefined}
      className={`absolute inset-0 ${
        active ? 'z-[28] pointer-events-auto touch-none' : 'z-[22] pointer-events-none'
      } ${className}`}
      style={{
        pointerEvents: active ? 'auto' : 'none',
        cursor: activeCursor,
      }}
    >
      {/* Dedicated translucent highlighter canvas so text underneath stays sharp */}
      <canvas
        ref={markerCanvasRef}
        data-freehand-canvas="marker"
        className="absolute inset-0 w-full h-full block pointer-events-none"
        style={{
          pointerEvents: 'none',
          mixBlendMode: markerBlendMode,
        }}
      />
      {/* Crisp ink canvas (pencil & gel pen) above highlighter strokes */}
      <canvas
        ref={inkCanvasRef}
        data-freehand-canvas="ink"
        className="absolute inset-0 w-full h-full block pointer-events-none"
        style={{pointerEvents: 'none'}}
      />
    </div>
  );
}
