#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const electronDir = path.join(rootDir, 'electron');

function run(cmd, cwd = rootDir) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
}

function main() {
  run('npm run build', rootDir);

  if (!fs.existsSync(path.join(electronDir, 'node_modules'))) {
    run('npm install --no-audit --no-fund', electronDir);
  }

  run('npx electron-builder --win --publish never', electronDir);
  console.log('\n✓ Windows EXE build complete inside ./release');
}

main();
