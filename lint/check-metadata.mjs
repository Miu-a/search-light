import { readFileSync } from 'node:fs';

const [file, ...targets] = process.argv.slice(2);

let meta;
try {
  meta = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`${file}: ${e.message}`);
  process.exit(1);
}

const errors = [];
for (const key of ['uuid', 'name', 'description']) {
  if (typeof meta[key] !== 'string' || meta[key] === '') {
    errors.push(`missing or empty "${key}"`);
  }
}

const versions = meta['shell-version'];
if (!Array.isArray(versions) || !versions.every((v) => typeof v === 'string')) {
  errors.push('"shell-version" must be an array of strings');
} else {
  for (const target of targets.filter((t) => !versions.includes(t))) {
    errors.push(
      `"shell-version" ${JSON.stringify(versions)} does not include target GNOME ${target}`
    );
  }
}

for (const error of errors) {
  console.error(`${file}: ${error}`);
}
process.exit(errors.length ? 1 : 0);
