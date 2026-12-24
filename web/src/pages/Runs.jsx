import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { go, href } from '../lib/route.js';
import { TOWN_COLOR } from '../lib/palette.js';
import { Button, Dot, IconButton, Modal, Page, Panel, Problem, Table } from '../components/ui.jsx';

const STATE = { founding: 'Founding', running: 'Running', paused: 'Paused', finished: 'Complete', failed: 'Stopped on an error' };
export default function Runs() {
  const [rows, setRows] = useState(null); const [error, setError] = useState(null); const [drop, setDrop] = useState(null); const load = useCallback(() => api('/runs').then((r) => { setRows(r); setError(null); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); const id = setInterval(load, 5000); return () => clearInterval(id); }, [load]); const remove = async () => { try { await api(`/runs/${drop.id}`, { method: 'DELETE' }); setDrop(null); load(); } catch (e) { setError(e.message); setDrop(null); } };
  return <Page title="Runs" note="Each run is one year of four towns that start the same. Open one to watch it, or to look back at any day." right={<Button tone="main" icon={Plus} onClick={() => go('new')}>New run</Button>}>
    {error && <Problem>{error}</Problem>}<Panel pad={false}>{rows && <Table rows={rows} rowKey={(r) => r.id} onRow={(r) => go('run', r.id, 'world')} empty="No runs yet. Start one to see the four towns." columns={[
      { key: 'name', label: 'Name', render: (r) => <a href={href('run', r.id, 'world')} className="font-semibold hover:underline" onClick={(e) => e.stopPropagation()}>{r.name}</a> }, { key: 'seed', label: 'Seed' }, { key: 'status', label: 'State', render: (r) => STATE[r.status] ?? r.status }, { key: 'day', label: 'Day', align: 'right', render: (r) => `${Math.max(0, r.day)} of ${r.days}` },
      { key: 'lead', label: 'Result', render: (r) => (r.final ? <span className="inline-flex flex-wrap gap-x-3">{r.final.ranking.map((x) => <span key={x.id} className="num inline-flex items-center gap-1.5"><Dot color={TOWN_COLOR[x.id]} />{x.name} {x.score.toFixed(1)}</span>)}</span> : <span className="text-mute">Not finished</span>) }, { key: 'created_at', label: 'Started', render: (r) => new Date(r.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) },
      { key: 'x', label: <span className="sr-only">Delete</span>, align: 'right', render: (r) => <IconButton icon={Trash2} label={`Delete ${r.name}`} size={14} className="ml-auto h-6 w-6" onClick={(e) => { e.stopPropagation(); setDrop(r); }} /> }]} />}</Panel>
    {drop && <Modal title="Delete this run?" onClose={() => setDrop(null)}><p className="text-soft">“{drop.name}” and every day recorded in it will be deleted. This cannot be undone.</p><div className="mt-4 flex justify-end gap-2"><Button onClick={() => setDrop(null)}>Keep it</Button><Button tone="bad" onClick={remove}>Delete run</Button></div></Modal>}</Page>;
}
