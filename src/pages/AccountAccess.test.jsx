import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AccountAccess from "./AccountAccess";
import { runTransaction, onValue } from "firebase/database";
jest.mock("../lib/firebaseClient", () => ({ db:{},auth:{currentUser:{getIdToken:async () => "mock-token"}} }));
jest.mock("../services/FirebaseService", () => ({
  listenMasterToko: fn => { fn([{id:"shop2",nama:"CIBINONG"}]); return jest.fn(); }
}));
jest.mock("firebase/database", () => ({
  ref: (_,path) => path, onValue: jest.fn(), runTransaction: jest.fn()
}));
beforeEach(() => jest.clearAllMocks());
test.each(["admin","picadmin"])("%s tidak dapat membaca atau mengubah akun", role => {
  render(<AccountAccess user={{role}} />);
  expect(onValue).not.toHaveBeenCalled();
  expect(screen.queryByRole("table")).toBeNull();
});
test("superadmin menyetujui, mengedit dan menghapus profil toko", async () => {
  let row = {role:"picadmin",email:"test@example.test",toko:2,active:false};
  let refresh;
  onValue.mockImplementation((path,fn) => {
    expect(path).toBe("profiles");
    refresh = () => fn({val:()=>row ? {staff:row} : {}});
    refresh();
    return jest.fn();
  });
  runTransaction.mockImplementation(async (path,fn) => {
    expect(path).toBe("profiles/staff");
    row = fn(row);
    refresh();
    return {committed:true};
  });
  render(<AccountAccess user={{role:"superadmin"}} />);
  const click = label => fireEvent.click(screen.getByRole("button",{name:label}));
  expect(screen.getByText(row.email)).toBeVisible();
  click("Setujui");
  await waitFor(() => expect(screen.getByText("Edit")).toBeEnabled());
  expect(row).toMatchObject({active:true,storeKey:"shop2"});
  click("Edit");
  fireEvent.change(screen.getByLabelText("Nama toko"),{target:{value:"1"}});
  fireEvent.change(screen.getByLabelText("Peran"),{target:{value:"admin"}});
  click("Simpan");
  await waitFor(() => expect(screen.getByText("Hapus")).toBeEnabled());
  expect(row).toMatchObject({role:"admin",toko:1,storeKey:"1",active:true});
  const confirm = jest.spyOn(window,"confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  click("Hapus");
  expect(runTransaction).toHaveBeenCalledTimes(2);
  const previousFetch = global.fetch;
  global.fetch = jest.fn(async (_,options) => {
    expect(JSON.parse(options.body)).toEqual({uid:"staff"});
    row = null;
    refresh();
    return {ok:true,json:async () => ({deleted:true})};
  });
  click("Hapus");
  await screen.findByText("Belum ada akun terdaftar");
  expect(global.fetch).toHaveBeenCalledTimes(1);
  global.fetch = previousFetch;
  confirm.mockRestore();
});
