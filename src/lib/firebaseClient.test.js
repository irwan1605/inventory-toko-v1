/** @jest-environment node */
import { ref } from "firebase/database";
import { deleteApp } from "firebase/app";
jest.mock("firebase/auth", () => ({ getAuth: () => ({}) }));

test("semua alias Firebase menggunakan database yang sama dan dapat membuat ref", async () => {
  process.env.REACT_APP_FIREBASE_CONFIG = JSON.stringify({
    apiKey: "test-only", projectId: "demo-inventory", appId: "test",
    databaseURL: "https://demo-inventory-default-rtdb.firebaseio.com"
  });
  const { db, firebaseError } = require("./firebaseClient");
  expect(firebaseError).toBeUndefined();
  for (const alias of [
    require("../firebase"), require("../FirebaseInit"),
    require("../firebase/FirebaseInit"), require("../services/FirebaseInit"),
    require("./inventory")
  ]) {
    expect(alias.db).toBe(db);
    expect(ref(alias.db, "toko").key).toBe("toko");
  }
  await deleteApp(db.app);
});

test("konfigurasi kosong mencegah halaman memanggil Firebase dengan db kosong", () => {
  delete process.env.REACT_APP_FIREBASE_CONFIG;
  jest.isolateModules(() => {
    const client = require("./firebaseClient");
    expect(client.db).toBeNull();
    expect(client.firebaseError).toMatch(/REACT_APP_FIREBASE_CONFIG/);
  });
});
