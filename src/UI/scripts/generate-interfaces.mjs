// Generates the TypeScript types of the published artifacts from the JSON Schemas in <repo>/schema (ADR-0033) into
// src/app/interfaces/generated/artifacts.ts. The hand-written interfaces in src/app/interfaces are checked against
// them at compile time (src/app/interfaces/contract.ts).
//
//   npm run schema:types     rewrite the generated file
//   npm run schema:check     fail when it is stale, then type-check the contract (also run by build-test.sh)
//
// Handles the subset of JSON Schema the artifact schemas use: $ref to #/$defs, type, enum, const, properties,
// required, additionalProperties, propertyNames, items, prefixItems, minItems/maxItems and anyOf. Anything else stops
// the script, so a schema never says more than the types do.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

const ui = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schemaDir = resolve(ui, '..', '..', 'schema');
const target = join(ui, 'src', 'app', 'interfaces', 'generated', 'artifacts.ts');
const check = process.argv.includes('--check');

const KNOWN = new Set([
  '$schema',
  '$ref',
  '$defs',
  'title',
  'description',
  'type',
  'enum',
  'const',
  'properties',
  'required',
  'additionalProperties',
  'propertyNames',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'anyOf',
  // Assertions on values that a type cannot express; the .NET tests validate them.
  'pattern',
  'minimum',
  'maximum',
  'format',
]);

/** Every definition of every schema file, once; the same name must mean the same schema in every file. */
const defs = new Map();
const roots = [];
for (const file of readdirSync(schemaDir)
  .filter((f) => f.endsWith('.schema.json'))
  .sort()) {
  const document = JSON.parse(readFileSync(join(schemaDir, file), 'utf8'));
  for (const [name, schema] of Object.entries(document.$defs ?? {})) {
    const seen = defs.get(name);
    if (seen && JSON.stringify(seen.schema) !== JSON.stringify(schema)) {
      throw new Error(`${name} differs between ${seen.file} and ${file}`);
    }
    defs.set(name, seen ?? { schema, file });
  }
  roots.push({ file, title: document.title, name: refName(document.$ref) });
}

function refName(ref) {
  if (!ref?.startsWith('#/$defs/')) throw new Error(`Unsupported $ref ${ref}`);
  return ref.slice('#/$defs/'.length);
}

function literal(value) {
  return typeof value === 'string'
    ? `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
    : JSON.stringify(value);
}

/** Parentheses for a union, or a readonly array or tuple, as the element of `T[]` or an optional tuple element. */
function wrap(type) {
  return /[|&]/.test(type) || type.startsWith('readonly ') ? `(${type})` : type;
}

function comment(text, indent = '') {
  if (!text) return '';
  const words = text.replace(/\*\//g, '* /').split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line && indent.length + 3 + line.length + 1 + word.length > 118) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  lines.push(line);
  return lines.length === 1
    ? `${indent}/** ${lines[0]} */\n`
    : `${indent}/**\n${lines.map((l) => `${indent} * ${l}`).join('\n')}\n${indent} */\n`;
}

function isEnum(schema) {
  return schema.$ref ? isEnum(defs.get(refName(schema.$ref)).schema) : Array.isArray(schema.enum);
}

function type(schema, indent) {
  if (schema === true) return 'unknown';
  if (schema === false) return 'never';
  for (const key of Object.keys(schema)) {
    if (!KNOWN.has(key))
      throw new Error(`Unsupported keyword ${key} in ${JSON.stringify(schema).slice(0, 200)}`);
  }
  if (schema.$ref) return refName(schema.$ref);
  if (schema.const !== undefined) return literal(schema.const);
  if (schema.enum) return schema.enum.map(literal).join(' | ');
  if (schema.anyOf) return schema.anyOf.map((s) => type(s, indent)).join(' | ');
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.length > 1) return types.map((t) => type({ ...schema, type: t }, indent)).join(' | ');
  switch (types[0]) {
    case 'string':
      return 'string';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'null':
      return 'null';
    case 'array':
      return arrayType(schema, indent);
    case 'object':
      return objectType(schema, indent);
    default:
      throw new Error(`Unsupported type in ${JSON.stringify(schema).slice(0, 200)}`);
  }
}

function arrayType(schema, indent) {
  const min = schema.minItems ?? 0;
  if (schema.prefixItems) {
    const items = schema.prefixItems.map((s, i) =>
      i < min ? type(s, indent) : `${wrap(type(s, indent))}?`,
    );
    const rest = schema.items === false ? [] : [`...${wrap(type(schema.items ?? true, indent))}[]`];
    return `readonly [${[...items, ...rest].join(', ')}]`;
  }
  const item = type(schema.items ?? true, indent);
  if (schema.maxItems !== undefined && schema.maxItems === min) {
    return `readonly [${Array.from({ length: min }, () => item).join(', ')}]`;
  }
  return `readonly ${wrap(item)}[]`;
}

function members(schema, indent) {
  const required = new Set(schema.required ?? []);
  const inner = `${indent}  `;
  let body = '';
  for (const [name, member] of Object.entries(schema.properties ?? {})) {
    const key = /^[A-Za-z_$][\w$]*$/.test(name) ? name : literal(name);
    body += comment(member.description, inner);
    body += `${inner}readonly ${key}${required.has(name) ? '' : '?'}: ${type(member, inner)};\n`;
  }
  if (schema.additionalProperties && schema.additionalProperties !== false) {
    body += `${inner}readonly [key: string]: ${type(schema.additionalProperties, inner)};\n`;
  }
  return `{\n${body}${indent}}`;
}

function objectType(schema, indent) {
  if (schema.properties) return members(schema, indent);
  const value = type(schema.additionalProperties ?? true, indent);
  if (schema.propertyNames && isEnum(schema.propertyNames)) {
    return `Readonly<Partial<Record<${type(schema.propertyNames, indent)}, ${value}>>>`;
  }
  return `Readonly<Record<string, ${value}>>`;
}

let out = `/**
 * The published artifacts' types, generated from the JSON Schemas in schema/ (ADR-0033) by scripts/generate-interfaces.mjs.
 * Do not edit: change Locatrix.Domain, run \`dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema\` from
 * the repository root, then \`npm run schema:types\`. interfaces/contract.ts checks the hand-written interfaces against
 * these types.
 *
 * Roots: ${roots.map((r) => `${r.name} (${r.file})`).join(', ')}.
 */
`;
for (const [name, { schema }] of [...defs].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
  out += '\n' + comment(schema.description);
  out +=
    schema.type === 'object' && schema.properties
      ? `export interface ${name} ${members(schema, '')}\n`
      : `export type ${name} = ${type(schema, '')};\n`;
}

const config = (await prettier.resolveConfig(target)) ?? {};
const formatted = await prettier.format(out, { ...config, filepath: target });
const shown = relative(ui, target);
if (check) {
  if (!existsSync(target) || readFileSync(target, 'utf8') !== formatted) {
    console.error(
      `${shown} is stale: run \`npm run schema:types\` (after \`dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema\`).`,
    );
    process.exit(1);
  }
  console.log(`${shown} matches the schemas in schema/.`);
} else {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, formatted);
  console.log(`Wrote ${shown} (${defs.size} types from ${roots.length} schemas).`);
}
