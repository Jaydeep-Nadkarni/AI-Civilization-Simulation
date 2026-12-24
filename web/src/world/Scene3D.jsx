import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { session } from '../lib/session.js';
import { TownModel, setNight } from './town-model.js';
import { camera, onCamera } from './camera.js';
import { clock, daylight, tick } from './clock.js';
import { useControls } from './controls.js';
import { layout, paneAt } from './panes.js';

const DAY_SKY = new THREE.Color('#8fa9b8'); const NIGHT_SKY = new THREE.Color('#0c1119'); const DUSK = new THREE.Color('#c98a5e'); const PLAIN = new THREE.Color('#0b0b0b'); const SUN_DAY = new THREE.Color('#fff1d6'); const MOON = new THREE.Color('#7f9cc9');

/** One town in its own scene, with its own light. */
class Stage {
  constructor(town, shadows) {
    this.town = town; this.scene = new THREE.Scene(); this.model = new TownModel(town); this.scene.add(this.model.group); this.hemi = new THREE.HemisphereLight('#dfeaf2', '#6b5f48', 1.5); this.sun = new THREE.DirectionalLight('#fff1d6', 2.2); this.scene.add(this.hemi, this.sun, this.sun.target); this.scene.background = new THREE.Color();
    if (shadows) { this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); const c = this.sun.shadow.camera; c.left = c.bottom = -40; c.right = c.top = 40; c.near = 1; c.far = 140; this.sun.shadow.bias = -0.0006; }
  }
  light(day, layer) {
    if (layer) { this.hemi.intensity = 2.4; this.hemi.color.set('#ffffff'); this.sun.intensity = 1.4; this.sun.color.set('#ffffff'); this.sun.position.set(20, 50, 28); this.scene.background.copy(PLAIN); return; }
    const sky = this.model.v?.sun ?? 0.8; const clear = 0.55 + 0.45 * Math.min(1, sky); const dusk = Math.max(0, 1 - Math.abs(day - 0.45) / 0.35); this.hemi.color.set('#dfeaf2'); this.hemi.intensity = 0.6 + 0.9 * day * clear; this.sun.intensity = 0.5 + 1.9 * day * clear; this.sun.color.copy(MOON).lerp(SUN_DAY, Math.min(1, day * 1.6)).lerp(DUSK, dusk * 0.5); const a = 0.7 + (clock.cycle ? (clock.light / 48) * 2.2 : 0.5); this.sun.position.set(Math.cos(a) * 46, 24 + 30 * day, Math.sin(a) * 40); this.scene.background.copy(NIGHT_SKY).lerp(DAY_SKY, day * clear).lerp(DUSK, dusk * 0.25);
  }
  dispose() { this.model.dispose(); this.sun.shadow?.map?.dispose(); }
}

function Director({ views, options, selected, stagesRef, tier }) {
  const towns = views.map((v) => v.town); const days = useRef(null); days.current = views.map((v) => v.day ?? null);
  // Lights come up while the simulation is paused, so a town can be inspected at any time.
  const glow = useRef(1); const { gl, size, invalidate } = useThree(); const cam = useMemo(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400), []);
  const key = towns.join(); const stages = useMemo(() => towns.map((t) => new Stage(t, tier.shadows)), [key, tier.shadows]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { stagesRef.current = { stages, cam }; invalidate(); return () => { for (const s of stages) s.dispose(); }; }, [stages, cam, stagesRef, invalidate]);
  useEffect(() => { const wake = () => invalidate(); const off = ['day', 'view', 'status', 'run'].map((t) => session.listen(t, wake)); off.push(onCamera(wake)); return () => off.forEach((f) => f()); }, [invalidate]);
  useEffect(() => { stages.forEach((s, i) => s.model.select(selected && selected.town === s.town && (selected.day ?? null) === days.current[i] ? selected : null)); invalidate(); }, [selected, stages, invalidate]);
  useEffect(() => { invalidate(); }, [options, size, views, invalidate]);
  useEffect(() => { gl.shadowMap.enabled = tier.shadows; gl.shadowMap.type = THREE.PCFShadowMap; }, [gl, tier.shadows]);
  useFrame((_, delta) => {
    const dt = tick(delta); const want = clock.moving && !options.layer ? daylight() : 1; const gap = want - glow.current; if (clock.moving) glow.current = Math.abs(gap) < 0.03 ? want : glow.current + gap * Math.min(1, delta * 4); else { glow.current += gap * Math.min(1, delta * 4); if (Math.abs(gap) > 0.01) invalidate(); } const day = glow.current; setNight(1 - day); const panes = layout(stages.length, size.width, size.height); gl.setScissorTest(true); gl.info.autoReset = false; gl.info.reset();
    stages.forEach((s, i) => {
      const p = panes[i]; const shown = days.current[i] ?? session.shown; const frame = session.frame(s.town, shown); if (frame) { const c = frame.crises ?? []; s.model.fire = c.some((x) => (x.kind ?? x) === 'building_fire'); s.model.sync(shown, frame, options); } s.model.animate(dt); s.light(day, options.layer);
      const z = camera.zoom * p.scale; cam.left = -p.w / 2 / z; cam.right = p.w / 2 / z; cam.top = p.h / 2 / z; cam.bottom = -p.h / 2 / z; const sp = Math.sin(camera.polar); cam.position.set(camera.x + 120 * sp * Math.sin(camera.azimuth), 120 * Math.cos(camera.polar), camera.z + 120 * sp * Math.cos(camera.azimuth)); cam.lookAt(camera.x, 0, camera.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      const y = size.height - p.y - p.h; gl.setViewport(p.x, y, p.w, p.h); gl.setScissor(p.x, y, p.w, p.h); gl.render(s.scene, cam);
    });
    const p = panes[0]; camera.span = { w: p.w / (camera.zoom * p.scale), h: p.h / (camera.zoom * p.scale * Math.max(0.35, Math.cos(camera.polar))) }; if (clock.moving) invalidate();
  }, 1);
  return null;
}

/** The 3D map. One WebGL context draws one, two or four towns side by side. */
export default function Scene3D({ views, options, tier, selected, onSelect, onSlow }) {
  const box = useRef(null); const stages = useRef(null); const ray = useMemo(() => new THREE.Raycaster(), []);
  const locate = useCallback((e) => { const r = box.current.getBoundingClientRect(); const panes = layout(views.length, r.width, r.height); const x = e.clientX - r.left; const y = e.clientY - r.top; const i = paneAt(panes, x, y); return { panes, i, x, y }; }, [views.length]);
  const scaleAt = useCallback((e) => { const { panes, i } = locate(e); return panes[Math.max(0, i)].scale; }, [locate]);
  const pick = useCallback((e) => {
    const { panes, i, x, y } = locate(e); const s = stages.current?.stages[i]; if (!s) return; const p = panes[i]; const cam = stages.current.cam; const z = camera.zoom * p.scale; cam.left = -p.w / 2 / z; cam.right = p.w / 2 / z; cam.top = p.h / 2 / z; cam.bottom = -p.h / 2 / z; cam.updateProjectionMatrix();
    ray.setFromCamera(new THREE.Vector2(((x - p.x) / p.w) * 2 - 1, -((y - p.y) / p.h) * 2 + 1), cam); const hit = s.model.pick(ray); onSelect(hit ? { town: s.town, day: views[i].day ?? null, ...hit } : null);
  }, [locate, onSelect, ray, views]);
  useControls(box, { onPick: pick, scaleAt });
  return <div ref={box} tabIndex={0} role="application" aria-label="Town map. Arrow keys move, Q and E turn, plus and minus zoom." className="absolute inset-0 touch-none outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-edge"><Canvas frameloop="demand" dpr={[0.75, tier.dpr]} flat gl={{ antialias: tier.dpr >= 1, powerPreference: 'high-performance', alpha: false }} style={{ position: 'absolute', inset: 0 }}><PerformanceMonitor bounds={() => [20, 50]} flipflops={2} onDecline={() => { if (clock.moving && document.visibilityState === 'visible') onSlow?.(); }} /><Director views={views} options={options} selected={selected} stagesRef={stages} tier={tier} /></Canvas></div>;
}
