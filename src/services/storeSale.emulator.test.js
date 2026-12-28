/** @jest-environment node */
import {initializeApp,deleteApp} from "firebase/app";
import {getDatabase,connectDatabaseEmulator,get,ref,set,onValue,goOnline,goOffline} from "firebase/database";
import {commitStoreSale,saveSaleLedger,recoverStoreSales} from "./storeSale";
import {selectReportableSales} from "../utils/sales/selectReportableSales";
import {buildFinalNonImeiStock} from "../features/FiturPenjualan/nonImeiStock/buildFinalNonImeiStock";
import {buildFinalImeiOwnerTracker} from "../utils/stock/stockTransactionOrder";
import {buildDashboardStockRows} from "../utils/stock/buildDashboardStockRows";
import rules from "../../database.rules.json";

const live = process.env.TEST_LOCAL_SALES === "true" ? test : test.skip;
live("Firebase lokal: transaksi, retur, stok, dua kasir dan invoice unik",async()=>{
  const ns="demo-sales-"+Date.now();
  const base="http://127.0.0.1:9054/";
  const apps=[];
  function client(uid) {
    const app=initializeApp({databaseURL:"https://"+ns+".firebaseio.com",projectId:ns},uid);
    apps.push(app);
    const db=getDatabase(app);
    connectDatabaseEmulator(db,"127.0.0.1",9054,{mockUserToken:{sub:uid,user_id:uid}});
    return db;
  }
  const request=(path,data)=> new Promise((resolve,reject)=>{
    const req=require("http").request(base+path+".json?ns="+ns,{method:"PUT",headers:{Authorization:"Bearer owner","Content-Type":"application/json"}},res=>{
      res.resume();
      if(res.statusCode===200) resolve();
      else reject(new Error("Firebase emulator: "+res.statusCode));
    });
    req.on("error",reject);
    req.end(JSON.stringify(data));
  });
  await request(".settings/rules",rules);
  await request("superadmins",{1:{uid:"cashier-A",occupied:true},2:{uid:"cashier-B",occupied:true}});
  const db=client("cashier-A"), second=client("cashier-B");
  const path="toko/shop2/transaksi";
  const name="CIBINONG";
  const row={NAMA_TOKO:name,NAMA_BRAND:"ABC",NAMA_BARANG:"Case",STATUS:"Approved",PAYMENT_METODE:"PEMBELIAN",QTY:5,createdAt:1};
  const phone={...row,NAMA_BARANG:"Phone",IMEI:"123",QTY:1};
  const item={namaBarang:"Case",namaBrand:"ABC",qty:2,hargaAktif:10000};
  const sale={tokoId:"shop2",toko:name,invoice:"INV-1",tanggal:"2026-01-02",items:[item,{...item,namaBarang:"Phone",imeiList:["123","456"],isImei:true}],payment:{grandTotal:40000}};
  let stop;
  try {
    await set(ref(db,path),{a:row,b:phone,c:{...phone,IMEI:"456"}});
    const observed=new Promise((resolve,reject)=>{
      stop=onValue(ref(second,path),snap=>{
        const sales=selectReportableSales(Object.values(snap.val()||{}));
        if(sales.length)resolve(sales);
      },reject);
    });
    const result=await commitStoreSale(db,sale);
    expect(result.detailPending).toBe(false);
    expect(await observed).toHaveLength(1);
    const read=async()=>Object.values((await get(ref(db,path))).val());
    const rows=await read();
    expect(rows.filter(x=>x.saleId===result.id)).toHaveLength(3);
    expect(buildFinalNonImeiStock({transaksi:rows,toko:name})["ABC|CASE"]).toBe(3);
    const dashboard=buildDashboardStockRows({transaksi:rows,namaToko:name});
    expect(dashboard.map(r=>r.qty)).toEqual([3]);
    expect(buildFinalImeiOwnerTracker(rows,String)["456"].active).toBe(false);
    expect((await get(ref(db,"detail_stock/123/status"))).val()).toBe("SOLD");
    await expect(commitStoreSale(db,sale)).rejects.toThrow(/Faktur/);
    await expect(commitStoreSale(db,{...sale,invoice:"NEW"})).rejects.toThrow(/IMEI/);
    expect(await read()).toHaveLength(rows.length);
    const race=await Promise.allSettled([db,second].map((connection,i)=>commitStoreSale(connection,{...sale,invoice:"RACE-"+i,items:[item],payment:{grandTotal:20000}})));
    expect(race.filter(x=>x.status==="fulfilled")).toHaveLength(1);
    expect(buildFinalNonImeiStock({transaksi:await read(),toko:name})["ABC|CASE"]).toBe(1);
    await set(ref(db,path+"/refund"),{...phone,PAYMENT_METODE:"REFUND",createdAt:Date.now()});
    await commitStoreSale(db,{...sale,invoice:"RESELL",payment:{grandTotal:10000},items:[{...sale.items[1],imeiList:["123"],qty:1}]});
    expect(selectReportableSales(await read())).toHaveLength(3);
    await set(ref(db,path+"/in"),{...phone,IMEI:"777",PAYMENT_METODE:"TRANSFER_MASUK",createdAt:10});
    await set(ref(db,path+"/out"),{...phone,IMEI:"777",PAYMENT_METODE:"TRANSFER_KELUAR",TOKO_TUJUAN:"PITARA",createdAt:20});
    const transferred={...sale,invoice:"TRANSFER",payment:{grandTotal:10000},items:[{...sale.items[1],imeiList:["777"],qty:1}]};
    await expect(commitStoreSale(db,transferred)).rejects.toThrow(/IMEI/);
    await set(ref(db,path+"/reject"),{...phone,IMEI:"777",PAYMENT_METODE:"TRANSFER_REJECT",createdAt:30});
    await commitStoreSale(db,transferred);
    expect(selectReportableSales(await read())).toHaveLength(4);
  } finally {
    stop?.();
    for(const app of apps){goOffline(getDatabase(app));await deleteApp(app);}
  }
},30000);

// Pause the actual SDK connection after the server acknowledges the ledger
// but before commitStoreSale can send any IMEI updates.
let mockAfterCommit;
jest.mock("firebase/database",()=>{
  const sdk=jest.requireActual("firebase/database");
  return {...sdk,runTransaction:async (...args)=>{
    const result=await sdk.runTransaction(...args);
    if(result.committed) mockAfterCommit?.();
    return result;
  }};
});

const stores = ["CILANGKAP PUSAT","CIBINONG","GAS ALAM","CITEUREUP","MARKETPLACE","METLAND 1",
  "METLAND 2","PITARA","KOTA WISATA","SAWANGAN","BENGKEL","CIBUBUR"];

live("two cashiers, last unit and reconnect across all stores", async () => {
  const ns = "demo-races-"+Date.now();
  const apps = [];
  function client(name,uid=name) {
    const app = initializeApp({databaseURL:"https://"+ns+".firebaseio.com",projectId:ns},name);
    apps.push(app);
    const db = getDatabase(app);
    connectDatabaseEmulator(db,"127.0.0.1",9054,{mockUserToken:{sub:uid,user_id:uid}});
    return db;
  }
  const seed = (path,data) => new Promise((resolve,reject)=>{
    const req=require("http").request("http://127.0.0.1:9054/"+path+".json?ns="+ns,
      {method:"PUT",headers:{Authorization:"Bearer owner","Content-Type":"application/json"}},res=>{
      res.resume();
      if(res.statusCode===200) resolve();
      else reject(new Error("Emulator: "+res.statusCode));
    });
    req.on("error",reject);
    req.end(JSON.stringify(data));
  });
  await seed(".settings/rules",rules);
  await seed("superadmins",{1:{uid:"qaA",occupied:true},2:{uid:"qaB",occupied:true},3:{uid:"verify",occupied:true}});
  const a=client("qaA"), b=client("qaB"), observer=client("verify");
  const read=async (db,path)=>(await get(ref(db,path))).val();
  try {
    for(const [index,toko] of stores.entries()){
      const tokoId=String(index+1);
      const path="toko/"+tokoId+"/transaksi";
      const stops=[];
      try {
        const watch=async (key,ready=()=>true)=>new Promise((resolve,reject)=>{
          stops.push(onValue(ref(a,key),snap=>{if(ready(snap))resolve();},reject));
        });
        await set(ref(b,"toko/"+toko+"/transaksi/old"),{STATUS:"Pending",NAMA_TOKO:toko});
        await watch("toko/"+toko+"/transaksi");
        for(const mode of ["race","offline","retry","afterCommit","restart"]){
          for(const serialized of [true,false]){
            const imei=serialized ? "000000000"+tokoId.padStart(2,"0")+"000"+["race","offline","retry","afterCommit","restart"].indexOf(mode) : "";
            const name=(serialized?"PHONE":"CASE")+mode.toUpperCase();
            const purchase={NAMA_TOKO:toko,NAMA_BRAND:"QA",NAMA_BARANG:name,IMEI:imei,
              PAYMENT_METODE:"PEMBELIAN",STATUS:"Approved",QTY:1,createdAt:1};
            await set(ref(b,path+"/buy"+name),purchase);
            if(imei){
              const inventory="inventory/"+toko+"/"+imei;
              await set(ref(b,inventory),{STATUS:"AVAILABLE"});
              await watch(inventory);
            }
            await watch(path,snap=>snap.hasChild("buy"+name));
            const invoice="QA-"+tokoId+"-"+name;
            const sale={toko,tokoId,invoice,tanggal:"2026-12-28",payment:{grandTotal:1},
              items:[{namaBrand:"QA",namaBarang:name,qty:1,hargaAktif:1,isImei:serialized,imeiList:imei?[imei]:[]}]};
            const other={...sale,invoice:invoice+"-B"};
            let results;
            if(mode==="restart"){
              const closed=client("qaRestart","qaA");
              const {id}=await saveSaleLedger(closed,sale);
              goOffline(closed);
              await deleteApp(apps.pop());
              const saved=await read(observer,path+"/"+id);
              expect(!!saved.pendingImei).toBe(serialized);
              expect(await recoverStoreSales(b)).toBe(serialized?1:0);
              expect(await recoverStoreSales(observer)).toBe(0);
              await expect(commitStoreSale(b,sale)).rejects.toThrow(/Faktur/);
              expect((await read(observer,path+"/"+id)).pendingImei).toBeUndefined();
            }else if(mode==="afterCommit"){
              let signal;
              const paused=new Promise(resolve=>{signal=resolve;});
              mockAfterCommit=()=>{goOffline(a);signal();};
              const first=commitStoreSale(a,sale);
              try{
                await Promise.race([paused,first.then(()=>{throw Error("disconnect hook missed");})]);
                mockAfterCommit=undefined;
                const committed=Object.values(await read(observer,path));
                expect(committed.filter(r=>r.invoice===invoice)).toHaveLength(1);
                const retry=await Promise.allSettled([commitStoreSale(b,sale)]);
                expect(retry[0].status).toBe("rejected");
                results=retry;
              }finally{
                mockAfterCommit=undefined;
                goOnline(a);
              }
              results.push(...await Promise.allSettled([first]));
            }else if(mode==="race"){
              results=await Promise.allSettled([commitStoreSale(a,sale),commitStoreSale(b,other)]);
            }else{
              goOffline(a);
              const pending=Promise.allSettled([commitStoreSale(a,sale)]);
              try{
                if(mode==="offline"){
                  const winner=await commitStoreSale(b,other);
                  expect(winner.detailPending).toBe(false);
                }else{
                  await new Promise(resolve=>setTimeout(resolve,50));
                  const before=Object.values(await read(observer,path));
                  expect(before.some(r=>r.invoice===invoice)).toBe(false);
                }
              }finally{goOnline(a);}
              results=await pending;
              if(mode==="retry")results.push(...await Promise.allSettled([commitStoreSale(a,sale)]));
            }
            if(mode==="retry"){
              expect(results[1].status).toBe("rejected");
              expect(results[1].reason.message).toMatch(/Faktur/);
            }
            if(mode!=="restart"){
              const ok=results.filter(r=>r.status==="fulfilled");
              if(ok.length!==(mode==="offline"?0:1))throw Error([toko,name,results.map(r=>r.reason?.message||"OK")].join(" "));
              for(const result of ok)expect(result.value.detailPending).toBe(false);
            }
            const rows=Object.values(await read(observer,path));
            const movements=rows.filter(r=>r.PAYMENT_METODE==="PENJUALAN"&&r.NAMA_BARANG===name);
            expect(movements).toHaveLength(1);
            expect(movements[0].QTY).toBe(1);
            expect(rows.filter(r=>r.NAMA_BARANG===name&&r.PAYMENT_METODE==="PEMBELIAN")).toHaveLength(1);
            expect(buildDashboardStockRows({transaksi:rows,namaToko:toko})).toHaveLength(0);
            expect(rows.filter(r=>r.invoice===invoice||r.invoice===other.invoice)).toHaveLength(1);
            if(imei){
              expect(buildFinalImeiOwnerTracker(rows,String)[imei].active).toBe(false);
              expect(await read(observer,"detail_stock/"+imei)).toMatchObject({STATUS:"SOLD",sold:true,toko,SOLD_BY:movements[0].NO_INVOICE});
              expect(await read(observer,"inventory/"+toko+"/"+imei+"/STATUS")).toBe("SOLD");
            }else{
              const stock=buildFinalNonImeiStock({transaksi:rows,toko});
              expect(stock["QA|"+name]).toBe(0);
            }
          }
        }
        console.log(tokoId,toko,"10 checks passed");
      }finally{for(const stop of stops)stop();}
    }
  }finally{
    for(const app of apps){goOffline(getDatabase(app));await deleteApp(app);}
  }
},180000);
