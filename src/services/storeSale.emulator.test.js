/** @jest-environment node */
import {initializeApp,deleteApp} from "firebase/app";
import {getDatabase,connectDatabaseEmulator,get,ref,set,onValue,goOffline} from "firebase/database";
import {commitStoreSale} from "./storeSale";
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
