import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const publicDir = path.join(rootDir, 'public');
const publicModelsDir = path.join(publicDir, 'models');
const publicDataDir = path.join(publicDir, 'data');

fs.mkdirSync(publicModelsDir, { recursive: true });
fs.mkdirSync(publicDataDir, { recursive: true });

function copyIfPresentAtRoot(srcCandidates, destFile) {
  if (fs.existsSync(destFile) && fs.statSync(destFile).size > 0) {
    return true;
  }
  for (const rel of srcCandidates) {
    const src = path.join(rootDir, rel);
    if (fs.existsSync(src) && fs.statSync(src).isFile() && fs.statSync(src).size > 0) {
      fs.copyFileSync(src, destFile);
      return true;
    }
  }
  return false;
}

const hasHypercar = copyIfPresentAtRoot(
  ['Models/Hypercar.glb', 'models/Hypercar.glb', 'public/models/Hypercar.glb'],
  path.join(publicModelsDir, 'Hypercar.glb')
);
const hasCableCar = copyIfPresentAtRoot(
  ['Models/CableCar.glb', 'models/CableCar.glb', 'public/models/CableCar.glb'],
  path.join(publicModelsDir, 'CableCar.glb')
);
const hasSkywalk = copyIfPresentAtRoot(
  ['Models/Skywalk.glb', 'models/Skywalk.glb', 'public/models/Skywalk.glb'],
  path.join(publicModelsDir, 'Skywalk.glb')
);
const hasShotPath = copyIfPresentAtRoot(
  ['ShotPath.csv', 'data/ShotPath.csv', 'public/data/ShotPath.csv'],
  path.join(publicDataDir, 'ShotPath.csv')
);

const manifest = {
  generatedAt: new Date().toISOString(),
  models: {
    hypercar: hasHypercar ? './models/Hypercar.glb' : null,
    cableCar: hasCableCar ? './models/CableCar.glb' : null,
    skywalk: hasSkywalk ? './models/Skywalk.glb' : null
  },
  trajectory: hasShotPath ? './data/ShotPath.csv' : null,
  trajectoryMode: hasShotPath ? 'reference-csv' : 'procedural-authored'
};

fs.writeFileSync(
  path.join(publicDataDir, 'assets-manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);

console.log('[sync-assets-manifest]', JSON.stringify(manifest));
