const { spawn } = require("node:child_process");

function cleanProfiles(rows) {
  const result = Object.create(null);
  for (const [uid, p] of Object.entries(rows || {})) {
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(uid) || !p ||
        !["superadmin","picadmin","admin"].includes(p.role) ||
        typeof p.email !== "string" || p.email.length > 254 || !p.email.includes("@")) continue;
    const entry = { email:p.email, role:p.role, active:p.active === true };
    if (p.role !== "superadmin") {
      if (!Number.isInteger(p.toko) || p.toko < 1 || p.toko > 12) continue;
      entry.toko = p.toko;
    }
    result[uid] = entry;
  }
  return result;
}

function upload(body) {
  return new Promise((resolve, reject) => {
    const windows = process.platform === "win32";
    const child = spawn(windows ? "firebase.cmd" : "firebase", [
      "database:update", "/localhostProfiles", "--project", "inventory-toko-7d94b",
      "--force", "--non-interactive"
    ], { shell:windows, stdio:["pipe","ignore","inherit"] });
    child.on("error",reject);
    child.stdin.on("error",reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error("Firebase CLI gagal menyimpan profil.")));
    child.stdin.end(body);
  });
}

async function watchProfiles() {
  let previous = "";
  let delay = 10000;
  for (;;) {
    try {
      const res = await fetch("http://127.0.0.1:9000/profiles.json?ns=demo-inventory-toko-default-rtdb", {
        headers: { Authorization:"Bearer owner" }, redirect:"error", signal:AbortSignal.timeout(5000)
      });
      if (!res.ok) throw new Error("Tidak dapat membaca profil lokal.");
      const body = JSON.stringify(cleanProfiles(await res.json()));
      if (body !== "{}" && body !== previous) {
        await upload(body);
        previous = body;
        console.log("Profil localhost disinkronkan ke Firebase.");
      }
      delay = 10000;
    } catch (error) {
      if (error.cause?.code === "ECONNREFUSED") return;
      console.warn("Sinkronisasi profil tertunda. Periksa koneksi dan firebase login.");
      delay = 60000;
    }
    await new Promise(resolve => setTimeout(resolve,delay));
  }
}
module.exports = { cleanProfiles, watchProfiles };
if (require.main === module) watchProfiles();
