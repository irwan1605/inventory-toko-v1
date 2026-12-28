import {stageImei} from "./imeiStock";

test("purchase, sale, refund, reject and transfer keep a single available owner",()=>{
  const db={};
  const apply=(action,params={})=>stageImei(db,{imei:"123",toko:"A",action,...params});
  const check=(shop,status)=>{
    for(const base of ["detail_stock/123","inventory/"+shop+"/123"]){
      expect(db[base+"/STATUS"]).toBe(status);
      expect(db[base+"/status"]).toBe(status);
      expect(db[base+"/toko"]).toBe(shop);
      expect(db[base+"/sold"]).toBe(status==="SOLD");
    }
  };
  apply("PEMBELIAN");check("A","AVAILABLE");
  apply("PENJUALAN",{invoice:"QA"});check("A","SOLD");
  apply("REFUND",{refund:true});check("A","AVAILABLE");
  expect(db["detail_stock/123/SOLD_BY"]).toBeNull();
  apply("PENDING",{transferId:"tf"});check("A","RESERVED");
  apply("REJECT");check("A","AVAILABLE");
  expect(db["inventory/A/123/TRANSFER_ID"]).toBeNull();
  apply("PENDING",{transferId:"tf2"});
  apply("TRANSFER_MASUK",{from:"A",toko:"B"});check("B","AVAILABLE");
  expect(db["inventory/A/123/STATUS"]).toBe("OUT");
  expect(db["imei_lock/123"]).toBeNull();
});
test.each(["NON-IMEI","", "bad/key"])("reject invalid code %s",imei=>{
  expect(()=>stageImei({},{imei,toko:"A"})).toThrow();
});
