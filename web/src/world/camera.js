// The camera is shared by every viewport, which is what keeps the four towns in step. The 3D view,
// the 2D view and the minimap all read and move this one object.
const subs = new Set(); export const HOME = { x: 2, z: 4, zoom: 17, azimuth: Math.PI / 4, polar: 0.94 };
export const camera = { ...HOME, version: 0, span: { w: 40, h: 24 } };
export const moveCamera = (o, from = null) => { Object.assign(camera, o); camera.x = Math.max(-34, Math.min(34, camera.x)); camera.z = Math.max(-34, Math.min(34, camera.z)); camera.zoom = Math.max(6, Math.min(110, camera.zoom)); camera.version += 1; for (const f of subs) f(from); }; export const onCamera = (f) => { subs.add(f); return () => subs.delete(f); };
