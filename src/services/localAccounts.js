import { updatePassword } from "firebase/auth";
import { auth } from "../lib/inventory";
import defaults from "../data/UserManagementRole";

const normalize = value => String(value || "").trim().toLowerCase();
const eventName = "inventory-local-change";

function read(key, fallback = []) {
  const value = JSON.parse(localStorage.getItem(key) || "null");
  return Array.isArray(value) ? value : fallback;
}

function subscribe(key, callback, fallback) {
  const refresh = event => {
    if (!event || !event.key || event.key === key) callback(read(key, fallback));
  };
  refresh();
  window.addEventListener("storage", refresh);
  window.addEventListener(eventName, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(eventName, refresh);
  };
}

// Akun lokal tidak pernah disalin ke Realtime Database.
export const listenUsers = callback => subscribe("users", callback, defaults);
export const listenKaryawan = callback => subscribe("karyawan", callback);

function writeUsers(users) {
  if (auth) throw new Error("Kelola akun melalui Firebase Authentication.");
  localStorage.setItem("users", JSON.stringify(users));
  window.dispatchEvent(new Event(eventName));
}

export async function saveUserOnline(user) {
  const users = [...read("users", defaults)];
  const index = users.findIndex(u => normalize(u.username) === normalize(user.username));
  if (index < 0) users.push(user);
  else users[index] = { ...users[index], ...user };
  writeUsers(users);
}

export async function deleteUserOnline(username) {
  writeUsers(read("users", defaults).filter(u => normalize(u.username) !== normalize(username)));
}

export async function renameUsername(previous, next, password) {
  const users = read("users", defaults);
  const current = users.find(u => normalize(u.username) === normalize(previous));
  if (!current || !normalize(next)) throw new Error("Username tidak valid.");
  if (users.some(u => u !== current && normalize(u.username) === normalize(next))) {
    throw new Error("Username sudah digunakan.");
  }
  writeUsers(users.map(u => u === current
    ? { ...u, username: next.trim(), password: password || u.password }
    : u));
}

export async function updateUserAccount(username, { password }) {
  if (!auth) return renameUsername(username, username, password);
  if (!auth.currentUser || normalize(auth.currentUser.email) !== normalize(username)) {
    throw new Error("Silakan masuk kembali.");
  }
  return updatePassword(auth.currentUser, password);
}
