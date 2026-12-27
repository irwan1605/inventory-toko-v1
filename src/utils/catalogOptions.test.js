import { catalogOptions } from "./catalogOptions";

const products = [
  { kategoriBarang: "Motor Listrik", brand: "OFERO", namaBarang: "Stareer" },
  { kategoriBarang: "MOTOR LISTRIK", brand: "AIMA", namaBarang: "A70" },
  { kategoriBarang: "HANDPHONE", brand: "AIMA", namaBarang: "Phone" },
  { kategoriBarang: "ACCESSORIES", brand: "B", namaBarang: "Kabel" },
  { kategoriBarang: "ACCESSORIES", brand: "C", namaBarang: "Case" },
];

test("kategori master dan produk digabung tanpa duplikat", () => {
  expect(catalogOptions([{namaKategori:" jasa "}, {namaKategori:"HANDPHONE"}], products)).toEqual({
    categories: ["ACCESSORIES", "HANDPHONE", "JASA", "MOTOR LISTRIK"], brands: [], names: []
  });
});

test("nama mengikuti kategori dan brand termasuk accessories", () => {
  const options = catalogOptions([], products, "motor listrik", " aima ");
  expect(options.brands).toEqual(["AIMA", "OFERO"]);
  expect(options.names).toEqual(["A70"]);
  expect(catalogOptions([], products, "ACCESSORIES", "B").names).toEqual(["Kabel"]);
  expect(catalogOptions([], products, "HANDPHONE", "OFERO").names).toEqual([]);
});
