import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { session } from '../lib/session.js';
import { useTopic } from '../lib/hooks.js';
import { Status } from './ui.jsx';

/** The newest notices, briefly. The full list stays under the bell. */
export default function Toasts() { const v = useTopic('notice'); const [now, setNow] = useState(Date.now()); useEffect(() => { setNow(Date.now()); const id = setInterval(() => setNow(Date.now()), 1000); const end = setTimeout(() => clearInterval(id), 7500); return () => { clearInterval(id); clearTimeout(end); }; }, [v]); const list = session.notices.filter((n) => !n.seen && now - Number(n.id.split('-')[0]) < 6000).slice(0, 3);
  return <div aria-live="polite" className="pointer-events-none fixed right-3 bottom-28 z-40 flex w-80 flex-col gap-2"><AnimatePresence>{list.map((n) => <motion.div key={n.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="rounded-md border border-edge bg-raised px-3 py-2 shadow-lg"><Status tone={n.tone}>{n.title}</Status>{n.text && <p className="text-xs text-mute">{n.text}</p>}</motion.div>)}</AnimatePresence></div>; }
