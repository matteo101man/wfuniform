import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import { joinIndex } from "./award-library.js";
import { awards, ribbonPath } from "./hardware.js";
import { ribbonBars } from "./oak-clusters.js";
import { rackEntries } from "./award-registry.js";
const rows = JSON.parse(readFileSync(new URL("./public/award-index.json",import.meta.url)));
const catalog = joinIndex(rows);
const find = uid => catalog.find(i=>i.uid===uid);

test("Data-only import keeps original award identities and separate wear locations",()=>{
  assert.equal(rows.filter(i=>i.archive).length,940);
  assert.equal(new Set(rows.map(i=>i.uid)).size,rows.length);
  for (const uid of [5,72,81,187]) assert.equal(rackEntries.has(find(uid).id),false);
  assert.equal(find(5).id,null);
  assert.equal(find(187).id,null);
  assert.equal(find(72).kind,"Qualification badge");
  assert.equal(find(50).id,"armyaviator");
  assert.ok(find(107).search.includes("gwotem"));
  assert.ok(find(108).search.includes("gwotsm"));
  assert.ok(find(104).search.includes("dssm"));
});

test("Existing and imported ribbons share the Army sequence regardless of add order",()=>{
  const ids=[48,112,43,154,128,38,109].map(uid=>find(uid).id);
  const expected=[154,38,43,128,112,109,48].map(uid=>find(uid).id);
  assert.deepEqual(ribbonBars(ids,{}).map(i=>i.id),expected);
  assert.deepEqual([38,37,41,128,48,44,88,154,126].map(uid=>find(uid).id),[0,1,2,3,4,5,6,7,8]);
});
test("Each wearable item has local art and each independent image has a rights record",()=>{
  for(const item of catalog) {
    if(item.id!=null)assert.ok(item.image,item.name);
    if(!item.image)continue;
    assert.ok(existsSync(new URL("./public/"+item.image,import.meta.url)),item.image);
    assert.ok(item.artSource,item.name);
    assert.ok(["CC0","Public domain"].includes(item.artLicense),item.name);
    if(item.kind==="Ribbon" && item.id!=null)assert.equal(ribbonPath(awards[item.id]),item.image);
  }
});


test("Category search keeps service awards separate and preserves shared decorations",()=>{
  assert.deepEqual(find(28).categories,["Air Force"]);
  assert.deepEqual(find(136).categories,["Navy"]);
  assert.deepEqual(find(140).categories,["Navy","Marine Corps"]);
  assert.deepEqual(find(187).categories,["State and territorial"]);
  assert.deepEqual(find(128).categories,["Joint and shared"]);
  assert.deepEqual(find(19).categories,["Foreign and international"]);
  assert.ok(catalog.every(item=>item.categories.length && item.categories.every(Boolean)));
});

test("ARCAM uses the imported rack ID for subsequent awards",()=>{
  const id=find(45).id;
  assert.deepEqual(ribbonBars([id],{[id]:2}),[{id,total:2,metals:["bronze"]}]);
  assert.deepEqual(ribbonBars([id],{[id]:6}),[{id,total:6,metals:["silver"]}]);
});
