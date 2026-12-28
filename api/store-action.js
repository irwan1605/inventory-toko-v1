const {randomUUID}=require("node:crypto");
const {databaseAccess}=require("./delete-staff");
const {validateAvailability}=require("../src/services/checkSale.js");
const {stageImei}=require("../src/services/imeiStock.js");
const base="https://inventory-toko-7d94b-default-rtdb.asia-southeast1.firebasedatabase.app";
const sa="inventory-store-runtime@inventory-toko-7d94b.iam.gserviceaccount.com";
const check=(ok,message="Transaksi tidak diizinkan.",status=403)=>{
  if(!ok) throw Object.assign(new Error(message),{status});
};
const valid=s=>typeof s==="string" && !!s.trim() && !/[.#$\[\]\/\x00-\x1f]/.test(s) && s.length<160;
const pick=(obj,keys)=>Object.fromEntries(keys.split(" ").filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
async function credentials(){
  const result=await fetch("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"+sa+":generateAccessToken",{
    method:"POST",headers:{Authorization:"Bearer "+await databaseAccess(),"Content-Type":"application/json"},
    body:JSON.stringify({scope:["https://www.googleapis.com/auth/firebase.database","https://www.googleapis.com/auth/userinfo.email"],lifetime:"300s"})
  });
  check(result.ok,"Identitas layanan toko belum tersedia.",503);
  return (await result.json()).accessToken;
}
function database(token){
  return async(path,method="GET",data,etag)=>{
    const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
    if(method==="GET") headers["X-Firebase-ETag"]="true";
    if(etag) headers["if-match"]=etag;
    const response=await fetch(base+"/"+path.split("/").map(encodeURIComponent).join("/")+".json",{
      method,headers,body:JSON.stringify(data),signal:AbortSignal.timeout(10000)
    });
    check(response.status!==412,"Data berubah. Muat ulang dan coba lagi.",409);
    check(response.ok,"Akses database transaksi gagal.",503);
    return {value:await response.json(),etag:response.headers.get("etag")};
  };
}
async function transact(db,user,action,data) {
  const {uid,storeKey:key,role}=user;
  check(user.active===true && ["admin","picadmin"].includes(role) && valid(key));
  const get=async path=>(await db(path)).value;
  const stores=await get("masterToko");
  const name=stores[key]?.nama;
  const resolve=shop=>{
    const ids=Object.keys(stores).filter(id=>stores[id]?.nama===shop);
    check(valid(shop)&&ids.length===1 && valid(ids[0]));
    return ids[0];
  };
  check(resolve(name)===key && (!data.NAMA_TOKO || data.NAMA_TOKO===name));
  if(action==="directory"){
    const rows=async(path,field,fields)=>Object.values(await get(path)||{})
      .filter(row=>String(row?.[field]||"").trim().toUpperCase()===name)
      .map((row,i)=>({id:String(i),...pick(row,fields)}));
    const [employees,sales,heads]=await Promise.all([
      rows("karyawan","TOKO_BERTUGAS","NAMA JABATAN HANDLE"),
      rows("dataManagement/masterSales","namaToko","namaSales namaToko"),
      rows("dataManagement/masterStoreHead","namaToko","namaSH namaToko")
    ]);
    return {employees,sales,heads};
  }
  const time=Date.now(),changes={};
  const path="toko/"+key+"/transaksi/";
  const history=async shop=>{
    const [legacy,rows]=await Promise.all([get("toko/"+shop+"/transaksi"),get("toko/"+resolve(shop)+"/transaksi")]);
    return Object.values({...legacy,...rows});
  };
  const validate=async(shop,items,invoice)=>{
    const rows=await history(shop);
    try {validateAvailability(rows,{items,toko:shop,invoice});}
    catch {check(false,"Stok, IMEI, atau nomor faktur tidak tersedia.",409);}
  };
  const unit=async(shop,imei)=>{
    check(valid(imei));
    const [inv,detail]=await Promise.all([get("inventory/"+shop+"/"+imei),get("detail_stock/"+imei)]);
    check(!detail?.toko || detail.toko===shop,"IMEI bukan milik toko ini.",409);
    return inv;
  };
  const id=randomUUID();
  let claim;
  if(action==="sale"){
    check(data.toko===name && String(data.tokoId)===key && typeof data.invoice==="string" && data.invoice.trim() && Array.isArray(data.items) && data.items.length);
    const {invoice,items,tanggal,payment}=data;
    const total=items.reduce((sum,i)=>sum+i.qty*i.hargaAktif,0);
    check(Number.isFinite(total)&&total>0&&Number(payment?.grandTotal)===total);
    await validate(name,items,invoice);
    changes[path+id]={invoice,items,tanggal,payment,user:data.user||{},createdBy:uid,id,trxKey:id,createdAt:time,tokoId:key,toko:name,NAMA_TOKO:name,statusPembayaran:"OK"};
    for(const item of items){
      for(const code of item.imeiList?.length?item.imeiList:[""]){
        const imei=String(code).trim().toUpperCase(),qty=imei?1:item.qty,movement=randomUUID();
        const brand=item.namaBrand,barang=item.namaBarang;
        changes[path+movement]={saleId:id,createdAt:time,TANGGAL_TRANSAKSI:tanggal,NO_INVOICE:invoice,NAMA_TOKO:name,
          NAMA_BRAND:brand,NAMA_BARANG:barang,KATEGORI_BRAND:item.kategoriBarang||"",QTY:qty,IMEI:imei,
          HARGA_UNIT:item.hargaAktif,TOTAL:item.hargaAktif*qty,PAYMENT_METODE:"PENJUALAN",STATUS:"Approved"};
        if(imei){
          const inv=await unit(name,imei);
          check(!inv?.TRANSFER_ID&&!inv?.LOCK_TRANSFER&&inv?.STATUS!=="RESERVED");
          stageImei(changes,{imei,toko:name,brand,barang,action:"PENJUALAN",invoice,refund:false,time});
          changes["imei_refund_lock/"+imei]=null;
          changes["imeiAuditLog/"+movement]={imei,aksi:"SALE",toko:name,tokoId:key,invoice,user:uid,time};
        }
      }
    }
  } else if(action==="refund" || action==="editSale"){
    check(valid(data.id));
    const target=path+data.id;
    const sale=await get(target);
    check(sale?.toko===name && sale.invoice && Array.isArray(sale.items) && !sale.deleted && !sale.refundProcessed &&
      !sale.refundLocked && !sale.pendingImei && sale.statusPembayaran!=="REFUND","Faktur tidak dapat diubah.",409);
    changes[target+"/updatedAt"]=time;
    changes[target+"/updatedBy"]=uid;
    if(action==="editSale"){
      changes[target+"/user"]={...sale.user,...pick(data.user||{},"namaPelanggan noTlpPelanggan storeHead namaSales")};
      changes[target+"/payment"]={...sale.payment,...pick(data.payment||{},"status namaMdr nominalMdr tenor cicilan")};
    }else{
      changes[target+"/refundProcessed"]=true;
      changes[target+"/refundLocked"]=true;
      changes[target+"/refundAt"]=time;
      changes[target+"/storeRefundMovements"]=true;
      changes[target+"/statusPembayaran"]="REFUND";
      for(const item of sale.items){
        for(const imei of item.imeiList?.length?item.imeiList:["NON-IMEI"]){
          const tracked=imei!=="NON-IMEI";
          if(tracked){
            const inv=await unit(name,imei);
            const detail=await get("detail_stock/"+imei);
            check(inv?.STATUS==="SOLD" && detail?.SOLD_BY===sale.invoice,"IMEI tidak sesuai dengan faktur.",409);
            stageImei(changes,{imei,toko:name,brand:item.namaBrand,barang:item.namaBarang,action:"REFUND",refund:true,time});
          }
          changes[path+randomUUID()]={NO_INVOICE:"REF-"+sale.invoice,NAMA_TOKO:name,TANGGAL_TRANSAKSI:new Date(time+25200000).toISOString().slice(0,10),
            NAMA_BRAND:item.namaBrand,NAMA_BARANG:item.namaBarang,KATEGORI_BRAND:item.kategoriBarang||"",IMEI:imei,QTY:tracked?1:item.qty,
            STATUS:"REFUND",PAYMENT_METODE:"REFUND",IS_REFUND:true,createdAt:time,CREATED_AT:time,createdBy:uid,refundSaleId:data.id};
        }
      }
    }
  } else if(action==="transfer"){
    check(Array.isArray(data.items)&&data.items.length);
    const batch=[],seen=new Set();
    for(const item of data.items){
      check(item.tokoPengirim===name && resolve(item.ke)!==key && item.noDo && item.barang && item.brand);
      const imeis=(item.imeis||[]).map(i=>String(i).trim().toUpperCase());
      const transferId=randomUUID();
      batch.push({namaBrand:item.brand,namaBarang:item.barang,imeiList:imeis,qty:item.qty,hargaAktif:1});
      changes["transfer_barang/"+transferId]={...pick(item,"ke noDo noSuratJalan pengirim kategori brand barang tanggal qty supplier REFUND_IMEIS RETUR_IMEIS"),
        imeis,tokoPengirim:name,id:transferId,status:"Pending",createdAt:time,createdBy:uid};
      for(const imei of imeis){
        const inv=await unit(name,imei);
        check(!seen.has(imei)&&!inv?.TRANSFER_ID&&!inv?.LOCK_TRANSFER&&inv?.STATUS!=="RESERVED");
        seen.add(imei);
        changes["imei_lock/"+imei]={transferId,tokoAsal:name,status:"LOCKED",createdAt:time};
        stageImei(changes,{imei,toko:name,brand:item.brand,barang:item.barang,action:"PENDING",transferId,time});
      }
    }
    await validate(name,batch,id);
  } else if(["print","approve","reject"].includes(action)){
    check(valid(data.id));
    const target="transfer_barang/"+data.id;
    const transfer=await get(target);
    check(transfer && (transfer.ke===name || (action==="print" && transfer.tokoPengirim===name)));
    const {tokoPengirim:from,ke,brand,barang,imeis=[],qty,noSuratJalan,tanggal}=transfer;
    const source=resolve(from);
    check(source!==resolve(ke));
    if(action==="print"||action==="approve"){
      changes["surat_jalan/"+id]={noSuratJalan,noDo:transfer.noDo,tanggal,pengirim:transfer.pengirim,tokoPengirim:from,tokoTujuan:ke,
        items:[{brand,barang,imeis,qty}],totalQty:qty,barang,qty,imeis,createdBy:uid,createdAt:time};
      changes[target+"/suratJalanId"]=id;
    }
    if(action!=="print"){
      check(transfer.status==="Pending","Transfer sudah diproses.",409);
      const approve=action==="approve";
      if(approve) await validate(from,[{namaBrand:brand,namaBarang:barang,qty:Number(qty),imeiList:imeis,hargaAktif:1}],id);
      for(const imei of imeis.length?imeis:[""]){
        const refund=!!transfer.REFUND_IMEIS?.includes(imei);
        if(imei){
          const inv=await unit(from,imei);
          check(inv?.TRANSFER_ID===data.id && inv?.LOCK_TRANSFER===true,"Reservasi IMEI tidak sesuai.",409);
          stageImei(changes,{imei,toko:approve?ke:from,from:approve?from:undefined,brand,barang,action:approve?"TRANSFER_MASUK":"REJECT",refund,time});
        }
        if(approve){
          const row={NO_INVOICE:noSuratJalan,NO_SURAT_JALAN:noSuratJalan,TANGGAL_TRANSAKSI:tanggal,NAMA_BRAND:brand,NAMA_BARANG:barang,
            KATEGORI_BRAND:transfer.kategori,NAMA_SUPPLIER:transfer.supplier||"ONLINE NON PKP",TRANSFER_ID:data.id,IMEI:imei,QTY:imei?1:Number(qty),
            tokoPengirim:from,ke,tokoTujuan:ke,STATUS:"Approved",CREATED_AT:time,createdAt:time,createdBy:uid,IS_REFUND:refund};
          changes["toko/"+source+"/transaksi/"+randomUUID()]={...row,NAMA_TOKO:from,PAYMENT_METODE:"TRANSFER_KELUAR"};
          changes[path+randomUUID()]={...row,NAMA_TOKO:name,PAYMENT_METODE:"TRANSFER_MASUK"};
        }
      }
      changes[target+"/status"]=approve?"Approved":"Rejected";
      changes[target+(approve?"/approvedAt":"/rejectedAt")]=time;
      changes[target+(approve?"/approvedBy":"/rejectedBy")]=uid;
      changes[target+"/approvedRole"]=role;
      changes[target+"/approvedToko"]=name;
      claim=target+"/status";
    }
  } else {
    check(["add","edit","delete","void"].includes(action));
    const existing=action!=="add";
    if(existing) check(valid(data.id));
    const target=path+(existing?data.id:id);
    const prev=existing?await get(target):null;
    if(existing) check(prev?.NAMA_TOKO===name);
    if(action==="void"){
      check(prev.PAYMENT_METODE==="STOK OPNAME" && prev.STATUS==="Approved");
      changes[target+"/STATUS"]="VOID";
      changes[path+id]={...prev,NO_INVOICE:"VOID-"+time,QTY:-prev.QTY,PAYMENT_METODE:"VOID OPNAME",createdBy:uid,createdAt:time};
    } else if(!existing && data.PAYMENT_METODE==="STOK OPNAME"){
      check(data.NAMA_TOKO===name && Number.isSafeInteger(data.QTY));
      changes[target]={...pick(data,"NAMA_TOKO NO_INVOICE TANGGAL_TRANSAKSI NOMOR_UNIK NAMA_BRAND NAMA_BARANG QTY KETERANGAN PAYMENT_METODE"),STATUS:"Approved",createdBy:uid,createdAt:time};
    } else {
      const record=existing?{...prev,...data.fields}:data;
      check(["SETORAN","PENGELUARAN"].includes(existing?prev.TIPE:data.TIPE) && record.NAMA_TOKO===name && !record.PAYMENT_METODE);
      check(["Pending","Approved","Rejected"].includes(record.STATUS));
      changes[target]=action==="delete"?null:{...pick(record,"TANGGAL_TRANSAKSI NO_PRE_ORDER NAMA_TOKO NAMA_PELANGGAN ID_PELANGGAN NO_TLP STORE_HEAD NAMA_SALES SALES_HANDLE KATEGORI_BARANG NAMA_BRAND NAMA_BARANG QTY HARGA GRAND_TOTAL_BARANG KATEGORI_PEMBAYARAN DP_PAYMENT JUMLAH_SETORAN TOTAL STATUS KETERANGAN CREATED_AT"),
        TIPE:prev?.TIPE||data.TIPE,createdBy:prev?.createdBy||uid,updatedBy:uid,updatedAt:time};
    }
  }
  check(Date.now()-time<60000,"Waktu transaksi habis. Silakan ulangi.",409);
  const fresh=await get("profiles/"+uid);
  check(fresh?.active===true&&fresh.role===role&&fresh.storeKey===key);
  if(claim){
    const status=await db(claim);
    check(status.value==="Pending");
    await db(claim,"PUT","Processing",status.etag);
  }
  try {await db("","PATCH",changes);}
  catch(error){
    if(claim){
      const status=await db(claim);
      if(status.value==="Processing") await db(claim,"PUT","Pending",status.etag);
    }
    throw error;
  }
  return {id};
}

let probe,probeTime=0;
module.exports=async(req,res)=>{
  res.setHeader("Cache-Control","no-store");
  try{
    // Fixed read-only probe. Never return records or service credentials.
    if(req.method==="HEAD"){
      if(!probe || Date.now()-probeTime>60000){
        probeTime=Date.now();
        probe=credentials().then(database).then(db=>db("masterToko/1/nama")).then(()=>204).catch(()=>503);
      }
      return res.status(await probe).end();
    }
    check(req.method==="POST" && /^Bearer [\w.-]+$/.test(req.headers.authorization||""),"Masuk ulang.",401);
    const token=req.headers.authorization.slice(7);
    check(token.split(".").length===3,"Masuk ulang.",401);
    const uid=JSON.parse(Buffer.from(token.split(".")[1],"base64url")).sub;
    check(valid(uid)&&/^[A-Za-z0-9_-]+$/.test(uid));
    // Firebase verifies the ID token before any privileged request.
    const response=await fetch(base+"/profiles/"+uid+".json?auth="+encodeURIComponent(token));
    check(response.ok);
    const user=await response.json();
    check(user?.active===true && ["admin","picadmin"].includes(user.role) && user.storeKey===req.body.storeKey);
    const db=database(await credentials());
    if(req.body.action==="directory") return res.status(200).json(await transact(db,{...user,uid},"directory",{}));
    const lock="staffTransactionLock";
    const previous=await db(lock);
    check(!previous.value || previous.value.expires<Date.now(),"Transaksi lain sedang diproses. Coba lagi.",409);
    const nonce=randomUUID();
    await db(lock,"PUT",{nonce,expires:Date.now()+90000},previous.etag);
    try {
      const result=await transact(db,{...user,uid},req.body.action,req.body.data);
      return res.status(200).json(result);
    } finally {
      await db(lock).then(row=>row.value?.nonce===nonce && db(lock,"PUT",null,row.etag)).catch(()=>{});
    }
  }catch(error){
    if(!res.headersSent) res.status(error.status||503).json({error:error.status?error.message:"Transaksi belum dapat diproses."});
  }
};
module.exports.transact=transact;
