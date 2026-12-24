import { useCallback, useEffect, useRef } from 'react';
import { session } from '../lib/session.js';
import { camera, onCamera } from './camera.js';
import { useControls } from './controls.js';
import { layout, paneAt } from './panes.js';
import { buildingAt, drawTown, tileFrom } from './draw2d.js';

/** The map from above on an ordinary canvas. It needs no graphics chip and shows the same recorded state. */
export default function Scene2D({ towns, options, selected, onSelect }) {
  const box = useRef(null); const canvas = useRef(null); const key = towns.join();
  useEffect(() => {
    let raf = 0; const draw = () => { raf = 0; const el = box.current; const cv = canvas.current; if (!el || !cv) return; const w = el.clientWidth; const h = el.clientHeight; const q = Math.min(2, window.devicePixelRatio || 1); if (cv.width !== Math.round(w * q) || cv.height !== Math.round(h * q)) { cv.width = Math.round(w * q); cv.height = Math.round(h * q); } const c = cv.getContext('2d'); const list = key.split(','); layout(list.length, w, h).forEach((p, i) => { c.save(); c.setTransform(q, 0, 0, q, p.x * q, p.y * q); c.beginPath(); c.rect(0, 0, p.w, p.h); c.clip(); drawTown(c, { town: list[i], day: session.shown, w: p.w, h: p.h, at: { x: camera.x, z: camera.z, zoom: camera.zoom * p.scale }, options, selected }); c.restore(); if (!i) camera.span = { w: p.w / (camera.zoom * p.scale), h: p.h / (camera.zoom * p.scale) }; }); };
    const ask = () => { raf ||= requestAnimationFrame(draw); }; ask(); const off = [onCamera(ask), ...['day', 'view', 'run'].map((t) => session.listen(t, ask))]; const ro = new ResizeObserver(ask); ro.observe(box.current); return () => { off.forEach((f) => f()); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [key, options, selected]);
  const locate = useCallback((e) => { const r = box.current.getBoundingClientRect(); const panes = layout(towns.length, r.width, r.height); const x = e.clientX - r.left; const y = e.clientY - r.top; return { panes, i: Math.max(0, paneAt(panes, x, y)), x, y }; }, [towns.length]);
  const scaleAt = useCallback((e) => { const { panes, i } = locate(e); return panes[i].scale; }, [locate]);
  const pick = useCallback((e) => { const { panes, i, x, y } = locate(e); const p = panes[i]; const t = tileFrom(p.w, p.h, { x: camera.x, z: camera.z, zoom: camera.zoom * p.scale }, x - p.x, y - p.y); const hit = buildingAt(towns[i], session.shown, t.x, t.y); onSelect(hit ? { town: towns[i], ...hit } : null); }, [locate, onSelect, towns]);
  useControls(box, { onPick: pick, scaleAt, turn: false });
  return <div ref={box} tabIndex={0} role="application" aria-label="Town map from above. Arrow keys move, plus and minus zoom." className="absolute inset-0 touch-none outline-none"><canvas ref={canvas} className="absolute inset-0 h-full w-full" /></div>;
}
