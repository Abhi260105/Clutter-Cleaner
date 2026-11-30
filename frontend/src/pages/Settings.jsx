import { useEffect, useState } from 'react';
import { Save, RefreshCw, Settings as SettingsIcon } from 'lucide-react';
import { api, errorMessage } from '../services/api.js';

const DEFAULTS = { large_file_threshold_mb: 100, old_download_days: 30, theme: 'light', ai_enabled: false, ai_model: 'llama3.2', cleanup_mode: 'quarantine', confirm_before_cleanup: true, scan_locations: [] };

export default function SettingsPage() {
  const [form, setForm] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    api.getSettings().then(data => { if (active) setForm({ ...DEFAULTS, ...data }); })
      .catch(e => { if (active) setError(errorMessage(e, 'Could not load settings.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const change = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const save = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try { const saved = await api.updateSettings(form); setForm({ ...DEFAULTS, ...saved }); setMessage('Settings saved successfully.'); }
    catch (e) { setError(errorMessage(e, 'Could not save settings.')); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="p-6 text-sm text-slate-500">Loading settings…</div>;
  return <div className="space-y-6 p-4 md:p-6">
    <div><p className="text-sm text-slate-500">Preferences</p><h1 className="text-2xl font-bold text-slate-900 dark:text-white">Settings</h1><p className="mt-1 text-sm text-slate-500">Configure scan thresholds and cleanup behaviour.</p></div>
    {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {message && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{message}</div>}
    <form onSubmit={save} className="max-w-3xl space-y-5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-navy-900">
      <div className="flex items-center gap-2"><SettingsIcon size={19}/><h2 className="font-semibold">Scanner preferences</h2></div>
      <label className="block text-sm font-medium">Large file threshold (MB)<input type="number" min="1" max="1048576" value={form.large_file_threshold_mb} onChange={e => change('large_file_threshold_mb', Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-navy-950 dark:text-white" /></label>
      <label className="block text-sm font-medium">Old file age (days)<input type="number" min="1" max="36500" value={form.old_download_days} onChange={e => change('old_download_days', Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-navy-950 dark:text-white" /></label>
      <div className="border-t border-slate-100 pt-4 dark:border-white/10"><h2 className="mb-3 font-semibold">Cleanup preferences</h2>
        <label className="block text-sm font-medium">Default cleanup method<select value={form.cleanup_mode} onChange={e => change('cleanup_mode', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-navy-950 dark:text-white"><option value="quarantine">Quarantine (safer)</option><option value="recycle_bin">Recycle Bin</option></select></label>
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.confirm_before_cleanup)} onChange={e => change('confirm_before_cleanup', e.target.checked)}/> Ask for confirmation before cleanup</label>
      </div>
      <div className="border-t border-slate-100 pt-4 dark:border-white/10"><h2 className="mb-3 font-semibold">AI preferences</h2>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.ai_enabled)} onChange={e => change('ai_enabled', e.target.checked)}/> Enable AI suggestions</label>
        <label className="mt-3 block text-sm font-medium">Ollama model<input type="text" value={form.ai_model || ''} onChange={e => change('ai_model', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-navy-950 dark:text-white" placeholder="llama3.2" /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3"><button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2"><Save size={16}/>{saving ? 'Saving…' : 'Save settings'}</button><button type="button" onClick={() => { setForm(DEFAULTS); setMessage('Defaults loaded. Save to apply them.'); setError(''); }} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"><RefreshCw size={16}/> Reset form</button></div>
      <p className="text-xs text-slate-500">Settings are stored in your MySQL database. Changing thresholds affects future scans; it does not automatically rescan existing files.</p>
    </form>
  </div>;
}
