// Quality tiers. "auto" picks one from the graphics chip and steps down if frames are slow.
export const TIERS = {
  high: { label: 'High', dpr: 1.75, ambient: 1, shadows: true, trees: true },
  medium: { label: 'Medium', dpr: 1.25, ambient: 0.75, shadows: false, trees: true },
  low: { label: 'Low', dpr: 0.85, ambient: 0.35, shadows: false, trees: false },
  flat: { label: '2D map', flat: true },
};
let probe = null;
/** What this computer can draw. A software renderer counts as none: the 2D map is far quicker there. */
export function detect() {
  if (probe) return probe; let name = ''; let ok = false; try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2'); if (gl) { ok = true; const e = gl.getExtension('WEBGL_debug_renderer_info'); name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); } } catch { ok = false; }
  const soft = /swiftshader|llvmpipe|basic render|software/i.test(name); const integrated = /intel|uhd|iris|mali|adreno|vega|radeon\(tm\) graphics/i.test(name); probe = { webgl: ok, name, tier: !ok || soft ? 'flat' : integrated ? 'medium' : 'high' }; return probe;
}
export const lower = (tier) => ({ high: 'medium', medium: 'low', low: 'flat' })[tier] ?? tier;
