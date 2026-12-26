import { register, claimLocalAdmin } from "./inventory";
import { get, set } from "firebase/database";
import { createUserWithEmailAndPassword } from "firebase/auth";

jest.mock("./firebaseClient", () => ({ localMode: true, auth: { currentUser: { uid: "new" } }, db: {} }));
jest.mock("firebase/database", () => ({
  ref: (_, path) => path, get: jest.fn(), set: jest.fn(),
}));
jest.mock("firebase/auth", () => ({ createUserWithEmailAndPassword: jest.fn() }));
const denied = { code: "PERMISSION_DENIED" };
test("kuota penuh ditolak sebelum akun dibuat", async () => {
  get.mockResolvedValue({ size: 3 });
  await expect(register("local@example.com","local123","local")).rejects.toMatchObject({code:"local/full"});
  expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
});
test("melewati slot terpakai dan hanya mengklaim satu slot", async () => {
  set.mockRejectedValueOnce(denied).mockResolvedValueOnce(undefined);
  await claimLocalAdmin();
  expect(set).toHaveBeenCalledTimes(2);
  expect(set).toHaveBeenLastCalledWith("superadmins/2",{uid:"new",occupied:true});
});
test("klaim bersamaan yang kehabisan slot tidak mencoba nomor empat", async () => {
  set.mockClear().mockRejectedValue(denied);
  await expect(claimLocalAdmin()).rejects.toMatchObject({code:"local/full"});
  expect(set).toHaveBeenCalledTimes(3);
  expect(set).toHaveBeenLastCalledWith("superadmins/3",{uid:"new",occupied:true});
});
