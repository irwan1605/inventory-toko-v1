import { deleteUser, createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "firebase/auth";
import { ref, onValue, runTransaction, set, update as updateProfile, get } from "firebase/database";

import { auth, db, localMode } from "./firebaseClient";
export { auth, db };
const inventory = db && ref(db, "inventory_cache");
let registration;

// Existing approved profiles predate the store-scoped directory index.
async function indexApprovedAdmins() {
  const snapshot = await get(ref(db, "profiles"));
  const missing = Object.entries(snapshot.val() || {}).filter(([,p]) =>
    p.role === "admin" && p.active === true && p.storeKey && !p.adminStore);
  for (const [uid,p] of missing) {
    await runTransaction(ref(db, "profiles/" + uid), current => {
      if (!current) return null;
      if (current.active && current.role === "admin" && current.storeKey === p.storeKey && !current.adminStore)
        return {...current, adminStore:current.storeKey};
    }, {applyLocally:false});
  }
}

export function watchAdminAvailability(onChange) {
  if (localMode) return onValue(ref(db, "superadmins"), snap => onChange(snap.size < 3), () => onChange(false));
  // Only the occupancy flags are public. Older slots without a flag deny reads.
  const free = new Set();
  const stops = [1, 2, 3].map(n => {
    const report = available => {
      if (available) free.add(n);
      else free.delete(n);
      onChange(free.size > 0);
    };
    return onValue(ref(db, "superadmins/" + n + "/occupied"),
      snap => report(!snap.exists()), () => report(false));
  });
  return () => stops.forEach(stop => stop());
}

export async function claimLocalAdmin() {
  if (!auth.currentUser) throw new Error("Sesi tidak tersedia.");
  const uid = auth.currentUser.uid;
  for (const n of [1, 2, 3]) {
    try {
      await set(ref(db, "superadmins/" + n), { uid, occupied: true });
      return;
    } catch (error) {
      if (!/permission.denied/i.test(error.code || error.message)) throw error;
    }
  }
  throw Object.assign(new Error("Kuota penuh"), { code: localMode ? "local/full" : "admin/full" });
}

export function saveStaffProfile(user, profile) {
  return set(ref(db, "profiles/" + user.uid), {
    ...(profile.name ? {name:profile.name} : {}), email: user.email, role: profile.role, toko: profile.toko, active: false
  });
}

export async function register(email, password, code, profile) {
  if (localMode && code === "local") {
    const slots = await get(ref(db, "superadmins"));
    if (slots.size >= 3) throw Object.assign(new Error("Kuota penuh"), { code: "local/full" });
  }
  const task = createUserWithEmailAndPassword(auth, email.trim(), password)
    .then(async ({ user }) => {
      if (!code && profile) {
        try {
          await saveStaffProfile(user, profile);
        } catch {
          return { uid: user.uid, profile };
        }
        return;
      }
      if (!code) return;
      try {
        await claimLocalAdmin();
        if (profile?.name) return {uid:user.uid, adminName:profile.name};
      } catch (error) {
        if (error.code === "admin/full" || error.code === "local/full") {
          await deleteUser(user);
        }
        throw error;
      }
    });
  registration = task;
  try {
    await task;
  } finally {
    if (registration === task) registration = null;
  }
}
export const login = (email, password) => signInWithEmailAndPassword(auth, email.trim(), password);
export const logout = () => signOut(auth);

let cache = {};
let changed = new Set();
let notify;
let saving = false;
let generation = 0;
let blocked = false;

export function observeSession(setUser, status) {
  let stop;
  let stopProfile;
  const reset = () => {
    stop?.();
    stopProfile?.();
    generation++;
    cache = {};
    changed.clear();
    saving = blocked = false;
    localStorage.removeItem("user");
    setUser(null);
  };
  const unsubscribe = onAuthStateChanged(auth, async account => {
    reset();
    if (!account) return;
    notify = status;
    status("Memuat inventaris…");
    const current = generation;
    const failedRequest = registration ? await registration.catch(() => null) : null;
    const retryProfile = failedRequest && failedRequest.uid === account.uid ? failedRequest.profile : null;
    if (current !== generation) return;
    let ready = false;
    stop = onValue(inventory, snapshot => {
      if (generation !== current) return;
      const data = snapshot.val() || {};
      if (!ready) {
        ready = true;
        cache = { ...data }; baseline = data;
        const adminName = failedRequest?.uid === account.uid && failedRequest?.adminName;
        const user = { username: account.email, name: adminName || account.email, role: "superadmin", toko: null };
        localStorage.setItem("user", JSON.stringify(user));
        setUser(user);
        status("");
        if (account.uid) {
          indexApprovedAdmins().catch(() => status("Indeks Admin toko belum dapat diperbarui."));
          updateProfile(ref(db, "profiles/" + account.uid), {
            ...(adminName ? {name:adminName} : {}),
            email: account.email, role: "superadmin", active: true
          }).catch(() => status("Profil superadmin belum dapat disimpan."));
        }
      } else if (!saving && !blocked) {
        const keys = new Set([...Object.keys(data), ...Object.keys(cache)]);
        if ([...keys].some(key => data[key] !== cache[key])) {
          blocked = true;
          status("Data berubah di perangkat lain. Muat ulang sebelum melanjutkan.");
        }
      }
    }, error => {
      if (generation !== current) return;
      status("");
      const pending = {
        role: "pending", uid: account.uid, username: account.email,
        retryProfile,
        denied: /permission.denied/i.test(error.code || error.message),
      };
      setUser(pending);
      if (!pending.denied || !account.uid) return;
      stopProfile = onValue(ref(db, "profiles/" + account.uid), snap => {
        if (generation !== current) return;
        const profile = snap.val();
        if (!profile?.active || !["admin", "picadmin"].includes(profile.role) || !profile.storeKey) {
          setUser({ ...pending, request: profile });
          return;
        }
        const user = { uid: account.uid, username: account.email, name: profile.name || account.email,
          role: profile.role, toko: profile.toko, storeKey: profile.storeKey };
        localStorage.setItem("user", JSON.stringify(user));
        setUser(user);
      }, () => { if (generation === current) setUser(pending); });
    });
  });
  return () => { unsubscribe(); stop?.(); stopProfile?.(); generation++; };
}

let baseline = {};
async function flush() {
  if (saving || blocked || !changed.size) return;
  saving = true;
  const session = generation;
  const keys = [...changed];
  changed.clear();
  const next = { ...cache };
  const previous = baseline;
  notify("Menyimpan…");
  try {
    const result = await runTransaction(inventory, current => {
      const data = { ...current };
      if (keys.some(key => data[key] !== previous[key])) return;
      for (const key of keys) {
        if (next[key] === undefined) delete data[key];
        else data[key] = next[key];
      }
      return data;
    }, { applyLocally: false });
    if (generation !== session) return;
    if (!result.committed) throw new Error("conflict");
    baseline = next;
    const saved = result.snapshot.val() || {};
    if (Object.keys({...saved,...next}).some(key => next[key] !== saved[key])) {
      blocked = true;
      notify("Ada perubahan di perangkat lain. Muat ulang untuk memperbarui data.");
    } else notify("");
  } catch {
    if (generation !== session) return;
    blocked = true;
    notify("Perubahan gagal disimpan. Salin perubahan Anda sebelum memuat ulang.");
  } finally {
    if (generation === session) {
      saving = false;
      flush();
    }
  }
}

function update(key, value) {
  if (blocked || cache[key] === value) return;
  if (value === undefined) delete cache[key];
  else cache[key] = value;
  changed.add(key);
  queueMicrotask(flush);
}

export const storage = db ? {
  getItem: key => cache[key] ?? null,
  setItem: (key, value) => update(key, String(value)),
  removeItem: key => update(key, undefined),
} : localStorage;

