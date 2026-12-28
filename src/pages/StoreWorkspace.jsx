import React, { useEffect, useMemo, useState } from "react";
import { Navigate, NavLink, useLocation } from "react-router-dom";
import { equalTo, onValue, orderByChild, query, ref } from "firebase/database";
import { ArrowLeftRight, BarChart3, ClipboardList, LogOut, Search, Store, Users } from "lucide-react";
import { db } from "../lib/firebaseClient";
import TOKO_LABELS from "../data/TokoLabels";
import { selectReportableSales } from "../utils/sales/selectReportableSales";
import { buildDashboardStockRows } from "../utils/stock/buildDashboardStockRows";
import StoreAdmins from "./StoreAdmins";

export function staffPages(user) {
  const pages = [
    {path:"/toko/"+user.toko, title:"Dashboard Toko", icon:Store},
    {path:"/sales-report", title:"Laporan Penjualan", report:true},
    {path:"/laporan-retur", title:"Laporan Retur/Refund", report:true},
    {path:"/stok-opname", title:"Laporan Stok Opname", report:true},
    {path:"/laporan-summary-transfer", title:"Summary Transfer Barang", report:true},
    {path:"/transfer-barang", title:"Transfer Gudang", icon:ArrowLeftRight}
  ];
  if (user.role === "picadmin") pages.push({path:"/user-management",title:"User Management",icon:Users});
  return pages;
}

const money = value => "Rp " + Number(value || 0).toLocaleString("id-ID");
const date = r => r.tanggal || r.TANGGAL_TRANSAKSI || "—";
const product = item => [item.namaBrand || item.NAMA_BRAND, item.namaBarang || item.NAMA_BARANG].filter(Boolean).join(" ");
const newest = (a,b) => String(date(b)).localeCompare(String(date(a)));
const nameOf = row => String(row.NAMA_TOKO || row.toko || "").trim().toUpperCase();

function useStoreData(user, transfers, enabled) {
  const name = TOKO_LABELS[user.toko];
  const [data,setData] = useState(null);
  const scope = JSON.stringify([user.uid,user.storeKey,name,transfers]);
  useEffect(()=>{
    if (!enabled) return;
    const source = transfers ? ["tokoPengirim","ke"].map(field=>
      query(ref(db,"transfer_barang"),orderByChild(field),equalTo(name))) :
      [...new Set([name,user.storeKey])].map(key=>ref(db,"toko/"+key+"/transaksi"));
    let cancelled=false;
    const parts = new Map();
    const stops=source.map((path,i)=>onValue(path,snap=>{
      if(cancelled) return;
      parts.set(i,snap.val() || {});
      if(parts.size!==source.length) return;
      const merged=Object.assign({},...source.map((_,index)=>parts.get(index)));
      const rows=Object.entries(merged).filter(([,r])=>r && (transfers ?
        r.tokoPengirim===name || r.ke===name : (!nameOf(r) || nameOf(r)===name)))
        .map(([id,r])=>({...r,id})).sort(newest);
      setData({scope,rows});
    },()=>{
      cancelled=true;
      setData({scope,error:"Data toko tidak dapat dimuat. Periksa izin akun dan koneksi Firebase."});
    }));
    return ()=>{cancelled=true;stops.forEach(stop=>stop());};
  },[scope,enabled,name,user.storeKey,transfers]);
  return data?.scope===scope ? data : null;
}

function Metrics({items}) {
  return <div className="grid gap-3 sm:grid-cols-3">{items.map(([label,value])=>
    <div key={label} className="rounded-xl border bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-bold text-indigo-950">{value}</p>
    </div>)}</div>;
}

function Table({title,columns,rows}) {
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const filtered=rows.filter(row=>row.join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const last=Math.max(0,Math.ceil(filtered.length/20)-1);
  const current=Math.min(last,page);
  return <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      <h2 className="font-semibold">{title} · {filtered.length}</h2>
      <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
        <Search size={16}/><input type="search" aria-label={"Cari "+title} placeholder="Cari data..." value={search}
          onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
      </label>
    </div>
    <div className="overflow-auto"><table className="w-full text-left text-sm">
      <thead className="bg-indigo-50 text-indigo-950"><tr>{columns.map(c=><th key={c} className="p-3 whitespace-nowrap">{c}</th>)}</tr></thead>
      <tbody>{filtered.slice(current*20,current*20+20).map((row,i)=><tr key={i} className="border-t hover:bg-slate-50">
        {row.map((cell,j)=><td key={j} className="p-3 whitespace-nowrap">{cell ?? "—"}</td>)}
      </tr>)}</tbody>
    </table></div>
    {!filtered.length && <p className="p-6 text-center text-slate-500">Tidak ada data yang sesuai.</p>}
    {last>0 && <div className="flex gap-4 justify-end border-t p-3 text-sm">
      <button disabled={!current} onClick={()=>setPage(current-1)}>Sebelumnya</button>
      {current+1} / {last+1}<button disabled={current===last} onClick={()=>setPage(current+1)}>Berikutnya</button>
    </div>}
  </section>;
}

export function StoreReport({rows,name,path}) {
  const sales=useMemo(()=>selectReportableSales(rows),[rows]);
  if(path==="/transfer-barang" || path==="/laporan-summary-transfer"){
    const incoming=rows.filter(r=>r.ke===name);
    const sum=list=>list.reduce((n,r)=>n+(r.status==="Approved"?Number(r.qty||0):0),0);
    const summary=path==="/laporan-summary-transfer";
    const groups=new Map();
    for(const r of rows){
      const dir=r.ke===name?"Masuk":"Keluar";
      const partner=r.ke===name?r.tokoPengirim:r.ke;
      const key=JSON.stringify([dir,partner,r.status]);
      const item=groups.get(key)||[dir,partner,r.status,0,0];
      item[3]++;item[4]+=Number(r.qty||0);groups.set(key,item);
    }
    return <>
      <Metrics items={[["Unit masuk disetujui",sum(incoming)],["Unit keluar disetujui",sum(rows.filter(r=>r.tokoPengirim===name))],
        ["Baris menunggu",rows.filter(r=>r.status==="Pending").length]]}/>
      {summary ? <Table title="Ringkasan transfer" columns={["Arah","Toko terkait","Status","Baris","Unit"]} rows={[...groups.values()]}/> :
        <Table title="Riwayat transfer" columns={["Tanggal","No. DO","Surat jalan","Dari","Ke","Brand","Barang","IMEI","Jumlah","Status"]}
          rows={rows.map(r=>[date(r),r.noDo,r.noSuratJalan,r.tokoPengirim,r.ke,r.brand,r.barang,r.imeis?.join(", ")||"—",r.qty,r.status])}/>}
    </>;
  }
  if(path==="/sales-report") return <Table title="Faktur penjualan" columns={["Tanggal","Faktur","Barang","IMEI","Jumlah","Total"]}
    rows={sales.map(r=>[date(r),r.invoice||r.NO_INVOICE,r.items.map(product).join(", "),
      r.items.flatMap(i=>i.imeiList || []).join(", ")||"—",r.items.reduce((n,i)=>n+Number(i.qty||0),0),money(r.payment?.grandTotal||r.TOTAL)])}/>;
  if(path==="/laporan-retur") return <Table title="Barang dikembalikan" columns={["Tanggal","Dokumen","Jenis","Barang","IMEI","Jumlah"]}
    rows={rows.filter(r=>["REFUND","RETUR","RETURN"].includes(r.PAYMENT_METODE)&&r.STATUS!=="REFUND_DELETED"&&r.QTY)
      .map(r=>[date(r),r.NO_INVOICE,r.PAYMENT_METODE,product(r),r.IMEI||"—",r.QTY])}/>;
  const stock=buildDashboardStockRows({transaksi:rows,namaToko:name});
  const total=stock.reduce((n,r)=>n+Number(r.qty||0),0);
  const serial=stock.filter(r=>r.imei).length;
  const opname=path==="/stok-opname";
  return <>
    <Metrics items={opname ? [["Total unit",total],["Ber-IMEI",serial],["Non-IMEI",total-serial]] :
      [["Stok tersedia",total],["Faktur penjualan",sales.length],["Omzet",money(sales.reduce((n,r)=>n+Number(r.payment?.grandTotal||r.TOTAL||0),0))]]}/>
    {opname && <Table title="Riwayat stok opname" columns={["Tanggal","Dokumen","Barang","Koreksi","Keterangan","Status"]}
      rows={rows.filter(r=>["STOK OPNAME","VOID OPNAME"].includes(r.PAYMENT_METODE))
        .map(r=>[date(r),r.NO_INVOICE,product(r),r.QTY,r.KETERANGAN,r.STATUS])}/>}
    <Table title="Stok toko" columns={["Brand","Barang","IMEI","Jumlah","Sumber"]}
      rows={stock.map(r=>[r.brand,r.barang,r.imei||"—",r.qty,r.keterangan])}/>
  </>;
}

export default function StoreWorkspace({user,logout}) {
  const {pathname}=useLocation();
  const pages=staffPages(user);
  const current=pages.find(page=>page.path===pathname);
  const name=TOKO_LABELS[user.toko];
  const users=pathname==="/user-management";
  const transfers=["/transfer-barang","/laporan-summary-transfer"].includes(pathname);
  const data=useStoreData(user,transfers,!!current && !!name && !users);
  if(!current) return <Navigate to={pages[0].path} replace/>;
  return <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
    <aside className="bg-slate-900 p-4 text-white lg:w-64 lg:shrink-0">
      <div className="p-3 font-bold tracking-wide">MILA PHONE</div>
      <nav aria-label="Menu toko" className="grid gap-1 sm:grid-cols-2 lg:grid-cols-1">
        {pages.map(({path,title,icon:Icon=ClipboardList,report},i)=><React.Fragment key={path}>
          {i===1 && <h2 className="col-span-full mt-3 flex items-center gap-2 px-3 py-2 text-xs uppercase tracking-wider text-slate-300"><BarChart3 size={16}/>Laporan</h2>}
          <NavLink end to={path} className={({isActive})=>"flex items-center gap-2 rounded-lg py-3 text-sm "+(report?"pl-5 pr-2 ":"px-3 ")+(isActive?"bg-indigo-600 text-white":"text-slate-200 hover:bg-slate-800")}>
            <Icon size={17}/>{title}
          </NavLink>
        </React.Fragment>)}
      </nav>
    </aside>
    <main className="min-w-0 flex-1">
      <header className="flex items-center justify-between gap-3 border-b bg-white p-4">
        <div><strong>{name}</strong><p className="text-sm text-slate-600">{user.role==="picadmin"?"PIC Admin":"Admin"} · {user.name||user.username}</p></div>
        <button onClick={logout} className="flex items-center gap-2 rounded-lg border p-2 text-sm"><LogOut size={16}/>Keluar</button>
      </header>
      <div key={pathname} className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
        <h1 className="text-2xl font-bold">{current.title}</h1>
        {users ? <StoreAdmins user={user}/> : data?.error ? <p role="alert">{data.error}</p> :
          data?.rows ? <StoreReport rows={data.rows} path={pathname} name={name}/> : <p role="status">Memuat data toko…</p>}
      </div>
    </main>
  </div>;
}
