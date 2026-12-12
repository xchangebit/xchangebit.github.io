#!/usr/bin/env node
// Builds data/generated/aggregate.json and data/generated/manifest.json from the modular source files.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, loadSources, buildAggregate, buildManifest, stringify } from './lib/build.js';

const src = loadSources();
mkdirSync(join(DATA, 'generated'), { recursive: true });
writeFileSync(join(DATA, 'generated', 'aggregate.json'), stringify(buildAggregate(src)));
const manifest = buildManifest(src);
writeFileSync(join(DATA, 'generated', 'manifest.json'), stringify(manifest));
console.log(`Built aggregate: ${manifest.counts.jurisdictions} jurisdictions, ${manifest.counts.laws} laws, ${manifest.counts.claims} claims.`);
