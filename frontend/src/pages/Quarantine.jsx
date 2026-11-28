import { useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Trash2, ShieldCheck, AlertCircle } from 'lucide-react';
import { api, errorMessage } from '../services/api.js';

function bytes(value = 0) {
  let n = Number(value) || 0;
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB']; let i = -1;
  do { n /= 1024; i += 1; } while (n >= 1024 && i < units.length - 1);
  return `${n.toFixed(2)} ${units[i]}`;
}

export default function Quarantine() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const data = await api.listQuarantine();
      setItems(Array.isArray(data) ? data : []);
    } catch (e) { setError(errorMessage(e, 'Could not load quarantine.')); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function restore(item) {
    if (!window.confirm(`Restore this file to its original location?\n\n${item.original_path}`)) return;
    setBusy(item.id); setError(''); setNotice('');
    try { await api.restoreQuarantine(item.id); setNotice(`${item.name} restored.`); await load(); }
    catch (e) { setError(errorMessage(e, 'Restore failed.')); }
    finally { setBusy(null); }
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-sm font-semibold uppercase tracking-wide text-violet-600">Safe file management</p><h1 className="mt-1 text-2xl font-bold">Quarantine</h1><p className="mt-2 text-sm text-slate-500">Restore files moved out of their original folders. Files remain recoverable here.</p></div>
      <button onClick={load} className="btn-primary inline-flex items-center gap-2" disabled={loading}><RefreshCw size={16} className={loading ? 'animate-spin' : ''}/>Refresh</button>
    </div>
    {error && <p role="alert" className="flex gap-2 text-sm text-red-600"><AlertCircle size={17}/>{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-600">{notice}</p>}
    <section className="card overflow-hidden">
      <div className="border-b border-slate-200 p-5 dark:border-white/10"><h2 className="font-semibold">Quarantined files ({items.length})</h2></div>
      {loading ? <div className="p-10 text-center text-slate-500">Loading quarantine…</div> : items.length === 0 ? <div className="p-12 text-center"><ShieldCheck size={36} className="mx-auto mb-3 text-emerald-500"/><p className="font-medium">Quarantine is empty</p><p className="mt-1 text-sm text-slate-500">Files you quarantine from discovery pages will appear here.</p></div> : <div className="divide-y divide-slate-100 dark:divide-white/10">{items.filter(x => x.status === 'quarantined').map(item => <div key={item.id} className="flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center"><div className="min-w-0"><p className="font-medium">{item.name}</p><p className="break-all text-xs text-slate-500">Original: {item.original_path}</p><p className="mt-1 text-xs text-slate-500">{bytes(item.size)} · {item.reason} · {item.quarantined_at ? new Date(item.quarantined_at).toLocaleString() : ''}</p></div><button onClick={() => restore(item)} disabled={busy === item.id} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-700 disabled:opacity-50"><RotateCcw size={15}/>{busy === item.id ? 'Restoring…' : 'Restore'}</button></div>)}</div>}
    </section>
  </div>;
}
