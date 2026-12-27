import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const downloadsDir = path.join(distDir, 'downloads');
const releaseDir = path.join(rootDir, 'release');

if (!fs.existsSync(distDir)) {
  throw new Error('dist/ directory does not exist. Run vite build first.');
}

const files = {};

function walk(dir, relPrefix = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'downloads') continue;
    const fullPath = path.join(dir, entry.name);
    const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walk(fullPath, relPath);
    } else if (entry.isFile()) {
      files[`the-collapse-sf/${relPath}`] = new Uint8Array(fs.readFileSync(fullPath));
    }
  }
}

walk(distDir);

const readmeTxt = `THE COLLAPSE: SAN FRANCISCO — Offline Static Build
====================================================

This archive contains all runtime HTML, JavaScript, CSS, shaders,
procedural asset descriptors, and icons required to run the game
without external CDNs or internet access.

How to run locally:
  1. Extract this ZIP into a folder.
  2. Serve the folder over HTTP (browsers block ES modules on file:// URLs):
     - Python:  python3 -m http.server 8080
     - Node:    npx serve .
  3. Open http://localhost:8080/ in Chrome, Edge, Safari, or Firefox.
`;
files['the-collapse-sf/OFFLINE-README.txt'] = new TextEncoder().encode(readmeTxt);

const zipped = zipSync(files, { level: 6 });

fs.mkdirSync(downloadsDir, { recursive: true });
fs.mkdirSync(releaseDir, { recursive: true });

const distZipPath = path.join(downloadsDir, 'the-collapse-sf-offline.zip');
const releaseZipPath = path.join(releaseDir, 'the-collapse-sf-offline.zip');

fs.writeFileSync(distZipPath, zipped);
fs.writeFileSync(releaseZipPath, zipped);

const mb = (zipped.byteLength / (1024 * 1024)).toFixed(2);
console.log(`[package-offline-zip] Built ${distZipPath} (${mb} MB, ${Object.keys(files).length} entries)`);
