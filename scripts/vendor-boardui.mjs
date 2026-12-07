// Refresh the free MIT-licensed BoardUI sources used by the isolated V2 preview.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('apps/web/src/components/dashboard-v2/boardui');
const registry = 'https://www.boardui.com/r';
const seen = new Set();
const records = [];
async function install(name) {
  if (seen.has(name)) return;
  seen.add(name);
  const response = await fetch(`${registry}/${name}.json`);
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const item = await response.json();
  for (const dependency of item.registryDependencies ?? []) {
    if (!/^https?:/.test(dependency)) await install(dependency);
    else throw new Error(`Unexpected external registry dependency: ${dependency}`);
  }
  for (const file of item.files ?? []) {
    const relative = file.target ?? file.path;
    const destination = path.resolve(root, relative);
    if (!destination.startsWith(root + path.sep)) throw new Error(`Invalid source path: ${relative}`);
    let source = file.content;
    // Keep the library private to V2 instead of changing the application's aliases.
    source = source.replace(/(["'])@\/([^"']+)\1/g, (_, quote, imported) => {
      let local = path.relative(path.dirname(destination), path.resolve(root, imported)).replaceAll('\\', '/');
      if (!local.startsWith('.')) local = './' + local;
      return quote + local + quote;
    });
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, source);
  }
  records.push({ name, dependencies: item.dependencies ?? [], files: item.files?.map(file => file.target ?? file.path) ?? [] });
}
await mkdir(root, { recursive: true });
for (const item of ['globals', 'stat-cards', 'meter', 'command-palette', 'table', 'pagination', 'select', 'search-field', 'button', 'avatar', 'chip', 'drawer', 'tabs', 'skeleton', 'notification-center', 'breadcrumb']) await install(item);
const license = await fetch('https://raw.githubusercontent.com/BoardUI/boardui/main/LICENSE');
if (!license.ok) throw new Error('Could not download BoardUI license');
await writeFile(path.join(root, 'LICENSE'), await license.text());
await writeFile(path.join(root, 'registry-manifest.json'), JSON.stringify({ source: registry, retrieved: '2026-12-07', components: records }, null, 2) + '\n');
console.log(JSON.stringify({ components: records.map(record => record.name), dependencies: [...new Set(records.flatMap(record => record.dependencies))] }, null, 2));
