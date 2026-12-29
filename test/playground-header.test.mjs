import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('both workspaces share a stable logo and navigation without redundant page labels', async () => {
 const [building, materials] = await Promise.all(['building-playground.html','material-gallery.html'].map(name=>readFile(new URL('../examples/'+name,import.meta.url),'utf8')));
 const header=html=>html.match(/<header class="app-header">.*?<\/header>/s)[0];
 const identity=html=>header(html).match(/<div class="identity">.*?<\/div>/s)[0];
 const nav=html=>header(html).match(/<nav class="app-nav".*?<\/nav>/s)[0];
 assert.doesNotMatch(identity(building),/<h1/);
 assert.doesNotMatch(identity(materials),/<h1/);
 assert.equal(identity(building),identity(materials));
 assert.equal(nav(building).replace(' aria-current="page"',''),nav(materials).replace(' aria-current="page"',''));
 assert.match(nav(building),/<a href="\/" aria-current="page">Building<\/a>/);
 assert.match(nav(materials),/<a href="\/materials" aria-current="page">Material generator<\/a>/);
 assert.match(building,/<h1 class="sr-only">Building playground<\/h1>/);
 assert.match(materials,/<h1 class="sr-only">Material generator<\/h1>/);
});
