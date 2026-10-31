/** @jest-environment node */
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const moduleUrl = pathToFileURL(
  resolve('utils/scripts/energy-renovation-reference.mjs')
).href
const sourceDirectory = resolve('src/applets/energy/common/renovation/sources')
const run = (body: string) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
import { readFileSync, mkdtempSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
const { parseSource, generateReference, checkGenerated, SOURCE_MANIFEST } = await import(${JSON.stringify(moduleUrl)});
const sourceDirectory = ${JSON.stringify(sourceDirectory)};
${body}
`,
      ],
      { encoding: 'utf8' }
    )
  )

it('pins both original hashes, deterministic generation and offline --check', () => {
  const result = run(`
const hashes = SOURCE_MANIFEST.map(s => createHash('sha256').update(readFileSync(join(sourceDirectory, s.file))).digest('hex'));
const a = generateReference({ sourceDirectory });
const b = generateReference({ sourceDirectory });
checkGenerated({ generated: readFileSync(join(sourceDirectory, '../reference.generated.ts'), 'utf8'), expected: a });
console.log(JSON.stringify({ hashes, deterministic: a === b }));
`)
  expect(result).toEqual({
    hashes: [
      'ded2314de399d50087325c5415ee6dbd574201bb9e71a8c2bb9b375e9b4a8ffe',
      'd801af91c71d9b2939186beef8d3de8cbd009ae4dca9222586bb5309f71e09c5',
    ],
    deterministic: true,
  })
  expect(
    execFileSync(
      process.execPath,
      ['utils/scripts/energy-renovation-reference.mjs', '--check'],
      { encoding: 'utf8' }
    )
  ).toContain('369 tuples / 1107 quantities')
})
it('parses original delimiter/decimal commas, BOM, LF and CRLF without altering values', () => {
  expect(
    run(`
const results = SOURCE_MANIFEST.map(s => {
const text = readFileSync(join(sourceDirectory, s.file), 'utf8');
const original = parseSource({ text, type: s.type });
const normalized = parseSource({ text: '\\uFEFF' + text.replace(/\\r\\n/g, '\\n').replace(/\\n$/, '') + '\\n', type: s.type });
return { count: original.length, same: JSON.stringify(original) === JSON.stringify(normalized) };
});
console.log(JSON.stringify(results));
`)
  ).toEqual([
    { count: 234, same: true },
    { count: 135, same: true },
  ])
})
it('rejects malformed numbers, shape drift, duplicate/missing/extra dimensions and inconsistent totals', () => {
  const result = run(`
const text = readFileSync(join(sourceDirectory, SOURCE_MANIFEST[0].file), 'utf8').replace(/\\r\\n/g, '\\n');
const lines = text.trimEnd().split('\\n');
const numberCases = ['', ' ', '-1', 'NaN', 'Infinity', '1,2oops', '1.2', '1,2,3', '1e3', '9'.repeat(400)];
const mutants = numberCases.map(cell => [lines[0], lines[1].replace(/;[^;]*/, ';' + cell), ...lines.slice(2)].join('\\n'));
mutants.push(
 text.replace('agegroup_1', 'agegroup_0'),
 text + lines[1] + '\\n',
 lines.filter((_, i) => i !== 1).join('\\n'),
 text.replace('dh_wood_default_heat', 'dh_wood_default_water'),
 text.replace('dh_wood_default_heat', 'dh_wood_solar_windows_heat'),
 text.replace('dh_wood_default_heat', 'ab_wood_default_heat'),
 text.replace('dh_wood_default_heat', 'dh_gshp_aahp_heat'),
 text.replace(/;[^;]*;[^;]*\\n/, ';1\\n'),
 [lines[0], lines[1] + ';0', ...lines.slice(2)].join('\\n'),
 text + '\\n',
 text.replace('430,7019231', '999999')
);
const rejected = mutants.map(text => { try { parseSource({ text, type: 'dh' }); return false } catch { return true } });
const ab = readFileSync(join(sourceDirectory, SOURCE_MANIFEST[1].file), 'utf8');
for (const bad of ['ab_wood_default_heat', 'ab_elecb_default_heat', 'ab_oil_aahp_heat']) {
try { parseSource({ text: ab.replace('ab_oil_default_heat', bad), type: 'ab' }); rejected.push(false); } catch { rejected.push(true); }
}
console.log(JSON.stringify(rejected));
`)
  expect(result.length).toBeGreaterThan(20)
  expect(result.every(Boolean)).toBe(true)
})
it('check-only validation rejects changed output and source bytes without rewriting', () => {
  expect(
    run(`
const expected = generateReference({ sourceDirectory });
let outputRejected = false;
try { checkGenerated({ generated: expected + 'stale', expected }); } catch { outputRejected = true; }
const temp = mkdtempSync(join(tmpdir(), 'renovation-reference-'));
let sourceRejected = false;
try {
for (const s of SOURCE_MANIFEST) copyFileSync(join(sourceDirectory, s.file), join(temp, s.file));
const target = join(temp, SOURCE_MANIFEST[0].file);
writeFileSync(target, readFileSync(target, 'utf8') + '\\n');
try { generateReference({ sourceDirectory: temp }); } catch { sourceRejected = true; }
} finally { rmSync(temp, { recursive: true, force: true }); }
console.log(JSON.stringify({ outputRejected, sourceRejected }));
`)
  ).toEqual({ outputRejected: true, sourceRejected: true })
})
