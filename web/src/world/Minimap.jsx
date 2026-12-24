import { useEffect, useRef } from 'react';
import { session } from '../lib/session.js';
import { camera, moveCamera, onCamera } from './camera.js';
import { drawTown } from './draw2d.js';

const SIZE = 148; const Z = SIZE / 64;
/** The whole town with the visible area outlined. Click or drag to go somewhere. */
export default function Minimap({ town, options }) {
  const ref = useRef(null); const back = useRef(null);
  useEffect(() => {
    const q = Math.min(2, window.devicePixelRatio || 1); const cv = ref.current; cv.width = cv.height = SIZE * q; const b = (back.current ??= document.createElement('canvas')); b.width = b.height = SIZE * q; let raf = 0; let stale = true;
    const draw = () => { raf = 0; if (stale) { const c = b.getContext('2d'); c.setTransform(q, 0, 0, q, 0, 0); drawTown(c, { town, day: session.shown, w: SIZE, h: SIZE, at: { x: 0, z: 0, zoom: Z }, options: { layer: options.layer }, plain: true }); stale = false; } const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(b, 0, 0); c.setTransform(q, 0, 0, q, SIZE / 2 * q, SIZE / 2 * q); c.translate(camera.x * Z, camera.z * Z); c.rotate(-camera.azimuth); c.strokeStyle = '#fff'; c.lineWidth = 1.5; const w = camera.span.w * Z; const h = camera.span.h * Z; c.strokeRect(-w / 2, -h / 2, w, h); };
    const ask = () => { raf ||= requestAnimationFrame(draw); }; const redo = () => { stale = true; ask(); }; let last = 0; const slow = () => { if (Date.now() - last > 900) { last = Date.now(); redo(); } }; redo(); const off = [onCamera(ask), session.listen('view', redo), session.listen('run', redo), session.listen('day', slow), session.listen('status', redo)]; return () => { off.forEach((f) => f()); cancelAnimationFrame(raf); };
  }, [town, options.layer]);
  const go = (e) => { if (e.type === 'pointermove' && !e.buttons) return; const r = ref.current.getBoundingClientRect(); moveCamera({ x: (e.clientX - r.left - SIZE / 2) / Z, z: (e.clientY - r.top - SIZE / 2) / Z }); };
  return <canvas ref={ref} data-ui role="img" aria-label="Small map of the whole town. Click to move there." onPointerDown={go} onPointerMove={go} style={{ width: SIZE, height: SIZE }} className="block cursor-crosshair rounded-md border border-line" />;
}
