// Only production can exchange the deployment identity for a short-lived token.
const project = "inventory-toko-7d94b";
const database = "https://inventory-toko-7d94b-default-rtdb.asia-southeast1.firebasedatabase.app";
const audience = "//iam.googleapis.com/projects/492156124318/locations/global/workloadIdentityPools/inventory-vercel/providers/inventory-prod";
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };

async function accessToken() {
  const { getVercelOidcToken } = await import("@vercel/oidc");
  const response = await fetch("https://sts.googleapis.com/v1/token", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
      audience, grantType:"urn:ietf:params:oauth:grant-type:token-exchange",
      requestedTokenType:"urn:ietf:params:oauth:token-type:access_token",
      subjectTokenType:"urn:ietf:params:oauth:token-type:jwt",
      scope: "https://www.googleapis.com/auth/cloud-platform",
      subjectToken:await getVercelOidcToken()
    })
  });
  const token = (await response.json()).access_token;
  if (!response.ok || !token) fail(503,"Identitas server belum terhubung ke Google Cloud.");
  return token;
}

async function changeEmail(url, current, row, uid, body, access) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (row.deleted || !["admin","picadmin"].includes(row.role)) fail(403,"Target harus akun staf.");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,"Email tidak valid.");
  if (row.email !== body.previousEmail || (row.pendingEmail && row.pendingEmail !== email))
    fail(409,"Profil berubah. Buka kembali form Edit.");
  const write = (data,etag) => fetch(url,{method:"PUT",headers:{"Content-Type":"application/json","if-match":etag},body:JSON.stringify(data)});
  const lock = await write({...row,pendingEmail:email},current.headers.get("etag"));
  if (!lock.ok) fail(409,"Profil berubah. Buka kembali form Edit.");
  const result = await fetch("https://identitytoolkit.googleapis.com/v1/projects/" + project + "/accounts:update", {
    method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},
    body:JSON.stringify({localId:uid,email,emailVerified:false})
  });
  const latest = await fetch(url,{headers:{"X-Firebase-ETag":"true"}});
  if (!latest.ok) fail(502,"Buka kembali Edit untuk menyelesaikan sinkronisasi.");
  const profile = await latest.json();
  if (profile?.pendingEmail !== email) fail(409,"Profil berubah. Periksa kembali email.");
  delete profile.pendingEmail;
  if (result.ok) profile.email = email;
  const saved = await write(profile,latest.headers.get("etag"));
  if (!saved.ok) fail(502,"Sinkronisasi belum selesai. Simpan ulang email yang sama.");
  if (!result.ok) {
    const message = (await result.json()).error?.message;
    fail(400,message === "EMAIL_EXISTS" ? "Email sudah digunakan." : "Firebase menolak perubahan email.");
  }
}

async function handle(req, res, operation) {
  const origin = req.headers.origin;
  res.setHeader("Cache-Control","no-store");
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) &&
      origin !== "https://inventory-toko-v1.vercel.app") return res.status(403).end();
  if (origin) res.setHeader("Access-Control-Allow-Origin",origin);
  res.setHeader("Access-Control-Allow-Headers","Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).end();
  try {
    const token = /^Bearer ([\w.-]+)$/.exec(req.headers.authorization || "")?.[1];
    if (!token) fail(401,"Masuk ulang sebelum mengelola akun staf.");
    const uid = req.body?.uid;
    if (typeof uid !== "string" || !/^[a-zA-Z0-9_-]{8,128}$/.test(uid)) fail(400,"UID tidak valid.");
    // Both checks use the caller's ID token. Only slot holders can list all profiles.
    const base = database + "/profiles";
    const url = base + "/" + uid + ".json?auth=" + encodeURIComponent(token);
    const permission = await fetch(base + ".json?shallow=true&auth=" + encodeURIComponent(token));
    const pic = !permission.ok;
    await permission.body.cancel();
    if (pic) {
      const actor = req.body?.picUid;
      if (operation !== "delete" || typeof actor !== "string" ||
          !/^[a-zA-Z0-9_-]{8,128}$/.test(actor) || actor === uid)
        fail(403,"Tidak memiliki akses ke akun ini.");
      const check = await fetch(base+"/"+actor+".json?auth="+encodeURIComponent(token));
      const profile = check.ok && await check.json();
      // A non-superadmin can only read a PIC profile if it is their own.
      if (profile?.role !== "picadmin" || profile.active !== true || !profile.storeKey)
        fail(403,"Hanya PIC Admin aktif yang dapat menghapus Admin tokonya.");
    }
    const current = await fetch(url,{headers:{"X-Firebase-ETag":"true"}});
    if (!current.ok) fail(403,"Profil tidak dapat diperiksa.");
    const row = await current.json();
    // The scoped profile read and conditional lock both enforce the same store.
    if (pic && (row?.role !== "admin" || row.active !== true || row.pendingEmail ||
        row.email !== req.body.previousEmail)) fail(403,"Admin tidak tersedia di toko Anda.");
    if (!row || (!row.deleted && !["admin","picadmin"].includes(row.role)) || row.role === "superadmin")
      fail(409,"Target harus akun staf.");
    const access = await accessToken();
    if (operation === "update") {
      if (req.body.action === "password") {
        const {password,previousEmail} = req.body;
        if (row.deleted || row.pendingEmail || row.email !== previousEmail) fail(409,"Profil berubah. Periksa kembali akun staf.");
        if (typeof password !== "string" || password.length < 8 || password.length > 128) fail(400,"Gunakan 8 sampai 128 karakter.");
        const result = await fetch("https://identitytoolkit.googleapis.com/v1/projects/" + project + "/accounts:update", {
          method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},
          body:JSON.stringify({localId:uid,password})
        });
        if (!result.ok) fail(400,"Firebase menolak perubahan kata sandi. Periksa akun dan kekuatan kata sandi.");
        return res.status(200).json({updated:true});
      }
      await changeEmail(url,current,row,uid,req.body,access);
      return res.status(200).json({updated:true});
    }
    if (operation !== "delete" || row.pendingEmail) fail(409,"Selesaikan perubahan email lebih dahulu.");
    if (!row.deleted) {
      const lock = await fetch(url,{method:"PUT", headers:{"if-match":current.headers.get("etag"),
        "Content-Type":"application/json"},body:JSON.stringify(pic ? {deleted:true,removedBy:req.body.picUid} : {deleted:true})});
      if (!lock.ok) fail(409,"Profil berubah. Periksa kembali akun yang dipilih.");
    }
    const result = await fetch("https://identitytoolkit.googleapis.com/v1/projects/" + project + "/accounts:delete", {
      method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},
      body:JSON.stringify({localId:uid})
    });
    if (!result.ok && (await result.json()).error?.message !== "USER_NOT_FOUND")
      fail(502,"Akses dicabut. Penghapusan Authentication belum selesai. Coba lagi.");
    const removed = await fetch(url,{method:"DELETE"});
    if (!removed.ok) fail(502,"Akun sudah dihapus. Coba lagi untuk membersihkan profil.");
    return res.status(200).json({deleted:true});
  } catch (error) {
    return res.status(error.status || 503).json({error:error.status ? error.message : "Server akun belum tersedia. Coba lagi."});
  }
};
module.exports = (req,res) => handle(req,res,"delete");
module.exports.updateStaff = (req,res) => handle(req,res,"update");

module.exports.databaseAccess = accessToken;
