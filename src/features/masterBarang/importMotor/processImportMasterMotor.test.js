import * as XLSX from "xlsx";
import { runTransaction, push } from "firebase/database";
import { processImportMasterMotor, readBarang } from "./processImportMasterMotor";

jest.mock("../../../firebase/FirebaseInit", () => ({ db: {} }));
jest.mock("firebase/database", () => ({ ref: jest.fn(), push: jest.fn(), runTransaction: jest.fn() }));

const kategori = "MOTOR LISTRIK";
const row = { NO: 1, KATEGORI: kategori, BRAND: "A", NAMA_BARANG: "Motor", HARGA_SRP: 500, HARGA_GROSIR: 400, HARGA_RESELLER: 0 };
function excel(rows) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "MOTOR_LISTRIK");
  return XLSX.write(book, { type: "array", bookType: "xlsx" });
}

test("impor ulang hasil ekspor mempertahankan ID, harga nol dan data lama", async () => {
  let state = null;
  let count = 0;
  push.mockImplementation(() => ({ key: "id" + ++count }));
  runTransaction.mockImplementation((_, update) => {
    state = update(state);
    return { committed: true, snapshot: { hasChild: id => id in state } };
  });
  const buffer = process.env.TEST_MOTOR_FILE
    ? require("fs").readFileSync(process.env.TEST_MOTOR_FILE)
    : excel([row]);
  const file = { arrayBuffer: async () => buffer };
  const expected = process.env.TEST_MOTOR_FILE ? 44 : 1;
  await processImportMasterMotor({ file, kategori });
  expect(Object.keys(state)).toHaveLength(expected);
  expect(Object.values(state).filter(v => v.harga.reseller === 0)).toHaveLength(expected === 44 ? 10 : 1);
  state.id1.imeiList = ["TEST"];
  const before = JSON.parse(JSON.stringify(state));
  await processImportMasterMotor({ file, kategori });
  expect(Object.keys(state)).toEqual(Object.keys(before));
  Object.keys(before).forEach(id => {
    expect(state[id].harga).toEqual(before[id].harga);
    expect(state[id].CREATED_AT).toBeTruthy();
  });
  expect(state.id1.imeiList).toEqual(["TEST"]);
});

test.each([{ KATEGORI: "HANDPHONE" }, { HARGA_SRP: -1 }, { BRAND: "" }, { NAMA_BARANG: " motor " }])("tolak baris ketiga yang salah %j", patch => {
  expect(() => readBarang(excel([row, { ...row, NAMA_BARANG: "B", ...patch }]), kategori)).toThrow(/Baris 3/);
});
