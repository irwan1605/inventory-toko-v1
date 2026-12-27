import { register, observeSession } from "./inventory";
import { set, update, onValue } from "firebase/database";
import { onAuthStateChanged, createUserWithEmailAndPassword } from "firebase/auth";

jest.mock("./firebaseClient", () => ({ auth: { currentUser: { uid: "new-user" } }, db: {} }));
jest.mock("firebase/database", () => ({
  ref: (_, path) => path, update: jest.fn().mockResolvedValue(undefined), set: jest.fn(), onValue: jest.fn(),
}));
jest.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: jest.fn(),
  onAuthStateChanged: jest.fn(),
}));

const account = { uid: "new-user", email: "test@example.com" };

test.each(["admin", "picadmin"])("pendaftaran %s menyimpan profil sesuai UID tanpa password", async role => {
  createUserWithEmailAndPassword.mockResolvedValue({ user: account });
  set.mockResolvedValue(undefined);
  await register(account.email, "test123", null, { role, toko: 2 });
  expect(set).toHaveBeenLastCalledWith("profiles/new-user", {
    email: account.email, role, toko: 2, active: false
  });
  set.mockClear();
});

test.each([true, false])("akses inventaris diperiksa setelah klaim, diterima = %s", async allowed => {
  update.mockResolvedValue(undefined);
  let listener;
  onAuthStateChanged.mockImplementation((_, fn) => { listener = fn; return jest.fn(); });
  createUserWithEmailAndPassword.mockResolvedValue({ user: account });
  set.mockResolvedValue(undefined);
  if (allowed) set.mockResolvedValueOnce(undefined);
  else set.mockRejectedValueOnce(new Error("PERMISSION_DENIED"));
  onValue.mockImplementation((_, success, fail) => {
    if (allowed) success({ val: () => null });
    else fail({ code: "PERMISSION_DENIED" });
    return jest.fn();
  });
  const user = jest.fn();
  const stop = observeSession(user, jest.fn());
  await Promise.all([register(account.email, "test123", "superadmin",{name:"Demo"}), listener(account)]);
  expect(set).toHaveBeenCalledWith("superadmins/1", { uid: account.uid, occupied: true });
  if (allowed) expect(update).toHaveBeenCalledWith("profiles/new-user", {
    name:"Demo", email: account.email, role: "superadmin", active: true
  });
  expect(user).toHaveBeenLastCalledWith(expect.objectContaining({ role: allowed ? "superadmin" : "pending" }));
  stop();
});
