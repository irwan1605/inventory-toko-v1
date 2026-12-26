import { getApps, initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getDatabase, connectDatabaseEmulator } from "firebase/database";

export const emulatorAvailable = process.env.NODE_ENV === "development" &&
  process.env.REACT_APP_LOCAL_FIREBASE === "true";
function isEmulatorSelected() {
  if (!emulatorAvailable) return false;
  const mode = new URLSearchParams(window.location.search).get("mode");
  if (mode === "online" || mode === "demo") sessionStorage.setItem("inventory.mode", mode);
  return sessionStorage.getItem("inventory.mode") === "demo";
}
export const localMode = isEmulatorSelected();

function connect(raw) {
  try {
    const config = localMode ? {
      projectId: "demo-inventory-toko",
      apiKey: "demo-inventory-toko",
      appId: "1:123456789:web:demo",
      databaseURL: "https://demo-inventory-toko-default-rtdb.firebaseio.com"
    } : JSON.parse(raw || "null");
    if (!config?.apiKey || !config.projectId || !config.databaseURL || !config.appId) {
      throw new Error("Konfigurasi Firebase tidak lengkap");
    }
    const existing = getApps().find(app => app.name === "[DEFAULT]");
    const app = existing || initializeApp(config);
    if (app.options.projectId !== config.projectId || app.options.databaseURL !== config.databaseURL) {
      throw new Error("Proyek Firebase berbeda");
    }
    const db = getDatabase(app, config.databaseURL);
    const auth = getAuth(app);
    if (localMode && !existing) {
      connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      connectDatabaseEmulator(db, "127.0.0.1", 9000);
    }
    return { db, auth };
  } catch (error) {
    return {
      db: null, auth: null,
      firebaseError: "Periksa REACT_APP_FIREBASE_CONFIG di .env.local lalu jalankan ulang npm start.",
    };
  }
}

export const { db, auth, firebaseError } = connect(process.env.REACT_APP_FIREBASE_CONFIG);
