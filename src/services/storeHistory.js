import { get, ref } from "firebase/database";

// Legacy transfers used the display name. New movements use the master store key.
export async function legacyHistory(db, id, name) {
  if (!name || String(id) === name || /[.#$[\]\/]/.test(name)) return {};
  const snapshot = await get(ref(db, "toko/" + name + "/transaksi"));
  return snapshot.val() || {};
}

export async function readStoreHistory(db, id, name) {
  const [legacy, current] = await Promise.all([
    legacyHistory(db, id, name), get(ref(db, "toko/" + id + "/transaksi"))
  ]);
  return Object.values({...legacy, ...current.val()});
}
