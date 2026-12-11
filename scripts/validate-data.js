#!/usr/bin/env node
// Validates the modular dataset against JSON schemas and semantic rules.
// Usage: node scripts/validate-data.js [--today=YYYY-MM-DD] [--strict]   (--strict fails on warnings)
import { loadSources } from './lib/build.js';
import { validateAll } from './lib/validate.js';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}`));
const todayArg = arg('today');
const today = todayArg ? todayArg.split('=')[1] : undefined;
const { errors, warnings } = validateAll(loadSources(), { today });
for (const w of warnings) console.warn(`warning: ${w}`);
for (const e of errors) console.error(`error: ${e}`);
console.log(`Validation: ${errors.length} error(s), ${warnings.length} warning(s).`);
if (errors.length || (arg('strict') && warnings.length)) process.exit(1);
