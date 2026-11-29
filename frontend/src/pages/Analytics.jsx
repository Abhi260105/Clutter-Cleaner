import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { RefreshCw, Download, Database, Files, HardDrive, Copy } from 'lucide-react';
import { api, errorMessage } from '../services/api.js';

const COLORS = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#64748b'];
const bytes = (n=0) => { let v=Number(n)||0, i=0, u=['B','KB','MB','GB','TB']; while(v>=1024&&i<u.length-1){v/=1024;i++;} return `${v.toFixed(2)} ${u[i]}`; };
export default function Analytics(){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 async function load(){setLoading(true);setError('');try{setData(await api.getAnalytics());}catch(e){setError(errorMessage(e,'Could not load analytics. Run a scan first.'));}finally{setLoading(false);}}
 useEffect(()=>{load();},[]);
 const categories=(data?.categories||[]).map(x=>({...x,name:x.category,bytes:Number(x.size||0),count:Number(x.count||0)}));
 const download=(kind)=>{window.location.assign(`/api/features/analytics/export.${kind}`);};
 if(loading)return <div className="card p-8">Loading analytics…</div>;
 return <div className="space-y-6"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-sm font-semibold text-violet-600">INSIGHTS</p><h1 className="text-2xl font-bold">Storage Analytics</h1><p className="mt-1 text-sm text-slate-500">Based on your latest completed scan.</p></div><div className="flex gap-2"><button className="btn-primary" onClick={()=>download('csv')}><Download size={16}/> CSV</button><button className="btn-primary" onClick={()=>download('pdf')}><Download size={16}/> PDF</button><button className="rounded-xl border px-3" onClick={load}><RefreshCw size={16}/></button></div></div>
 {error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
 {data&&<><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[[Files,'Files scanned',data.total_files],[Database,'Total scanned size',bytes(data.total_size)],[HardDrive,'Large files',data.large_files],[Copy,'Duplicate groups',data.duplicate_groups]].map(([Icon,label,value])=><div className="card p-5" key={label}><Icon className="mb-3 text-violet-500"/><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold">{value??0}</p></div>)}</div>
 <div className="grid gap-5 xl:grid-cols-2"><section className="card p-5"><h2 className="mb-4 font-semibold">Storage by file category</h2><div className="h-72">{categories.length?<ResponsiveContainer width="100%" height="100%"><BarChart data={categories}><XAxis dataKey="name"/><YAxis tickFormatter={v=>bytes(v)}/><Tooltip formatter={v=>bytes(v)}/><Bar dataKey="bytes" fill="#8b5cf6" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer>:<p className="text-sm text-slate-500">No category data available.</p>}</div></section>
 <section className="card p-5"><h2 className="mb-4 font-semibold">File count distribution</h2><div className="h-72">{categories.length?<ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categories} dataKey="count" nameKey="name" outerRadius={95} label>{categories.map((x,i)=><Cell key={x.name} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip/><Legend/></PieChart></ResponsiveContainer>:<p className="text-sm text-slate-500">No category data available.</p>}</div></section></div>
 <section className="card overflow-hidden"><h2 className="border-b p-5 font-semibold">Category details</h2><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500"><th className="p-3">Category</th><th className="p-3">Files</th><th className="p-3">Storage</th></tr></thead><tbody>{categories.map(c=><tr key={c.name} className="border-t"><td className="p-3 capitalize">{c.name}</td><td className="p-3">{c.count}</td><td className="p-3">{bytes(c.bytes)}</td></tr>)}</tbody></table></div></section></>}
 </div>;
}
