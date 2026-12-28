import {auth} from "../lib/firebaseClient";
import {storeScope} from "./storeScope";

export async function storeAction(action,data) {
  const user=storeScope();
  if (!user || auth.currentUser?.uid!==user.uid) throw new Error("Masuk ulang ke akun toko.");
  const token=await auth.currentUser.getIdToken();
  const response=await fetch("/api/store-action",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
    body:JSON.stringify({action,data,storeKey:user.storeKey})
  });
  const result=await response.json();
  if(!response.ok) throw new Error(result.error || "Transaksi gagal.");
  return result;
}

const requests=new WeakMap();
export function storeDirectory(key,callback){
  const user=storeScope();
  let active=true;
  if(!requests.has(user)){
    requests.set(user,storeAction("directory",{}).finally(()=>requests.delete(user)));
  }
  requests.get(user).then(result=>{if(active)callback(result[key]);})
    .catch(()=>{if(active)callback([]);});
  return ()=>{active=false;};
}
