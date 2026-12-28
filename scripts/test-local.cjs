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
// Exercise the production handler against a disposable local namespace.
async function deleteThroughApi(caller,uid,edit,scope) {
  const source = require('node:fs').readFileSync('api/delete-staff.js','utf8');
  const sandbox = {
    module:{}, encodeURIComponent,
    fetch: (url,options) => {
      const target = new URL(url);
      if (target.hostname === 'identitytoolkit.googleapis.com') {
        return fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com'+target.pathname.replace('inventory-toko-7d94b',project), options);
      }
      assert.equal(target.hostname,'inventory-toko-7d94b-default-rtdb.asia-southeast1.firebasedatabase.app');
      return fetch(root+target.pathname.slice(1)+target.search+'&ns='+ns,options);
    }
  };
  require('node:vm').runInNewContext(source+'\naccessToken = async () => "owner";',sandbox);
  const res = {setHeader(){},status(code){this.code=code;return this},json(body){this.body=body},end(){}};
  const handler = edit ? sandbox.module.exports.updateStaff : sandbox.module.exports;
  await handler({method:'POST',headers:{authorization:'Bearer '+caller.idToken},body:{uid,...edit,...scope}},res);
  return res;
}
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
    const passwords = new Map();
    for(let i=0;i<4;i++) {
      const email = ns+i+'@example.test';
      const password = crypto.randomBytes(16).toString('hex');
      passwords.set(email,password);
      accounts.push(await call('signUp',{email,password,returnSecureToken:true}));
    }
    const claim = async account=>{
      for(let i=1;i<=3;i++){
        const res = await request('superadmins/'+i,'PUT',{uid:account.localId,occupied:true},account.idToken);
        if (res.ok) return i;
        assert.ok([401,403].includes(res.status));
      }
      return 0;
    };
    assert.equal(await (await request('superadmins/1/occupied','GET')).json(),null);
    const slots=await Promise.all(accounts.map(claim));
    assert.deepEqual([...slots].sort(),[0,1,2,3]);
    for(let i=0;i<4;i++){
      const response=await request('inventory_cache','GET',undefined,accounts[i].idToken);
      assert.equal(response.ok,Boolean(slots[i]));
    }
    for (const n of [1,2,3]) {
      assert.equal(await (await request('superadmins/'+n+'/occupied','GET')).json(),true);
      assert.equal((await request('superadmins/'+n+'/uid','GET')).ok,false);
    }
    const fourth=accounts[slots.indexOf(0)];
    assert.equal((await request('superadmins/4','PUT',{uid:fourth.localId,occupied:true},fourth.idToken)).ok,false);
    console.log('PASS: 3 local admins, fourth blocked, dashboard data access verified');
    const owner = accounts[slots.indexOf(1)];
    assert.ok((await request('profiles/'+owner.localId,'PUT',{email:owner.email,role:'superadmin',active:true},owner.idToken)).ok);
    const table = await (await request('profiles','GET',undefined,owner.idToken)).json();
    assert.equal(table[owner.localId].role,'superadmin');
    const session = await call('signInWithPassword', {
      email:owner.email,password:passwords.get(owner.email),returnSecureToken:true
    });
    assert.equal(session.localId,owner.localId);
    for (const branch of ['inventory_cache','profiles','masterToko','toko/shop2/transaksi']) {
      assert.ok((await request(branch,'GET',undefined,session.idToken)).ok,branch);
    }
    console.log('PASS: fresh superadmin session has dashboard, profiles and store access');
    const managerEmail = ns+'manager@example.test';
    passwords.set(managerEmail,crypto.randomBytes(16).toString('hex'));
    const manager = await call('signUp',{email:managerEmail,password:passwords.get(managerEmail),returnSecureToken:true});
    accounts.push(manager);
    for (const [account, role] of [[fourth,'picadmin'],[manager,'admin']]) {
      const path = 'profiles/'+account.localId;
      const profile = {email:account.email,name:'Test Staff',role,toko:2,active:false};
      assert.ok((await request(path,'PUT',profile,account.idToken)).ok, 'create '+role);
      const list = await (await request('profiles','GET',undefined,owner.idToken)).json();
      assert.deepEqual(list[account.localId],profile);
      assert.ok(!(await request('profiles','GET',undefined,account.idToken)).ok);
      assert.ok(!(await request('toko/shop2/transaksi','GET',undefined,account.idToken)).ok);
      const approved = {...profile,active:true,storeKey:'shop2',...(role==='admin'?{adminStore:'shop2'}:{})};
      assert.ok(!(await request(path,'PUT',approved,account.idToken)).ok, 'no self approval');
      assert.ok((await request(path,'PUT',approved,owner.idToken)).ok, 'approve '+role);
      const fresh = await call('signInWithPassword',{email:account.email,password:passwords.get(account.email),returnSecureToken:true});
      account.idToken = fresh.idToken;
      assert.deepEqual(await (await request(path,'GET',undefined,fresh.idToken)).json(),approved);
      assert.ok((await request('toko/shop2/transaksi','GET',undefined,account.idToken)).ok);
      assert.ok(!(await request('toko/shop1/transaksi','GET',undefined,account.idToken)).ok);
    }
    const path = 'toko/shop2/transaksi/example';
    const sale = {createdBy:fourth.localId,tokoId:'shop2',PAYMENT_METODE:'PENJUALAN',STATUS:'Pending',QTY:1,HARGA_UNIT:10,NAMA_BARANG:'Demo'};
    assert.ok(!(await request(path,'PUT',sale,fourth.idToken)).ok,'staff reports are read-only');
    assert.ok((await request(path,'PUT',sale,owner.idToken)).ok);
    assert.ok(!(await request(path+'/STATUS','PUT','Approved',fourth.idToken)).ok);
    assert.ok(!(await request(path+'/STATUS','PUT','Approved',manager.idToken)).ok,'no staff approval');
    await require('./test-store-actions.cjs')({fourth,manager,request,root,ns});
    const lookup=(branch,field,value,actor)=>fetch(root+branch+'.json?'+new URLSearchParams({
      ns,auth:actor.idToken,orderBy:JSON.stringify(field),equalTo:JSON.stringify(value)
    }));
    await request('masterToko/shop2','PUT',{nama:'CIBINONG'},'owner');
    await request('transfer_barang','PUT',{a:{ke:'CIBINONG',tokoPengirim:'PITARA'},b:{ke:'PITARA',tokoPengirim:'BENGKEL'}},'owner');
    for(const actor of [fourth,manager]){
      assert.ok((await request('toko/CIBINONG/transaksi','GET',undefined,actor.idToken)).ok);
      assert.ok(!(await request('toko/PITARA/transaksi','GET',undefined,actor.idToken)).ok);
      assert.ok(!(await request('detail_stock','GET',undefined,actor.idToken)).ok);
      assert.ok((await lookup('detail_stock','toko','CIBINONG',actor)).ok);
      assert.ok(!(await lookup('detail_stock','toko','PITARA',actor)).ok);
      assert.ok(!(await request('transfer_barang','GET',undefined,actor.idToken)).ok);
      assert.deepEqual(Object.keys(await (await lookup('transfer_barang','ke','CIBINONG',actor)).json()),['a']);
      assert.ok(!(await lookup('transfer_barang','tokoPengirim','PITARA',actor)).ok);
      assert.ok(!(await lookup('profiles','adminStore','shop1',actor)).ok);
    }
    assert.ok(!(await lookup('profiles','adminStore','shop2',manager)).ok);
    assert.deepEqual(Object.keys(await (await lookup('profiles','adminStore','shop2',fourth)).json()),[manager.localId]);
    const target='profiles/'+manager.localId;
    assert.ok((await request(target+'/name','PUT','Admin 2',fourth.idToken)).ok,'PIC edits own Admin');
    for(const change of [{active:false},{role:'picadmin'},{toko:1},{storeKey:'shop1'},{email:'changed@example.test'},{adminStore:'shop1'}])
      assert.ok(!(await request(target,'PATCH',change,fourth.idToken)).ok);
    const scope={picUid:fourth.localId,previousEmail:manager.email};
    assert.equal((await deleteThroughApi(manager,manager.localId,null,scope)).code,403);
    const temp=await call('signUp',{email:ns+'tmp@example.test',password:crypto.randomBytes(16).toString('hex'),returnSecureToken:true});
    accounts.push(temp);
    const tmpPath='profiles/'+temp.localId;
    const tmpScope={...scope,previousEmail:temp.email};
    for(const [role,active,store] of [['admin',false,2],['admin',true,1],['picadmin',true,2],['admin',true,2]]){
      const key='shop'+store;
      await request(tmpPath,'PUT',{role,active,toko:store,email:temp.email,...(active?{storeKey:key}:{}),
        ...(role==='admin'&&active?{adminStore:key}:{})},'owner');
      if(role==='admin'&&active&&store===2) break;
      assert.ok(!(await request(tmpPath+'/name','PUT','Blocked',fourth.idToken)).ok);
      assert.equal((await deleteThroughApi(fourth,temp.localId,null,tmpScope)).code,403);
    }
    const deletion=await deleteThroughApi(fourth,temp.localId,null,tmpScope);
    assert.equal(deletion.code,200,deletion.body?.error);
    accounts.splice(accounts.indexOf(temp),1);
    assert.equal(await (await request(tmpPath,'GET',undefined,'owner')).json(),null);
    const reused=await call('signUp',{email:temp.email,password:crypto.randomBytes(16).toString('hex'),returnSecureToken:true});
    accounts.push(reused);
    assert.notEqual(reused.localId,temp.localId);
    console.log('PASS: PIC restricted to active local Admin, Auth and profile deletion, email reuse');
    console.log('PASS: store roles, approval and isolation');
    const edit = {previousEmail: fourth.email, email:ns+'edited@example.test'};
    assert.equal((await deleteThroughApi(manager,fourth.localId,edit)).code,403);
    assert.equal((await deleteThroughApi(owner,owner.localId,edit)).code,409);
    const change = await deleteThroughApi(owner,fourth.localId,edit);
    assert.equal(change.code,200,change.body?.error);
    const updated = await call('signInWithPassword',{email:edit.email,password:passwords.get(fourth.email),returnSecureToken:true});
    assert.equal(updated.localId,fourth.localId);
    const reset = {action:'password',previousEmail:edit.email,password:crypto.randomBytes(16).toString('hex')};
    assert.equal((await deleteThroughApi(manager,fourth.localId,reset)).code,403);
    assert.equal((await deleteThroughApi(owner,owner.localId,reset)).code,409);
    assert.equal((await deleteThroughApi(owner,fourth.localId,reset)).code,200);
    const fresh = await call('signInWithPassword',{email:edit.email,password:reset.password,returnSecureToken:true});
    assert.equal(fresh.localId,fourth.localId);
    passwords.set(edit.email,reset.password);
    console.log('PASS: password reset restricted to superadmin, new login works');
    fourth.idToken=fresh.idToken;
    fourth.email=edit.email;
    const edited = await (await request('profiles/'+fourth.localId,'GET',undefined,owner.idToken)).json();
    assert.equal(edited.email,edit.email);
    assert.equal(edited.name,'Test Staff');
    console.log('PASS: staff email updated, login with new email, UID and name preserved');
    for (const account of [fourth, manager]) {
      const staff = 'profiles/'+account.localId;
      const moved = {role:account === fourth ? 'admin' : 'picadmin',toko:1,storeKey:'shop1',adminStore:account===fourth?'shop1':null};
      for (const actor of [manager,fourth]) {
        assert.ok(!(await request(staff,'PATCH',moved,actor.idToken)).ok);
        assert.ok(!(await request(staff,'PUT',{deleted:true},actor.idToken)).ok);
        assert.ok(!(await request(staff,'DELETE',undefined,actor.idToken)).ok);
      }
      assert.ok((await request(staff,'PATCH',moved,owner.idToken)).ok);
      assert.ok(!(await request('toko/shop2/transaksi','GET',undefined,account.idToken)).ok);
      assert.ok((await request('toko/shop1/transaksi','GET',undefined,account.idToken)).ok);
      if (account === manager) {
        // Retry after a partial failure between locking the profile and deleting Auth.
        assert.ok((await request(staff,'PUT',{deleted:true},owner.idToken)).ok);
        assert.ok(!(await request('toko/shop1/transaksi','GET',undefined,account.idToken)).ok);
        assert.ok(!(await request(staff,'PUT',{email:account.email,active:false,role:'admin',toko:1},account.idToken)).ok);
      }
    }
    console.log('PASS: only superadmin reassigns roles or stores, previous store blocked');
    assert.equal((await deleteThroughApi(owner,owner.localId)).code,409);
    for (const account of [fourth,manager]) {
      assert.equal((await deleteThroughApi(account,account.localId)).code,403);
      const result=await deleteThroughApi(owner,account.localId);
      assert.equal(result.code,200,result.body?.error);
      assert.equal(await (await request('profiles/'+account.localId,'GET',undefined,owner.idToken)).json(),null);
      accounts.splice(accounts.indexOf(account),1);
      const replacement=await call('signUp',{email:account.email,password:crypto.randomBytes(16).toString('hex'),returnSecureToken:true});
      accounts.push(replacement);
      assert.notEqual(replacement.localId,account.localId);
    }
    console.log('PASS: deleted both staff profiles and Auth accounts, emails reusable');
  } finally {
    for(const account of accounts) await call('delete',{idToken:account.idToken});
    for (const branch of ['superadmins','profiles','toko','masterToko','transfer_barang']) await request(branch,'DELETE',undefined,'owner');
  }
})().catch(e=>{console.error(e.message);process.exitCode=1});
