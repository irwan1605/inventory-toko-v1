const norm = value => String(value ?? "").trim().toUpperCase();
const unique = values => {
  const labels = new Map();
  for (const value of values) {
    const key = norm(value);
    if (key && !labels.has(key)) labels.set(key, String(value).trim());
  }
  return [...labels.values()].sort((a, b) => a.localeCompare(b, "id"));
};

export function catalogOptions(categories, products, category, brand) {
  const matching = products.filter(item => norm(category) && norm(item.kategoriBarang) === norm(category));
  return {
    categories: unique([...categories.map(row => row.namaKategori), ...products.map(row => row.kategoriBarang)].map(norm)),
    brands: unique(matching.map(item => item.brand)),
    names: unique(matching.filter(item => norm(brand) && norm(item.brand) === norm(brand)).map(item => item.namaBarang)),
  };
}
