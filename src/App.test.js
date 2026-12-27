import { MemoryRouter } from "react-router-dom";
import Register from "./pages/Register";
import { act, fireEvent, render, screen } from "@testing-library/react";
import Login from "./pages/Login";

afterEach(() => localStorage.clear());

test("tautan pendaftaran dan login membaca akun terbaru", () => {
  const onLogin = jest.fn();
  render(<MemoryRouter><Login onLogin={onLogin} /></MemoryRouter>);
  expect(screen.getByRole("link", { name: "Daftar" })).toHaveAttribute("href", "/register");

  const user = { username: "demo", password: "uji", role: "pic_toko2" };
  localStorage.setItem("users", JSON.stringify([user]));
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: " DEMO " } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "uji" } });
  fireEvent.click(screen.getByRole("button", { name: "Masuk" }));
  expect(onLogin).toHaveBeenCalledWith({
    username: "demo", name: "demo", role: "pic_toko2", toko: 2,
  });
});

test("mode Firebase meneruskan email ke autentikasi tanpa menyimpan password", async () => {
  const authenticate = jest.fn().mockRejectedValue({ code: "auth/operation-not-allowed" });
  render(<MemoryRouter><Login authenticate={authenticate} /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "admin@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "uji" } });
  fireEvent.click(screen.getByRole("button", { name: "Masuk" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Firebase Authentication");
  expect(authenticate).toHaveBeenCalledWith("admin@example.com", "uji");
  expect(localStorage.getItem("users")).toBeNull();
});

test("pendaftaran memeriksa konfirmasi lalu mengirim email dan kata sandi ke Firebase", async () => {
  const register = jest.fn().mockRejectedValue({ code: "auth/email-already-in-use" });
  render(<MemoryRouter><Register register={register} /></MemoryRouter>);
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill("Jenis akun", "picadmin");
  fill("Nama toko", "2");
  fill("Nama User","Demo");
  fill("Email", "demo@example.com");
  fill("Kata sandi", "uji12345");
  fill("Konfirmasi kata sandi", "uji12346");
  fireEvent.click(screen.getByRole("button", { name: "Daftar" }));
  expect(register).not.toHaveBeenCalled();
  fill("Konfirmasi kata sandi", "uji12345");
  fireEvent.click(screen.getByRole("button", { name: "Daftar" }));
  expect(await screen.findByText(/Email sudah terdaftar/)).toBeInTheDocument();
  expect(register).toHaveBeenCalledWith("demo@example.com", "uji12345", null, {name:"Demo",role:"picadmin",toko:2});
  expect(localStorage.getItem("users")).toBeNull();
});

test("pendaftaran superadmin online tanpa undangan dan tidak menyediakan pilihan slot bebas", () => {
  const register = jest.fn().mockResolvedValue(undefined);
  render(<MemoryRouter><Register register={register} /></MemoryRouter>);
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill("Jenis akun", "superadmin");
  expect(screen.queryByLabelText("Kode undangan superadmin")).toBeNull();
  fill("Nama User","Demo");
  fill("Email", "admin@example.com");
  fill("Kata sandi", "uji12345");
  fill("Konfirmasi kata sandi", "uji12345");
  fireEvent.click(screen.getByRole("button", { name: "Daftar" }));
  expect(register).toHaveBeenCalledWith("admin@example.com", "uji12345", "superadmin",{name:"Demo"});
});

test("superadmin localhost dapat mendaftar tanpa kode dan melihat pesan kuota", async () => {
  const register = jest.fn().mockRejectedValue({ code: "local/full" });
  render(<MemoryRouter><Register register={register} local /></MemoryRouter>);
  expect(screen.queryByLabelText("Kode undangan superadmin")).toBeNull();
  expect(screen.getByLabelText("Jenis akun")).toHaveValue("superadmin");
  for (const [label,value] of [["Nama User","Demo"],["Email","local@example.com"],["Kata sandi","local123"],["Konfirmasi kata sandi","local123"]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Daftar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Kuota 3 superadmin lokal sudah penuh");
  expect(register).toHaveBeenCalledWith("local@example.com", "local123", "local",{name:"Demo"});
});

test.each(["admin", "picadmin"])("pendaftaran %s mewajibkan toko dan tombol mata independen", async role => {
  const register = jest.fn().mockResolvedValue(undefined);
  render(<MemoryRouter><Register register={register} local /></MemoryRouter>);
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill("Jenis akun", role);
  expect(screen.getByLabelText("Nama toko")).toBeRequired();
  fill("Nama toko", "3");
  fill("Nama User","Demo");
  fill("Email", "toko@example.com");
  fill("Kata sandi", "contoh123");
  fill("Konfirmasi kata sandi", "contoh123");
  fireEvent.click(screen.getByRole("button", { name: "Tampilkan kata sandi" }));
  expect(screen.getByLabelText("Kata sandi")).toHaveAttribute("type","text");
  expect(screen.getByLabelText("Konfirmasi kata sandi")).toHaveAttribute("type","password");
  fireEvent.click(screen.getByRole("button", { name: "Sembunyikan kata sandi" }));
  expect(screen.getByLabelText("Kata sandi")).toHaveAttribute("type","password");
  fireEvent.click(screen.getByRole("button", { name: "Daftar" }));
  expect(register).toHaveBeenCalledWith("toko@example.com", "contoh123", null, {name:"Demo",role,toko:3});
});

test("slot ketiga terisi saat form terbuka, hanya PIC Admin dan Admin dengan toko tersisa", () => {
  let notify;
  const stop = jest.fn();
  const watch = fn => { notify = fn; return stop; };
  const { unmount } = render(<MemoryRouter><Register watchAvailability={watch} /></MemoryRouter>);
  act(() => notify(true));
  const select = screen.getByLabelText("Jenis akun");
  fireEvent.change(select, {target:{value:"superadmin"}});
  expect(screen.queryByLabelText("Nama toko")).toBeNull();
  act(() => notify(false));
  expect(Array.from(select.options, item => item.value)).toEqual(["picadmin", "admin"]);
  expect(select).toHaveValue("picadmin");
  expect(screen.getByLabelText("Nama toko")).toBeRequired();
  unmount();
  expect(stop).toHaveBeenCalled();
});
