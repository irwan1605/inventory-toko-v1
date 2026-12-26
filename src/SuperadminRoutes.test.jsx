import React from "react";
import { act, render, screen } from "@testing-library/react";
import { readFileSync } from "fs";
import { join } from "path";

const code = readFileSync(join(__dirname, "App.jsx"), "utf8");
const profile = { email: "owner@example.test", active: true, role: "superadmin" };
const session = { username: profile.email, role: profile.role, toko: null };
let notify;
jest.doMock("./lib/firebaseClient", () => ({ auth: {}, db: {} }));
jest.doMock("./lib/inventory", () => ({
  auth: { currentUser: { uid: "owner" } },
  observeSession(fn) { notify = fn; fn(null); return () => {}; }
}));
jest.doMock("./services/FirebaseService", () => ({ listenMasterToko: () => () => {} }));
jest.doMock("firebase/database", () => ({
  ref: (_, path) => path,
  onValue(path, cb) {
    expect(path).toBe("profiles");
    cb({ val: () => ({ owner: profile }) });
    return () => {};
  }
}));
// Exercise actual router, guards and user table, isolating page-specific data sources.
for (const [, path] of code.matchAll(/from "(\.\/pages\/[^"]+)"/g)) {
  if (path !== "./pages/UserManagement") jest.doMock(path, () => () => <div data-testid="page">{path}</div>);
}
jest.doMock("./components/Navbar", () => () => null);
jest.doMock("./components/Sidebar", () => () => null);
const App = require("./App").default;
const paths = [...code.matchAll(/path="(\/[^"]+)"/g)].map(match => match[1])
  .filter(path => path !== "/register").map(path => path.replace(/:(id|tokoId)/g,"2"));

test.each(paths)("superadmin can restore a session at %s", path => {
  localStorage.clear();
  window.history.replaceState({}, "", path);
  render(<App />);
  expect(window.location.pathname).toBe(path);
  act(() => {
    localStorage.setItem("user", JSON.stringify(session));
    notify(session);
  });
  expect(window.location.pathname).toBe(path === "/keuangan" ? "/finance-report" : path);
  if (path === "/user-management") {
    expect(screen.getByText(profile.email)).toBeInTheDocument();
    expect(screen.getByText("Penuh")).toBeInTheDocument();
  } else expect(screen.getByTestId("page")).toBeInTheDocument();
});
