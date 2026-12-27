const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
process.chdir(root);
const cache = path.join(root, 'node_modules', '.cache');
fs.mkdirSync(cache, { recursive: true });
const stage = fs.mkdtempSync(path.join(cache, 'vercel-inventory-'));
const output = path.join(stage, 'public');
execFileSync(process.execPath, [require.resolve('react-scripts/scripts/build')], {
  stdio: 'inherit',
  env: { ...process.env, GENERATE_SOURCEMAP: 'false', BUILD_PATH: output }
});
const manifest = JSON.parse(fs.readFileSync(path.join(output, 'asset-manifest.json')));
const bundle = fs.readFileSync(path.join(output, manifest.files['main.js']), 'utf8');
if (!bundle.includes('inventory-toko-7d94b-default-rtdb.asia-southeast1.firebasedatabase.app')) {
  throw Error('Periksa REACT_APP_FIREBASE_CONFIG di .env.local sebelum deploy.');
}
fs.mkdirSync(path.join(stage, 'api'));
fs.mkdirSync(path.join(stage, '.vercel'));
fs.copyFileSync('api/delete-staff.js', path.join(stage, 'api/delete-staff.js'));
fs.copyFileSync('api/update-staff.js', path.join(stage, 'api/update-staff.js'));
const { rewrites } = require('../vercel.json');
fs.writeFileSync(path.join(stage, 'vercel.json'), JSON.stringify({ rewrites }));
fs.copyFileSync('api/package.json', path.join(stage, 'package.json'));
fs.writeFileSync(path.join(stage, '.vercelignore'), '.env*\npublic/data/*.xlsx\n*.map\n');
fs.writeFileSync(path.join(stage, '.vercel', 'project.json'), JSON.stringify({
  projectId: 'prj_pCKrX6G5u5JM2Q1Peo6uxXxfyj6f',
  orgId: 'team_ToMvvwzxwMeX7e4HQwIZZBaW',
  projectName: 'inventory-toko-v1'
}));
const win = process.platform === 'win32';
execFileSync(win ? 'vercel.cmd' : 'vercel', [
  'deploy', '--prod', '--yes', '--scope', 'irwans-projects-3b609aa7'
], { cwd: stage, shell: win, stdio: 'inherit' });
