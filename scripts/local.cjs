const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const dir = ".local-firebase";
fs.mkdirSync(dir, { recursive: true });
const rules = JSON.parse(fs.readFileSync("database.rules.json", "utf8"));
rules.rules.superadmins[".read"] = true;
fs.writeFileSync(dir + "/rules.json", JSON.stringify(rules, null, 2));
const host = "127.0.0.1";
fs.writeFileSync(dir + "/firebase.json", JSON.stringify({
  database: { rules: "rules.json" },
  emulators: {
    auth: { host, port: 9099 },
    database: { host, port: 9000 },
    ui: { enabled: false },
    hub: { host, port: 4400 },
    logging: { host, port: 4500 }
  }
}, null, 2));
const windows = process.platform === "win32";
const extensions = path.join(require("node:os").homedir(), ".vscode", "extensions");
const javaExtension = fs.existsSync(extensions) && fs.readdirSync(extensions)
  .filter(name => name.startsWith("redhat.java-") && fs.existsSync(path.join(extensions, name, "jre"))).sort().pop();
const jre = javaExtension && path.join(extensions, javaExtension, "jre");
const runtime = jre && fs.readdirSync(jre).find(name => parseInt(name, 10) >= 21);
const jdk = process.env.LOCAL_FIREBASE_JAVA_HOME || (runtime && path.join(jre, runtime)) || process.env.JAVA_HOME;
if (jdk && fs.existsSync(path.join(jdk, "bin"))) {
  process.env.PATH = path.join(jdk, "bin") + path.delimiter + process.env.PATH;
  process.env.JAVA_HOME = jdk;
}
const args = ["emulators:start",
  "--project", "demo-inventory-toko", "--config", dir + "/firebase.json",
  "--only", "auth,database", "--export-on-exit=" + dir + "/data"];
if (fs.existsSync(dir + "/data/firebase-export-metadata.json")) args.push("--import=" + dir + "/data");
const emulator = spawn(windows ? "firebase.cmd" : "firebase", args, {
  shell: windows, stdio: ["inherit", "pipe", "inherit"]
});
let web;
emulator.stdout.on("data", chunk => {
  process.stdout.write(chunk);
  if (!web && /All emulators ready/i.test(chunk.toString())) {
    require("./sync-profiles.cjs").watchProfiles();
    web = spawn(process.execPath, [require.resolve("react-scripts/scripts/start")], {
      stdio: "inherit",
      env: { ...process.env, HOST: "localhost", PORT: "3060", BROWSER: "none", REACT_APP_LOCAL_FIREBASE: "true" }
    });
  }
});
emulator.on("exit", code => { web?.kill(); process.exitCode = code || 0; });
process.on("SIGINT", () => { web?.kill(); });
