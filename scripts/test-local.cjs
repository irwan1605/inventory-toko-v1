const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const project = 'demo-inventory-toko';
const ns = 'demo-inventory-test-' + crypto.randomBytes(5).toString('hex');
const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
const root = 'http://127.0.0.1:9000/';
async function request(path, method, data, token) {
  return fetch(root+path+'.json?ns='+ns+(token && token !== 'owner'?'&auth='+encodeURIComponent(token):''), {
    method, headers:{'Content-Type':'application/json', ...(token === 'owner' ? {Authorization:'Bearer owner'} : {})}, body:JSON.stringify(data)
  });
}
const accounts = [];
async function call(action, payload) {
  const res = await fetch(auth+action+'?key='+project, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  assert.equal(res.status,200,action);
  return res.json();
}
(async()=>{
  const rules = JSON.parse(require('node:fs').readFileSync('database.rules.json'));
  const result = await request('.settings/rules','PUT',rules,'owner');
  assert.equal(result.status,200,await result.text());
  try {
    for(let i=0;i<4;i++) {
      accounts.push(await call('signUp',{email:ns+i+'@example.test',password:crypto.randomBytes(16).toString('hex'),returnSecureToken:true}));
    }
    const claim = async account=>{
      for(let i=1;i<=3;i++){
        const res = await request('superadmins/'+i,'PUT',{uid:account.localId},account.idToken);
        if (res.ok) return i;
        assert.ok([401,403].includes(res.status));
      }
      return 0;
    };
    const slots=await Promise.all(accounts.map(claim));
    assert.deepEqual([...slots].sort(),[0,1,2,3]);
    for(let i=0;i<4;i++){
      const response=await request('inventory_cache','GET',undefined,accounts[i].idToken);
      assert.equal(response.ok,Boolean(slots[i]));
    }
    const fourth=accounts[slots.indexOf(0)];
    assert.equal((await request('superadmins/4','PUT',{uid:fourth.localId},fourth.idToken)).ok,false);
    console.log('PASS: 3 local admins, fourth blocked, dashboard data access verified');
    const owner = accounts[slots.indexOf(1)];
    assert.ok((await request('profiles/'+owner.localId,'PUT',{email:owner.email,role:'superadmin',active:true},owner.idToken)).ok);
    const table = await (await request('profiles','GET',undefined,owner.idToken)).json();
    assert.equal(table[owner.localId].role,'superadmin');
    const manager = await call('signUp',{email:ns+'manager@example.test',password:crypto.randomBytes(16).toString('hex'),returnSecureToken:true});
    accounts.push(manager);
    for (const [account, role] of [[fourth,'picadmin'],[manager,'admin']]) {
      const path = 'profiles/'+account.localId;
      const profile = {email:account.email,role,toko:2,active:false};
      assert.ok((await request(path,'PUT',profile,account.idToken)).ok, 'create '+role);
      const approved = {...profile,active:true,storeKey:'shop2'};
      assert.ok(!(await request(path,'PUT',approved,account.idToken)).ok, 'no self approval');
      assert.ok((await request(path,'PUT',approved,owner.idToken)).ok, 'approve '+role);
      assert.ok((await request('toko/shop2/transaksi','GET',undefined,account.idToken)).ok);
      assert.ok(!(await request('toko/shop1/transaksi','GET',undefined,account.idToken)).ok);
    }
    const path = 'toko/shop2/transaksi/example';
    const sale = {createdBy:fourth.localId,tokoId:'shop2',PAYMENT_METODE:'PENJUALAN',STATUS:'Pending',QTY:1,HARGA_UNIT:10,NAMA_BARANG:'Demo'};
    assert.ok((await request(path,'PUT',sale,fourth.idToken)).ok,'submit');
    assert.ok(!(await request(path+'/STATUS','PUT','Approved',fourth.idToken)).ok);
    assert.ok((await request(path+'/STATUS','PUT','Approved',manager.idToken)).ok,'approval');
    console.log('PASS: store roles, approval and isolation');
  } finally {
    for(const account of accounts) await call('delete',{idToken:account.idToken});
    for (const branch of ['superadmins','profiles','toko']) await request(branch,'DELETE',undefined,'owner');
  }
})().catch(e=>{console.error(e.message);process.exitCode=1});
