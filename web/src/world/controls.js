import { useEffect } from 'react';
import { camera, HOME, moveCamera } from './camera.js';

const TOP = 0.0001; const flat = () => camera.polar < 0.05;
/** Turn a movement in screen pixels into a movement on the ground. */
export function pan(dx, dy, scale = 1) { const z = camera.zoom * scale; const a = camera.azimuth; const f = dy / (z * Math.max(0.3, Math.cos(camera.polar))); const r = -dx / z; moveCamera({ x: camera.x + r * Math.cos(a) - f * Math.sin(a), z: camera.z - r * Math.sin(a) - f * Math.cos(a) }); }
export const rotate = (d) => { if (!flat()) moveCamera({ azimuth: camera.azimuth + d }); }; export const zoomBy = (k) => moveCamera({ zoom: camera.zoom * k });
export const setView = (v) => moveCamera(v === 'top' ? { polar: TOP, azimuth: 0 } : { polar: HOME.polar, azimuth: HOME.azimuth }); export const home = () => moveCamera({ x: HOME.x, z: HOME.z, zoom: HOME.zoom });
/**
 * Drag to move, right-drag or Shift-drag to turn, wheel or pinch to zoom, click to select.
 * `scaleAt(event)` gives the viewport scale under the pointer. `turn` is off for the 2D map.
 */
export function useControls(ref, { onPick, scaleAt = () => 1, turn = true }) {
  useEffect(() => {
    const el = ref.current; if (!el) return undefined; const points = new Map(); let moved = 0; let mode = 'pan'; let gap = 0; let scale = 1;
    const down = (e) => { if (e.target.closest('[data-ui]')) return; el.setPointerCapture(e.pointerId); points.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; scale = scaleAt(e); mode = turn && (e.button === 2 || e.shiftKey) ? 'turn' : 'pan'; el.focus({ preventScroll: true }); };
    const move = (e) => { const p = points.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0]; const dy = e.clientY - p[1]; points.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy); if (points.size === 2) { const [a, b] = [...points.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoomBy(d / gap); gap = d; return; } if (moved < 4) return; if (mode === 'turn') { rotate(-dx * 0.006); if (!flat()) moveCamera({ polar: Math.max(0.35, Math.min(1.25, camera.polar - dy * 0.005)) }); } else pan(dx, dy, scale); };
    const up = (e) => { if (!points.has(e.pointerId)) return; points.delete(e.pointerId); gap = 0; if (moved < 4 && e.type === 'pointerup' && e.button === 0) onPick(e); };
    const wheel = (e) => { if (e.target.closest('[data-ui]')) return; e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0013)); }; const menu = (e) => e.preventDefault();
    const key = (e) => { if (e.target !== el || e.ctrlKey || e.metaKey || e.altKey) return; const s = 60; const act = { ArrowLeft: () => pan(s, 0), ArrowRight: () => pan(-s, 0), ArrowUp: () => pan(0, s), ArrowDown: () => pan(0, -s), a: () => pan(s, 0), d: () => pan(-s, 0), w: () => pan(0, s), s: () => pan(0, -s), q: () => rotate(-Math.PI / 8), e: () => rotate(Math.PI / 8), '+': () => zoomBy(1.2), '=': () => zoomBy(1.2), '-': () => zoomBy(1 / 1.2), Home: home }[e.key]; if (act) { e.preventDefault(); act(); } };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('contextmenu', menu); el.addEventListener('keydown', key);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); el.removeEventListener('contextmenu', menu); el.removeEventListener('keydown', key); };
  }, [ref, onPick, scaleAt, turn]);
}
