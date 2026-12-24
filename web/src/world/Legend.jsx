import { useMemo } from 'react';
import { Layers } from 'lucide-react';
import { LAYERS, LAYER_BY_ID } from '@fourtowns/engine';
import { CATEGORY_COLOR, COOL, WARM } from '../lib/palette.js';
import { setPrefs } from '../lib/prefs.js';
import { words } from '../lib/format.js';
import { Dot } from '../components/ui.jsx';

export const cssRamp = (hue) => `linear-gradient(90deg, ${(hue === 'warm' ? WARM : COOL).join(',')})`;
const STATES = [['Under construction', '#e0b04a'], ['Damaged', '#9a5a45'], ['Abandoned', '#666666']];
/** Pick a layer and read what its colours mean. Layers that estimate a local pattern say so. */
export function LayerPicker({ layer, flat }) {
  const L = layer ? LAYER_BY_ID[layer] : null; const groups = useMemo(() => [...new Set(LAYERS.map((l) => l.group))], []);
  return <div data-ui className="w-60 rounded-md border border-line bg-panel/95 p-2.5">
    <label className="flex items-center gap-2 text-xs text-mute"><Layers size={14} aria-hidden /><span className="sr-only">Map layer</span><select value={layer ?? ''} onChange={(e) => setPrefs({ layer: e.target.value || null })} className="h-7 min-w-0 flex-1 rounded border border-line bg-raised px-1.5 text-[13px] text-ink"><option value="">No layer (buildings)</option>{groups.map((g) => <optgroup key={g} label={g}>{LAYERS.filter((l) => l.group === g).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}</select></label>
    {L && !L.categories && <div className="mt-2"><div className="h-2 rounded-sm" style={{ background: cssRamp(L.hue) }} /><div className="num mt-1 flex justify-between text-xs text-soft"><span>0</span><span>{L.max / 2}</span><span>{L.max}{L.max === 100 ? '' : '+'}</span></div><p className="mt-1 text-xs text-mute">{words(L.unit)}. {L.modelled ? 'Town-wide figures spread over the map by distance to the serving buildings.' : 'Added up from the buildings near each tile.'}</p></div>}
    {(L?.categories || (!L && flat)) && <ul className="mt-2 grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs text-soft">{Object.entries(CATEGORY_COLOR).map(([k, c]) => <li key={k} className="flex items-center gap-1.5"><Dot color={c} />{words(k)}</li>)}</ul>}
    {!L && !flat && <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-soft">{STATES.map(([k, c]) => <li key={k} className="flex items-center gap-1.5"><Dot color={c} />{k}</li>)}</ul>}
  </div>;
}
