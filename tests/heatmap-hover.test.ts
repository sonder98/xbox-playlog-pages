import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('heatmap pointer hover is limited to hover-capable fine pointers and light dates do not brighten',()=>{
 const common=readFileSync('src/styles/03-achievement-views.css','utf8');
 const light=readFileSync('src/styles/07-theme-and-foil.css','utf8');
 assert.match(common,/@media \(hover:hover\) and \(pointer:fine\)\s*\{\s*\.ah-preview-cell:hover\s*\{filter:brightness\(1\.22\);\}\s*\}/);
 assert.match(common,/@media \(hover:hover\) and \(pointer:fine\)\s*\{\s*\.ah-cell:hover:not\(:disabled\)/);
 assert.match(light,/:root\[data-theme="light"\] \.ah-preview-cell:hover\s*\{filter:none;/);
 assert.match(light,/:root\[data-theme="light"\] \.ah-preview-cell:focus-visible\s*\{outline:2px solid var\(--accent\)/);
 assert.match(common,/\.ah-month-calendar \.ah-cell\.is-selected::after/);
});
