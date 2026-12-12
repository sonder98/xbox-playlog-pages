import {readAppCss} from './read-app-css.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('Nintendo detail primary metrics match Xbox typography and vertical rhythm',()=>{
 const css=readAppCss();
 const heatmap=readFileSync('src/components/nintendo-monthly-heatmap.css','utf8');
 const xboxSummary=css.match(/\.game-detail \.detail-summary\s*\{([^}]+)\}/)?.[1]||'';
 const nintendoMeta=[...css.matchAll(/\.nintendo-detail-meta\s*\{([^}]+)\}/g)].map(match=>match[1]).join(' ');
 assert.match(xboxSummary,/margin:20px 0 28px/);
 assert.match(xboxSummary,/font-size:17px/);
 assert.match(nintendoMeta,/font-size:17px/);
 assert.match(nintendoMeta,/font-weight:600/);
 assert.match(nintendoMeta,/min-height:36px/);
 assert.match(nintendoMeta,/margin-top:20px/);
 assert.match(css,/\.nintendo-archive-date strong\{[^}]*font-size:17px/);
 assert.match(css,/\.nintendo-archive-stat>strong\{[^}]*font-size:17px/);
 assert.match(heatmap,/\.nintendo-month-summary-item strong\{[^}]*font-size:14px/);
 assert.match(heatmap,/\.nintendo-month-navigation\{[^}]*grid-template-columns:36px minmax\(0,1fr\) 36px/);
 assert.match(css,/@media\(max-width:700px\)\{\s*\.nintendo-detail-meta\{margin-top:16px;gap:13px;font-size:13px;\}/);
 assert.match(css,/@media\(max-width:700px\)\{[\s\S]*?\.nintendo-detail-progress\{margin-top:8px;\}/);
 assert.match(css,/@media\(max-width:370px\)\{\s*\.nintendo-detail-meta\{gap:8px;font-size:11px;\}/);
 assert.match(heatmap,/\.nintendo-monthly-heatmap\{\s*margin-top:14px/);
 assert.match(heatmap,/\.nintendo-monthly-heatmap\{margin-top:10px;padding:14px 12px\}/);
});

test('GameTime is the only displayed application brand',()=>{
 const files=[
  'index.html','public/manifest.webmanifest','src/main.tsx','src/dashboard.tsx',
  'src/components/mythic-showcase.tsx','src/components/mythic-wall.tsx',
  'src/components/mythic-particle-lab.tsx','nintendo-preview.html',
  'src/nintendo-preview.tsx','public/catalog-export.html'
 ];
 const visible=files.map(path=>readFileSync(path,'utf8')).join('\n');
 assert.doesNotMatch(visible,/XBOX Playlog|XBOX PLAYLOG|GAMETIME/);
 assert.ok(visible.includes('GameTime'));
});
