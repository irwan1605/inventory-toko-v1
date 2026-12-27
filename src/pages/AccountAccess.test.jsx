import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AccountAccess from "./AccountAccess";
import { createStaff } from "../lib/createStaff";
jest.mock("../lib/createStaff", () => ({ createStaff: jest.fn() }));
import { runTransaction, onValue } from "firebase/database";
jest.mock("../lib/firebaseClient", () => ({ db:{},auth:{currentUser:{getIdToken:async () => "mock-token"}} }));
jest.mock("../services/FirebaseService", () => ({
  listenMasterToko: fn => { fn([{id:"shop2",nama:"CIBINONG"}]); return jest.fn(); }
}));
jest.mock("firebase/database", () => ({
  ref: (_,path) => path, onValue: jest.fn(), runTransaction: jest.fn()
}));
beforeEach(() => jest.clearAllMocks());
test("Tambah User mengirim nama, email, peran dan nomor toko tanpa mengubah sesi", async () => {
  onValue.mockImplementation((path,fn) => { fn({val:()=>null});return jest.fn(); });
  render(<AccountAccess user={{role:"superadmin"}} />);
  fireEvent.click(screen.getByRole("button",{name:/Tambah User/}));
  const fill = (label,value) => fireEvent.change(screen.getByLabelText(label),{target:{value}});
  fill("Nama user","Toko Demo");
  fill("Email","staff@example.test");
  fill("Peran","admin");
  fill("Nama toko","3");
  fill("Kata sandi","example123");
  fill("Konfirmasi kata sandi","example123");
  fireEvent.click(screen.getByRole("button",{name:"Simpan"}));
  await waitFor(()=>expect(screen.queryByText("Simpan")).toBeNull());
  expect(createStaff).toHaveBeenCalledWith("staff@example.test","example123",{name:"Toko Demo",role:"admin",toko:3});
});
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
  expect(screen.getByLabelText("Email")).toHaveValue(row.email);
  fireEvent.change(screen.getByLabelText("Nama user"),{target:{value:"Staf Pusat"}});
  fireEvent.change(screen.getByLabelText("Nama toko"),{target:{value:"1"}});
  fireEvent.change(screen.getByLabelText("Peran"),{target:{value:"admin"}});
  click("Simpan");
  await waitFor(() => expect(screen.getByText("Hapus")).toBeEnabled());
  expect(row).toMatchObject({name:"Staf Pusat",role:"admin",toko:1,storeKey:"1",active:true});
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
test("password staf wajib cocok dan tidak disimpan di profil",async()=>{
  onValue.mockImplementation((_,fn)=>{fn({val:()=>({staff:{email:"staff@example.test",role:"admin",toko:2}})});return jest.fn();});
  const previous = global.fetch;
  global.fetch = jest.fn(async()=>({ok:true,json:async()=>({updated:true})}));
  try {
    render(<AccountAccess user={{role:"superadmin"}} />);
    const click = name=>fireEvent.click(screen.getByRole("button",{name}));
    click("Edit Password");
    const input=screen.getByLabelText("Kata sandi baru");
    fireEvent.change(input,{target:{value:"example123"}});
    click("Tampilkan kata sandi");
    expect(input.type).toBe("text");
    const confirm=screen.getByLabelText("Konfirmasi kata sandi");
    expect(confirm.type).toBe("password");
    fireEvent.change(confirm,{target:{value:"different"}});
    click("Simpan");
    expect(screen.getByRole("alert")).toBeVisible();
    expect(global.fetch).not.toHaveBeenCalled();
    fireEvent.change(confirm,{target:{value:"example123"}});
    click("Simpan");
    await screen.findByText(/Password berhasil/);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({uid:"staff",previousEmail:"staff@example.test",action:"password",password:"example123"});
    expect(runTransaction).not.toHaveBeenCalled();
  } finally {global.fetch=previous;}
});
