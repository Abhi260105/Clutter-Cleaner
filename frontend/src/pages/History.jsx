import { useEffect, useState } from 'react';
import { RefreshCw, History as HistoryIcon, ScanSearch, ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '../services/api.js';

const dateText = (value) => value ? new Date(value).toLocaleString() : '—';
const sizeText = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let n = bytes / 1024, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
  return `${n.toFixed(2)} ${units[i]}`;
};

export default function History() {
  const [data, setData] = useState({ scans: [], actions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true); setError('');
    try { setData(await api.getHistory()); }
    catch (e) { setError(errorMessage(e, 'Could not load history.')); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  return <div className="space-y-6 p-4 md:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-sm text-slate-500">Activity</p><h1 className="text-2xl font-bold text-slate-900 dark:text-white">History</h1><p className="mt-1 text-sm text-slate-500">Your previous scans and file cleanup actions.</p></div>
      <button onClick={load} disabled={loading} className="btn-primary inline-flex items-center gap-2"><RefreshCw size={16} className={loading ? 'animate-spin' : ''}/> Refresh</button>
    </div>
    {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-navy-900">
      <div className="mb-4 flex items-center gap-2"><ScanSearch size={19}/><h2 className="font-semibold">Scan history</h2><span className="text-xs text-slate-500">({data.scans.length})</span></div>
      {loading ? <p className="text-sm text-slate-500">Loading scans…</p> : data.scans.length === 0 ? <p className="text-sm text-slate-500">No scans recorded yet. Run Smart Scanner to create your first history entry.</p> :
        <div className="space-y-3">{data.scans.map(scan => <div key={scan.id} className="rounded-xl border border-slate-100 p-3 dark:border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Scan #{scan.id}</strong><span className="rounded-full bg-slate-100 px-2 py-1 text-xs capitalize dark:bg-white/10">{scan.status}</span></div>
          <p className="mt-1 text-xs text-slate-500">{dateText(scan.started_at)}</p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm"><span>{scan.files ?? 0} files</span><span>{sizeText(scan.size)}</span><span>{scan.duplicates ?? 0} duplicate groups</span></div>
          {Array.isArray(scan.roots) && <p className="mt-2 break-all text-xs text-slate-500">Folders: {scan.roots.join(', ') || '—'}</p>}
        </div>)}</div>}
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-navy-900">
      <div className="mb-4 flex items-center gap-2"><ShieldCheck size={19}/><h2 className="font-semibold">Cleanup activity</h2><span className="text-xs text-slate-500">({data.actions.length})</span></div>
      {loading ? <p className="text-sm text-slate-500">Loading activity…</p> : data.actions.length === 0 ? <p className="text-sm text-slate-500">No cleanup actions recorded yet.</p> :
        <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="pb-2">Action</th><th className="pb-2">File path</th><th className="pb-2">Size</th><th className="pb-2">Status</th><th className="pb-2">Date</th></tr></thead><tbody>{data.actions.map(action => <tr key={action.id} className="border-t border-slate-100 dark:border-white/10"><td className="py-3 capitalize">{String(action.action).replaceAll('_', ' ')}</td><td className="max-w-xs truncate py-3" title={action.path}>{action.path}</td><td className="py-3">{sizeText(action.size)}</td><td className="py-3">{action.success ? 'Success' : 'Failed'}</td><td className="py-3">{dateText(action.created_at)}</td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}
