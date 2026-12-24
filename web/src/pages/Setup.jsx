import { useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { go } from '../lib/route.js';
import { Button, Page, Problem } from '../components/ui.jsx';
import RunForm, { blank, toBody } from '../components/RunForm.jsx';

/** Settings for one run. Keys are read by the server from the .env file and never typed here. */
export default function Setup() {
  const [meta, setMeta] = useState(null); const [form, setForm] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const load = () => api('/meta').then((m) => { setMeta(m); setForm((f) => f ?? blank(m)); setError(null); }).catch((e) => setError(e.message)); useEffect(() => { load(); }, []);
  const start = async (e) => { e.preventDefault(); setBusy(true); setError(null); try { const { id } = await api('/runs', { method: 'POST', body: { ...toBody(form), autoplay: false, speed: 5 } }); go('run', id, 'world'); } catch (x) { setError(x.message); setBusy(false); } };
  return <Page title="New run" note="All four towns begin with ₹10 crore, 1,000 people, no debt and the same buildings. Only who governs them differs." right={<><Button icon={RefreshCw} onClick={load}>Check keys again</Button><Button tone="main" icon={Play} type="submit" form="setup" disabled={busy || !form}>{busy ? 'Starting' : 'Start run'}</Button></>}>{error && <Problem>{error}</Problem>}{meta && form && <form id="setup" onSubmit={start}><RunForm meta={meta} form={form} setForm={setForm} /></form>}</Page>;
}
