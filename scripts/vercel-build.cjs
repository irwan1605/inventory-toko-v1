const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

process.chdir(path.resolve(__dirname, ".."));
const config = process.env.REACT_APP_FIREBASE_CONFIG ||
  (fs.existsSync(".env.local") && require("dotenv").parse(fs.readFileSync(".env.local")).REACT_APP_FIREBASE_CONFIG);
const firebase = JSON.parse(config || "null");
if (firebase?.projectId !== "inventory-toko-7d94b" || !firebase.apiKey ||
    !firebase.appId || firebase.databaseURL !== "https://inventory-toko-7d94b-default-rtdb.asia-southeast1.firebasedatabase.app") {
  throw new Error("Periksa REACT_APP_FIREBASE_CONFIG pada proyek Vercel inventory-toko-v1.");
}
// Keep warnings visible without failing the CRA production build on legacy lint warnings.
execFileSync(process.execPath, [require.resolve("react-scripts/scripts/build")], {
  stdio: "inherit",
  env: { ...process.env, CI: "false", GENERATE_SOURCEMAP: "false", BUILD_PATH: "build" }
});
fs.mkdirSync("dist", {recursive:true});
for (const entry of fs.readdirSync("build")) {
  if (entry === "static" || /^(index\.html|asset-manifest\.json|manifest\.json|robots\.txt|favicon\.ico|logo[\w-]*\.(png|jpg))$/.test(entry)) {
    fs.cpSync(path.join("build", entry), path.join("dist", entry), {recursive:true});
  }
}
