jest.mock("./firebaseClient", () => ({ db: {}, auth: {} }));
jest.mock("firebase/auth", () => ({
  getAuth: () => ({}),
  onAuthStateChanged: (_, callback) => {
    callback({ email: "admin@example.com" });
    return jest.fn();
  },
}));
jest.mock("firebase/database", () => ({
  getDatabase: jest.fn(),
  ref: jest.fn(),
  onValue: (_, callback) => {
    callback({ val: () => ({ stock: "1" }) });
    return jest.fn();
  },
  runTransaction: jest.fn(),
}));

test("perubahan perangkat lain tidak ditimpa", async () => {

  const { observeSession, storage } = require("./inventory");
  const { runTransaction } = require("firebase/database");
  const status = jest.fn();
  const stop = observeSession(jest.fn(), status);
  const server = { stock: "2" };
  runTransaction.mockImplementation(async (_, update) => ({
    committed: update(server) !== undefined,
  }));
  expect(storage.getItem("stock")).toBe("1");
  storage.setItem("stock", "3");
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(server.stock).toBe("2");
  expect(status).toHaveBeenLastCalledWith(expect.stringContaining("gagal disimpan"));
  stop();
});
