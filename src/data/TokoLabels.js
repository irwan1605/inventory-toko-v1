// src/data/TokoLabels.js
// Satu sumber nama toko untuk seluruh aplikasi.

const TOKO_LABELS = {
  "1": "CILANGKAP PUSAT",
  "2": "CIBINONG",
  "3": "GAS ALAM",
  "4": "CITEUREUP",
  "5": "MARKETPLACE",
  "6": "METLAND 1",
  "7": "METLAND 2",
  "8": "PITARA",
  "9": "KOTA WISATA",
  "10": "SAWANGAN",
  "11": "BENGKEL",
  "12": "CIBUBUR",
};

export default TOKO_LABELS;

// Helper opsional (berguna untuk iterasi & guard)
export const ALL_TOKO_IDS = Object.keys(TOKO_LABELS).map(Number);
export const getTokoLabel = (id) => TOKO_LABELS[Number(id)] || `Toko ${id}`;

export function storeId(value) {
  const name = String(value ?? "").trim().replace(/[-_]+/g, " ").replace(/\s+/g, " ").toUpperCase();
  if (name === "CILANGKAP") return 1;
  if (name === "MARKETPALCE") return 5;
  return ALL_TOKO_IDS.find(id => String(id) === name || TOKO_LABELS[id] === name);
}

export function salesPath(store) {
  const id = storeId(store);
  return id ? "/toko/" + id + "/penjualan" : "/penjualan";
}
