import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { errorMessage } from "../api";
import { squareAvatar, type Crop } from "../shrinkImage";
import { Banner, BottomSheet, Button } from "./ui";

const MAX_ZOOM = 4;
const PREVIEW = 560;

type View = { cx: number; cy: number; zoom: number };

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function settle(bitmap: ImageBitmap, view: View): View {
  const zoom = clamp(view.zoom, 1, MAX_ZOOM);
  const half = Math.min(bitmap.width, bitmap.height) / zoom / 2;
  return { zoom, cx: clamp(view.cx, half, bitmap.width - half), cy: clamp(view.cy, half, bitmap.height - half) };
}

function cropOf(bitmap: ImageBitmap, view: View): Crop {
  const side = Math.min(bitmap.width, bitmap.height) / view.zoom;
  return { x: view.cx - side / 2, y: view.cy - side / 2, side };
}

export function PhotoCropper({ bitmap, onCancel, onSave }: { bitmap: ImageBitmap; onCancel: () => void; onSave: (file: File) => Promise<void> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [view, setView] = useState<View>({ cx: bitmap.width / 2, cy: bitmap.height / 2, zoom: 1 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const update = (change: (current: View) => View) => setView((current) => settle(bitmap, change(current)));

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const { x, y, side } = cropOf(bitmap, view);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, PREVIEW, PREVIEW);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, x, y, side, side, 0, 0, PREVIEW, PREVIEW);
  }, [bitmap, view]);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY / 400);
      setView((current) => settle(bitmap, { ...current, zoom: current.zoom * factor }));
    }
    target.addEventListener("wheel", onWheel, { passive: false });
    return () => target.removeEventListener("wheel", onWheel);
  }, [bitmap]);

  function onDown(event: PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function onMove(event: PointerEvent<HTMLCanvasElement>) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    const width = event.currentTarget.getBoundingClientRect().width || 1;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);
    const dx = next.x - before.x;
    const dy = next.y - before.y;
    const share = other ? 0.5 : 1;
    const pinch = other ? Math.hypot(next.x - other.x, next.y - other.y) / (Math.hypot(before.x - other.x, before.y - other.y) || 1) : 1;
    update((current) => {
      const scale = cropOf(bitmap, current).side / width;
      return { cx: current.cx - dx * share * scale, cy: current.cy - dy * share * scale, zoom: current.zoom * pinch };
    });
  }

  function onUp(event: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(event.pointerId);
  }

  function onKey(event: KeyboardEvent<HTMLCanvasElement>) {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    update((current) => {
      const step = cropOf(bitmap, current).side / 20;
      return { ...current, cx: current.cx + move[0] * step, cy: current.cy + move[1] * step };
    });
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      await onSave(await squareAvatar(bitmap, cropOf(bitmap, view)));
    } catch (err) {
      setError(errorMessage(err, "Could not upload the photo."));
      setSaving(false);
    }
  }

  const cancel = () => {
    if (!saving) onCancel();
  };

  return (
    <BottomSheet open title="Adjust photo" dialog autoFocus={false} onClose={cancel}>
      <div className="photo-crop">
        <div className="photo-crop-frame">
          <canvas
            ref={canvas}
            width={PREVIEW}
            height={PREVIEW}
            tabIndex={0}
            role="img"
            aria-label="Photo preview. Drag or use the arrow keys to move it."
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onKeyDown={onKey}
          />
        </div>
        <p className="photo-crop-hint">Drag the photo to position it.</p>
        <label className="photo-crop-zoom">
          <span>Zoom</span>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} onChange={(event) => update((current) => ({ ...current, zoom: Number(event.target.value) }))} />
        </label>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <div className="photo-crop-actions">
          <Button onClick={cancel} disabled={saving}>Cancel</Button>
          <Button tone="primary" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save photo"}</Button>
        </div>
      </div>
    </BottomSheet>
  );
}
