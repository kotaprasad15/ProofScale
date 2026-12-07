import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webRequire = createRequire(path.join(root, 'apps/web/package.json'));
const compilerPath = webRequire.resolve('@tailwindcss/node');
const compilerRequire = createRequire(compilerPath);
const { compile } = await import(pathToFileURL(compilerPath).href);
const postcss = webRequire('postcss');
const nested = webRequire('postcss-nested');
const directory = path.join(root, 'apps/web/src/components/dashboard-v2');

async function sources(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const files = await Promise.all(entries.map(async entry => entry.isDirectory()
    ? sources(path.join(folder, entry.name))
    : /\.[jt]sx?$/.test(entry.name) ? [await readFile(path.join(folder, entry.name), 'utf8')] : []));
  return files.flat();
}

export async function buildBoardUiStyles() {
  const globalFile = path.join(directory, 'boardui/styles/globals.css');
  const input = (await readFile(globalFile, 'utf8')).replace('@import "tailwindcss";',
    `@import "${compilerRequire.resolve('tailwindcss/theme.css').replaceAll('\\', '/')}";\n@import "${compilerRequire.resolve('tailwindcss/utilities.css').replaceAll('\\', '/')}";`);
  const compiler = await compile(input, { base: path.dirname(globalFile), onDependency() {} });
  const candidates = [...new Set((await sources(directory)).join('\n').split(/[\s"'`<>={}]+/).filter(Boolean))];
  const compiled = compiler.build(candidates);
  const flattened = await postcss([nested]).process(compiled, { from: undefined });
  const ast = flattened.root;
  // Unlayer and scope every rule. No Tailwind 4 reset or token can reach V1.
  ast.walkAtRules('layer', rule => rule.nodes ? rule.replaceWith(...rule.nodes) : rule.remove());
  ast.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/.test(rule.parent.name)) return;
    rule.selectors = rule.selectors.map(selector => {
      if (/:root|:host/.test(selector)) return selector.replace(/:root|:host/g, '.dashboard-v2');
      if (/^(?:html|body)(?:\b|\.)/.test(selector)) return selector.replace(/^(?:html|body)(\.dark)?/, (_, dark) => dark ? '.dark .dashboard-v2' : '.dashboard-v2');
      if (selector === '.dark') return '.dark .dashboard-v2';
      if (selector.startsWith('.dark ')) return '.dark .dashboard-v2 ' + selector.slice(6);
      return '.dashboard-v2 ' + selector;
    });
  });
  ast.walkComments(comment => comment.remove());
  await writeFile(path.join(directory, 'boardui.generated.css'), ast.toString());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildBoardUiStyles();
