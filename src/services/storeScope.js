import {ref,query,orderByChild,equalTo,onValue} from "firebase/database";
import TOKO_LABELS from "../data/TokoLabels";

// The verified session selects subscriptions. Firebase rules authorize each read.
let scope = null;
export function setStoreScope(user) {
  scope = ["admin","picadmin"].includes(user?.role)
    ? {...user,tokoNama:TOKO_LABELS[user.toko]} : null;
}
export const storeScope = () => scope;

function combine(sources,callback) {
  const current=scope, parts=new Map();
  const stops=sources.map((source,index)=>onValue(source,snap=>{
    if(scope?.uid!==current.uid || scope?.storeKey!==current.storeKey) return;
    parts.set(index,snap.val()||{});
    if(parts.size===sources.length)
      callback(Object.assign({},...sources.map((_,i)=>parts.get(i))));
  },()=>callback({})));
  return ()=>stops.forEach(stop=>stop());
}
export function scopedRows(db,callback) {
  const {storeKey,tokoNama}=scope;
  return combine([...new Set([tokoNama,storeKey])].map(key=>ref(db,"toko/"+key+"/transaksi")),data=>{
    callback(Object.entries(data).filter(([,r])=>r && (!r.NAMA_TOKO || String(r.NAMA_TOKO).trim().toUpperCase()===tokoNama))
      .map(([id,r])=>({...r,id,tokoId:storeKey,NAMA_TOKO:tokoNama}))
      .sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0)));
  });
}
export function scopedTransfers(db,callback) {
  const name=scope.tokoNama;
  return combine(["tokoPengirim","ke"].map(field=>query(ref(db,"transfer_barang"),orderByChild(field),equalTo(name))),
    data=>callback(Object.entries(data).filter(([,r])=>r.ke===name || r.tokoPengirim===name).map(([id,r])=>({...r,id}))));
}
export function scopedDetails(db,callback) {
  return combine(["toko","NAMA_TOKO"].map(field=>query(ref(db,"detail_stock"),orderByChild(field),equalTo(scope.tokoNama))),callback);
}
export function rowsSnapshot(rows) {
  return {exists:()=>rows.length>0,forEach:visit=>rows.forEach(row=>visit({key:row.id,val:()=>row}))};
}
