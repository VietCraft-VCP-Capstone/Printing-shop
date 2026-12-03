import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

// Cùng hệ toạ độ với VietCraft: ảnh phôi được kéo giãn (fit: fill) về khung 800×800
// ở cả canvas thiết kế của người bán lẫn ảnh mockup, nên ở đây cũng phải hiển thị y hệt.
export const FRAME = 800;
const MIN = 20;
const SNAP_THRESHOLD = 8;

export interface Box { x: number; y: number; width: number; height: number }
type Handle = 'move' | 'draw' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

interface Props {
  image: string;
  box: Box;
  label: string;
  onChange: (box: Box) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function normalizeBox(raw: Box): Box {
  const width = clamp(Math.round(Number.isFinite(raw.width) ? raw.width : 250), MIN, FRAME);
  const height = clamp(Math.round(Number.isFinite(raw.height) ? raw.height : 330), MIN, FRAME);
  const x = clamp(Math.round(Number.isFinite(raw.x) ? raw.x : 0), 0, FRAME - width);
  const y = clamp(Math.round(Number.isFinite(raw.y) ? raw.y : 0), 0, FRAME - height);
  return { x, y, width, height };
}

/**
 * Kéo khung để di chuyển, kéo 4 góc / 4 cạnh để đổi kích thước,
 * hoặc kéo trực tiếp trên nền ảnh để vẽ nhanh vùng in mới (800×800).
 */
export default function PrintAreaEditor({ image, box: rawBox, label, onChange }: Props) {
  const box = normalizeBox(rawBox);
  const frameRef = useRef<HTMLDivElement>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const drag = useRef<{
    handle: Handle;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    start: Box;
    scale: number;
  } | null>(null);

  const begin = (handle: Handle) => (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (!rect.width) return;
    const scale = FRAME / rect.width;
    drag.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      originX: clamp((e.clientX - rect.left) * scale, 0, FRAME),
      originY: clamp((e.clientY - rect.top) * scale, 0, FRAME),
      start: { ...box },
      scale,
    };
    try {
      frame.setPointerCapture(e.pointerId);
    } catch {
      // Bỏ qua nếu trình duyệt không hỗ trợ capture trên element này
    }
  };

  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) * d.scale;
    const dy = (e.clientY - d.startY) * d.scale;
    const s = d.start;

    if (d.handle === 'draw') {
      const curX = clamp(d.originX + dx, 0, FRAME);
      const curY = clamp(d.originY + dy, 0, FRAME);
      const nx = Math.min(d.originX, curX);
      const ny = Math.min(d.originY, curY);
      const nw = Math.abs(curX - d.originX);
      const nh = Math.abs(curY - d.originY);
      if (nw < 10 && nh < 10) return;
      onChange({
        x: Math.round(nx),
        y: Math.round(ny),
        width: Math.max(MIN, Math.round(nw)),
        height: Math.max(MIN, Math.round(nh)),
      });
      return;
    }

    let { x, y, width, height } = s;
    let snapV = false;
    let snapH = false;

    if (d.handle === 'move') {
      x = clamp(s.x + dx, 0, FRAME - s.width);
      y = clamp(s.y + dy, 0, FRAME - s.height);
      const centerX = x + s.width / 2;
      const centerY = y + s.height / 2;
      if (Math.abs(centerX - FRAME / 2) <= SNAP_THRESHOLD) {
        x = FRAME / 2 - s.width / 2;
        snapV = true;
      }
      if (Math.abs(centerY - FRAME / 2) <= SNAP_THRESHOLD) {
        y = FRAME / 2 - s.height / 2;
        snapH = true;
      }
    } else {
      const right = s.x + s.width;
      const bottom = s.y + s.height;
      if (d.handle.includes('w')) { x = clamp(s.x + dx, 0, right - MIN); width = right - x; }
      if (d.handle.includes('e')) { width = clamp(s.width + dx, MIN, FRAME - s.x); }
      if (d.handle.includes('n')) { y = clamp(s.y + dy, 0, bottom - MIN); height = bottom - y; }
      if (d.handle.includes('s')) { height = clamp(s.height + dy, MIN, FRAME - s.y); }
    }

    setGuides(prev => (prev.v === snapV && prev.h === snapH ? prev : { v: snapV, h: snapH }));
    onChange({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) });
  };

  const end = (e: ReactPointerEvent) => {
    if (!drag.current) return;
    drag.current = null;
    setGuides({ v: false, h: false });
    try {
      if (frameRef.current?.hasPointerCapture(e.pointerId)) {
        frameRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Bỏ qua nếu pointer đã được giải phóng
    }
  };

  const onBoxKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') { e.preventDefault(); onChange({ ...box, x: clamp(box.x - step, 0, FRAME - box.width) }); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onChange({ ...box, x: clamp(box.x + step, 0, FRAME - box.width) }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); onChange({ ...box, y: clamp(box.y - step, 0, FRAME - box.height) }); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); onChange({ ...box, y: clamp(box.y + step, 0, FRAME - box.height) }); }
  };

  const pct = (v: number) => `${(v / FRAME) * 100}%`;

  const corner = (h: 'nw' | 'ne' | 'sw' | 'se', cls: string, cursor: string) => (
    <span
      onPointerDown={begin(h)}
      title="Kéo để đổi kích thước"
      className={`absolute z-20 w-3.5 h-3.5 bg-white border-2 border-violet-600 rounded-sm shadow-xs hover:scale-125 transition-transform ${cls}`}
      style={{ cursor, touchAction: 'none' }}
    />
  );

  const edge = (h: 'n' | 's' | 'e' | 'w', cls: string, cursor: string) => (
    <span
      onPointerDown={begin(h)}
      title="Kéo cạnh để đổi kích thước"
      className={`absolute z-10 ${cls}`}
      style={{ cursor, touchAction: 'none' }}
    />
  );

  return (
    <div
      ref={frameRef}
      onPointerDown={begin('draw')}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      className="relative w-full aspect-square rounded-xl border border-slate-300 bg-slate-100 overflow-hidden select-none cursor-crosshair"
      style={{ touchAction: 'none' }}
    >
      {image ? (
        <img src={image} alt="Ảnh phôi" draggable={false} className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-400 pointer-events-none">
          Chưa có ảnh phôi
        </div>
      )}

      {/* Làm mờ nhẹ phần ngoài vùng in để khung in nổi bật ngay cả trên áo trắng */}
      <div className="absolute inset-x-0 top-0 bg-slate-900/20 pointer-events-none" style={{ height: pct(box.y) }} />
      <div className="absolute inset-x-0 bottom-0 bg-slate-900/20 pointer-events-none" style={{ top: pct(box.y + box.height) }} />
      <div className="absolute left-0 bg-slate-900/20 pointer-events-none" style={{ top: pct(box.y), height: pct(box.height), width: pct(box.x) }} />
      <div className="absolute right-0 bg-slate-900/20 pointer-events-none" style={{ top: pct(box.y), height: pct(box.height), left: pct(box.x + box.width) }} />

      {/* Đường gióng tâm khi hít vào giữa khung */}
      {guides.v && <div className="absolute inset-y-0 left-1/2 w-px bg-pink-500/80 pointer-events-none z-10" />}
      {guides.h && <div className="absolute inset-x-0 top-1/2 h-px bg-pink-500/80 pointer-events-none z-10" />}

      {/* Khung vùng in kéo thả */}
      <div
        tabIndex={0}
        onKeyDown={onBoxKeyDown}
        onPointerDown={begin('move')}
        className="absolute border-2 border-dashed border-violet-600 bg-violet-500/10 cursor-move focus:outline-none focus:ring-2 focus:ring-violet-400/60"
        style={{ left: pct(box.x), top: pct(box.y), width: pct(box.width), height: pct(box.height), touchAction: 'none' }}
      >
        <span
          className={`absolute left-0 whitespace-nowrap bg-violet-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded pointer-events-none shadow-xs ${
            box.y < 36 ? 'top-1 left-1' : '-top-5.5'
          }`}
        >
          {label}
        </span>

        {/* 4 cạnh để kéo nới rộng/hẹp từng chiều */}
        {edge('n', '-top-1.5 inset-x-2 h-3', 'ns-resize')}
        {edge('s', '-bottom-1.5 inset-x-2 h-3', 'ns-resize')}
        {edge('w', '-left-1.5 inset-y-2 w-3', 'ew-resize')}
        {edge('e', '-right-1.5 inset-y-2 w-3', 'ew-resize')}

        {/* 4 góc để kéo đồng thời 2 chiều */}
        {corner('nw', '-left-2 -top-2', 'nwse-resize')}
        {corner('ne', '-right-2 -top-2', 'nesw-resize')}
        {corner('sw', '-left-2 -bottom-2', 'nesw-resize')}
        {corner('se', '-right-2 -bottom-2', 'nwse-resize')}
      </div>
    </div>
  );
}
