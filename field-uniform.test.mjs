import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { fieldLayers, fieldPieces, presets, visibleLayers } from "./field-uniform.js";
import { readStudio } from "./garment.js";

test("Removing outer layers reveals the equipped PT shirt and shorts", () => {
  const equipped = [...presets.winter];
  assert.deepEqual(visibleLayers(equipped).filter(id => id.includes("shirt") || id.includes("shorts")), []);
  assert.ok(visibleLayers(equipped.filter(id => id !== "pt-jacket")).includes("pt-long"));
  assert.deepEqual(visibleLayers(equipped.filter(id => !["pt-jacket","pt-long","pt-pants"].includes(id))),
    ["pt-shirt","pt-shorts","pt-cap","pt-sock","pt-shoe"]);
  assert.deepEqual(equipped, presets.winter);
});
test("OCP offers five pieces and preserves the blouse under the optional fleece", () => {
  assert.equal(Object.keys(fieldPieces).filter(id => id.startsWith("ocp-")).length, 5);
  const layered = [...presets.ocp,"ocp-fleece"];
  assert.deepEqual(visibleLayers(layered), ["ocp-pants","ocp-boot","ocp-cap","ocp-fleece"]);
  assert.deepEqual(visibleLayers(layered.slice(0,-1)), presets.ocp);
  assert.deepEqual(fieldLayers("ocp", ["pt-sock","ocp-cap","ocp-cap","unknown"]), ["ocp-cap"]);
  assert.deepEqual(fieldLayers("pt", []), []);
});
test("Every field layer decodes as a separately textured Tripo mesh", async () => {
  for (const id of Object.keys(fieldPieces)) {
    const bytes=await readFile(new URL("./public/studio/"+id+".glb", import.meta.url));
    const mesh=await readStudio(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
    assert.ok(mesh.image.size>0 && mesh.index.length>0,id);
    assert.ok(mesh.position.every(Number.isFinite),id);
    assert.equal(mesh.position.length/3,mesh.uv.length/2,id);
    assert.ok(mesh.index.every(index=>index<mesh.position.length/3),id);
    const record=JSON.parse(await readFile(new URL("./references/field/"+id+"-task.json",import.meta.url)));
    assert.equal(record.reference,id+".png");
    assert.match(record.task_id,/^[\da-f-]{36}$/);
  }
});

test("Reflective belt closes at the waist and crosses from wearer-right shoulder to left hip with the jacket", async () => {
  const { reflectiveBelt } = await import("./pt-belt.js");
  const { fitMesh } = await import("./garment.js");
  for (const [id, diagonal] of [["pt-shirt", false], ["pt-jacket", true]]) {
    const data = await readFile(new URL("./public/studio/" + id + ".glb", import.meta.url));
    const source = await readStudio(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
    const [, size, center] = fieldPieces[id];
    const { position, buckle } = reflectiveBelt(fitMesh(source, [-90, size, center]), false, diagonal);
    assert.ok(position.every(Number.isFinite));
    let high = 0, low = 0;
    for (let i = 1; i < position.length; i += 3) {
      if (position[i] > position[high+1]) high = i-1;
      if (position[i] < position[low+1]) low = i-1;
    }
    if (diagonal) {
      assert.ok(position[high] < 0 && position[low] > 0);
      assert.ok(position[high+1]-position[low+1] > 420);
    } else assert.equal(position[high+1]-position[low+1], 46);
    const inside=position.length/2;
    for (const offset of [0,inside]) for (let i=0;i<15;i++)
      assert.ok(Math.abs(position[offset+i]-position[offset+inside-15+i])<0.001);
    assert.ok(Math.abs(Math.hypot(...position.slice(0,3).map((v,j)=>v-position[inside+j]))-2.8)<.001);
    assert.ok(buckle.index.length && buckle.position.every(Number.isFinite));
  }
});

// A flat sleeve gives exact reference lengths independent of camera or mannequin scale.
test("OCP patches use the pocket datum and physical dimensions on both fits", async () => {
  const {sleevePatch}=await import("./sleeve-patch.js");
  const blouse={position:Float32Array.from([-220,1000,-200,-220,1550,-200,-220,1550,200,-220,1000,200,220,1000,-200,220,1550,-200,220,1550,200,220,1000,200]),index:Uint32Array.from([0,1,2,0,2,3,4,5,6,4,6,7])};
  for(const female of [false,true]){
    const sy=female?.968:1;
    const art={w:2,h:2,x0:0,x1:2,y0:0,y1:2,spans:[[0,2,0],[0,2,1]]};
    for(const [mask,width,height] of [[null,76.2,50.8],[art,63.5,95.25]]){
      const m=sleevePatch(blouse,female,"fixture",null,width,height,mask);
      const hull=[[],[],[]];
      for(let i=0;i<m.position.length;i+=3){
        const [x,y,z]=m.position.subarray(i,i+3), a=mask?0:-4*Math.PI/180;
        const u=z+14*(female?.95:1), v=y-1331*sy;
        hull[0].push(x);hull[1].push(-Math.sin(a)*u+Math.cos(a)*v+1331*sy);
        hull[2].push(Math.cos(a)*u+Math.sin(a)*v);
      }
      const extent=j=>Math.max(...hull[j])-Math.min(...hull[j]);
      assert.ok(Math.abs(extent(2)-width)<.001 && Math.abs(extent(1)-height)<.001);
      const referenceY=mask?(Math.max(...hull[1])+Math.min(...hull[1]))/2:Math.max(...hull[1]);
      assert.ok(Math.abs(referenceY-(mask?1296:1331)*sy)<.001);
      assert.ok(mask?Math.min(...hull[0])>220:Math.max(...hull[0])< -220);
    }
  }
});

test("OCP badge choices inherit the profile and preserve an explicit removal", async () => {
  const {equippedOcp}=await import("./ocp-accessories.js");
  const profile={qualifications:{skill:"combatinfantryman"},ocpExtras:["airassault","combatmedical","sapper","ranger"]};
  assert.deepEqual(equippedOcp(profile),{pocket:[],badges:["combatinfantryman","airassault"],tabs:["ranger","sapper"]});
  assert.deepEqual(equippedOcp({...profile,ocpExcluded:"combatinfantryman"}).badges,["combatmedical","airassault"]);
});

test("Pocket ID badges resolve independently of selection order and enforce level and capacity limits", async () => {
  const {pocketLayout,setOcpDevice,equippedOcp}=await import("./ocp-accessories.js");
  const state={qualifications:{},ocpExtras:[]};
  for(const id of ["instructor","senior-instructor","drill","gunner"])setOcpDevice(state,id,true);
  assert.deepEqual(equippedOcp(state).pocket,["drill","instructor"]);
  setOcpDevice(state,"drill",false);
  setOcpDevice(state,"gunner",true);
  assert.deepEqual(pocketLayout(state.ocpExtras).map(({id,side})=>[id,side]),[["gunner","left"],["instructor","right"]]);
  setOcpDevice(state,"gunner",false);
  assert.equal(pocketLayout(state.ocpExtras)[0].side,"left");
});
