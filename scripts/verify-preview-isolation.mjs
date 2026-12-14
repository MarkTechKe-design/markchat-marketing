import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import ts from 'typescript';
// Offline only. No Wrangler invocation or Cloudflare credentials.
const path=process.argv[2] || 'wrangler.jsonc';
const mode=process.argv[3] || 'disabled';
const parsed=ts.parseConfigFileTextToJson(path,readFileSync(path,'utf8'));
assert.ok(!parsed.error,'Invalid Wrangler JSONC');
const cfg=parsed.config;
assert.ok(['disabled','independent'].includes(mode));
const prod=cfg.d1_databases?.find(x=>x.binding==='MARKCHAT_RATE_DB');
assert.match(prod?.database_id||'',/^[a-f0-9-]{36}$/);
assert.ok(cfg.previews && typeof cfg.previews==='object');
const preview=cfg.previews.d1_databases||[];
assert.ok(!preview.some(x=>x.database_id===prod.database_id||x.database_name===prod.database_name),'Shared production D1 forbidden');
const vars=cfg.previews.vars||{};
for(const key of Object.keys(vars))assert.ok(['CMS_API_BASE_URL','CONTROL_PLANE_API_URL'].includes(key),'Unexpected preview variable: '+key);
if(mode==='disabled'){
 assert.equal(preview.length,0);
 for(const key of ['CMS_API_BASE_URL','CONTROL_PLANE_API_URL'])assert.equal(vars[key],'https://disabled-preview.invalid');
}else{
 assert.equal(preview.length,1);
 assert.equal(preview[0].binding,'MARKCHAT_RATE_DB');
 assert.match(preview[0].database_id,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
 assert.notEqual(preview[0].database_id,'00000000-0000-4000-8000-000000000001');
 assert.equal(preview[0].database_name,'markchat-rate-db-preview');
 // Production CMS lead persistence is intentionally unavailable in Preview.
 assert.equal(vars.CMS_API_BASE_URL,'https://disabled-preview.invalid');
 assert.equal(vars.CONTROL_PLANE_API_URL,'https://disabled-preview.invalid');
}
console.log('PASS: local configuration preview D1 isolation ('+mode+'); dashboard settings remain separately gated');
