// Auditoría real del catálogo multifuente: descarga las dos fuentes, compara,
// fusiona y simula fallos. Escribe el resultado en audit/catalogo.json.
//   npm run audit:catalog
import { build } from 'esbuild'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = mkdtempSync(join(tmpdir(), 'nuum-audit-'))
const out = join(dir, 'audit.mjs')
await build({ entryPoints: [join(root, 'scripts/audit-catalog.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
const A = await import(pathToFileURL(out).href)
rmSync(dir, { recursive: true, force: true })

const result = { fecha: new Date().toISOString(), auditoria: await A.audit(), fallos: await A.failures() }
mkdirSync(join(root, 'audit'), { recursive: true })
writeFileSync(join(root, 'audit/catalogo.json'), JSON.stringify(result, null, 2))
const m = result.auditoria.math
console.log(JSON.stringify({ ofd: result.auditoria.ofdNorm, spoolman: result.auditoria.spNorm, unificado: result.auditoria.merged, cuadra: m.expected === m.got && m.linesExpected === m.linesGot && m.brandsExpected === m.brandsGot }, null, 2))
for (const f of result.fallos) console.log(`${f.caso}: ${f.estado} · ${f.marcas} marcas · ${f.colores} colores`)
