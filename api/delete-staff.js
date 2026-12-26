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
      scope:"https://www.googleapis.com/auth/cloud-platform",
      subjectToken:await getVercelOidcToken()
    })
  });
  const token = (await response.json()).access_token;
  if (!response.ok || !token) fail(503,"Identitas server belum terhubung ke Google Cloud.");
  return token;
}

module.exports = async function deleteStaff(req, res) {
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
    if (!token) fail(401,"Masuk ulang sebelum menghapus akun.");
    const uid = req.body?.uid;
    if (typeof uid !== "string" || !/^[a-zA-Z0-9_-]{8,128}$/.test(uid)) fail(400,"UID tidak valid.");
    // Firebase enforces the caller's ID token. Only slot holders can list profiles.
    const base = database + "/profiles";
    const url = base + "/" + uid + ".json?auth=" + encodeURIComponent(token);
    const permission = await fetch(base + ".json?shallow=true&auth=" + encodeURIComponent(token));
    if (!permission.ok) fail(403,"Hanya Superadmin dapat menghapus akun.");
    await permission.body.cancel();
    const current = await fetch(url,{headers:{"X-Firebase-ETag":"true"}});
    if (!current.ok) fail(403,"Profil tidak dapat diperiksa.");
    const row = await current.json();
    if (!row || (!row.deleted && !["admin","picadmin"].includes(row.role)) || row.role === "superadmin")
      fail(409,"Target harus akun staf.");
    const access = await accessToken();
    if (!row.deleted) {
      const lock = await fetch(url,{method:"PUT", headers:{"if-match":current.headers.get("etag"),
        "Content-Type":"application/json"},body:JSON.stringify({deleted:true})});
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
    return res.status(error.status || 503).json({error:error.status ? error.message : "Server penghapusan belum tersedia. Coba lagi."});
  }
};
