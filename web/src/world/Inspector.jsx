import { useMemo } from 'react';
import { X } from 'lucide-react';
import { session } from '../lib/session.js';
import { useRemote, useRun, useShown } from '../lib/hooks.js';
import { dateText, fmt, words } from '../lib/format.js';
import { at } from '../lib/route.js';
import { IconButton, Meter, Status, TownName } from '../components/ui.jsx';
import { B, GRID, TILE, defOf, districtAt, roadsOn, STATUS } from './grid.js';

const Row = ({ k, children }) => <div className="flex items-baseline gap-3 py-0.5"><dt className="shrink-0 text-mute">{k}</dt><dd className="num ml-auto text-right">{children}</dd></div>;
const TONE = { operational: 'good', under_construction: 'info', approved: 'info', proposed: 'info', damaged: 'bad', abandoned: 'warn' };
const day = (d) => (d === null || d === undefined ? '–' : d === 0 ? 'Founding' : `Day ${d}, ${dateText(d)}`);
function Contribution({ def, row }) { const out = []; for (const [k, v] of Object.entries(def.effects ?? {})) if (typeof v === 'number') out.push([words(k.replace(/([A-Z])/g, ' $1').toLowerCase()), v]); return <>{row[B.OUTPUT] > 0 && <Row k="Output today">{fmt(row[B.OUTPUT])}</Row>}{out.map(([k, v]) => <Row key={k} k={k}>{fmt(v)}</Row>)}</>; }
/** Everything recorded about one building on the day being shown. */
function Building({ town, id, d }) {
  const live = session.viewDay === null; const { data } = useRemote(`/runs/${session.id}/view/building?town=${town}&building=${id}`, { every: live ? 1500 : 0 }); const row = useMemo(() => session.frame(town, d)?.b.find((b) => b[B.ID] === id), [town, id, d, session.frames.has(d)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!row) return <p className="text-mute">{session.frames.has(d) ? `This building does not exist on day ${d}.` : 'Loading that day.'}</p>; const def = defOf(row); const status = Object.keys(STATUS).find((k) => STATUS[k] === row[B.STATUS]); const done = data?.completedDay; const cause = data?.cause;
  return <><h3 className="pr-8 text-[15px] font-semibold">{def.name}</h3><p className="text-xs text-mute">{def.category === 'public' ? 'Public service' : words(def.category)}, {row[B.OWNER] ? 'privately owned' : 'publicly owned'}</p><div className="my-2"><Status tone={TONE[status]}>{words(status)}</Status></div>
    {status === 'under_construction' && <div className="mb-2"><div className="mb-1 flex justify-between text-xs"><span className="text-mute">Work done</span><span className="num">{Math.round(row[B.PROGRESS] * 100)}%</span></div><Meter value={row[B.PROGRESS] * 100} label="Work done" /></div>}
    <dl className="border-y border-line py-1.5"><Row k="Condition">{row[B.CONDITION]} of 100</Row><Row k={status === 'under_construction' ? 'Building crew' : 'Workers'}>{status === 'under_construction' ? row[B.CREW] : `${row[B.WORKERS]}${def.jobs >= row[B.WORKERS] && def.jobs ? ` of ${def.jobs}` : ''}`}</Row>{row[B.OCCUPANTS] > 0 && <Row k="Residents">{row[B.OCCUPANTS]}</Row>}<Row k="Finished">{done === null || done === undefined ? (status === 'under_construction' ? 'Not yet' : '–') : done > d ? `Not yet on day ${d}` : day(done)}</Row></dl>
    <h4 className="mt-2 text-xs text-mute">What it provides at full use</h4><dl><Contribution def={def} row={row} />{def.pollution > 0 && <Row k="Pollution">{fmt(def.pollution)}</Row>}{def.energy > 0 && <Row k="Power use">{fmt(def.energy, 'kWh a day')}</Row>}</dl>
    {data && <><h4 className="mt-2 text-xs text-mute">Money{live ? '' : `, as of day ${session.day}`}</h4><dl><Row k="Cost">{fmt(data.cost || data.listCost, 'INR')}</Row><Row k="Paid so far">{fmt(data.paid, 'INR')}</Row><Row k="Upkeep">{fmt(data.upkeepPerDay, 'INR/day')}</Row><Row k="Upkeep paid">{fmt(data.upkeepPaid, 'INR')}</Row>{data.repairPaid > 0 && <Row k="Repairs paid">{fmt(data.repairPaid, 'INR')}</Row>}{data.repairDue > 0 && <Row k="Repairs still due">{fmt(data.repairDue, 'INR')}</Row>}</dl>
      <h4 className="mt-2 text-xs text-mute">Why it is here</h4><p className="mt-0.5">{cause?.text ?? 'Part of the founding settlement'}</p>{cause?.decision && <a className="text-soft underline underline-offset-2 hover:text-ink" href={at('decisions', cause.decision)}>See the decision</a>}<dl className="mt-1"><Row k="Ordered">{day(data.orderedDay)}</Row>{data.startedDay !== null && <Row k="Started">{day(data.startedDay)}</Row>}</dl></>}</>;
}
function Tile({ town, x, y, d }) {
  const map = session.maps[town]; const k = y * GRID + x; const kind = map.tiles[k]; const road = roadsOn(town, d).find((r) => r[0] === k); const near = districtAt(map.districts, x + 0.5, y + 0.5); const what = road ? (road[1] ? 'Access lane' : 'Street') : kind === TILE.WATER ? 'River' : kind === TILE.FOREST ? 'Woodland' : 'Undeveloped land';
  return <><h3 className="pr-8 text-[15px] font-semibold">{what}</h3><dl className="mt-2 border-t border-line pt-1.5"><Row k="Parcel">{x}, {y}</Row><Row k="District">{near.name}</Row><Row k="Size">20 m by 20 m</Row>{road && <Row k="Built">{day(road[2] ?? 0)}</Row>}{!road && kind !== TILE.WATER && <Row k="Town property prices">{fmt(session.val(town, 'housing.priceIndex', d), 'index')} (start = 100)</Row>}</dl>{!road && kind === TILE.LAND && <p className="mt-2 text-xs text-mute">Free to build on. A bridge is the only building allowed on the river.</p>}</>;
}
export default function Inspector({ selected, onClose }) {
  useRun(); const shown = useShown(); const d = selected.day ?? shown; const { town } = selected; return <aside data-ui aria-label="Selected place" className="absolute top-3 right-3 bottom-3 z-10 flex w-72 flex-col overflow-auto rounded-md border border-line bg-panel/97 p-3"><IconButton icon={X} label="Close" className="absolute top-2 right-2" onClick={onClose} /><p className="mb-1 text-xs text-mute"><TownName id={town} />, day {d}</p>{selected.building ? <Building key={`${town}${selected.building}`} town={town} id={selected.building} d={d} /> : <Tile town={town} x={selected.x} y={selected.y} d={d} />}</aside>;
}
