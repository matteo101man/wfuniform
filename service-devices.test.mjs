import assert from "node:assert/strict";
import { createServer } from "vite";
import { webkit } from "playwright";

// Offline module fixture. Decode the packaged artwork, bind it to the real meshes,
// and verify draw selection without interacting with the app UI or a user session.
const server = await createServer({
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
  plugins: [
    {
      name: "service-device-fixture",
      configureServer(s) {
        s.middlewares.use("/fixture", (_, res) => {
          res.setHeader("Content-Type", "text/html");
          res.end("<html><head><base href='/'></head><body></body></html>");
        });
      },
    },
  ],
});
let browser;
try {
  await server.listen();
  browser = await webkit.launch();
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0] + "fixture");
  const result = await page.evaluate(async () => {
    const {
      grades,
      normalizeServiceDevices,
      permitsShoulderDUI,
      buildServiceDevices,
      enlistedGrade,
    } = await import("/service-devices.js");
    const { ensemble, profiles } = await import("/uniform.js");
    function check(value, message) {
      if (!value) throw Error(message);
    }
    const manifest = await (await fetch("./devices/sources.json")).json();
    await Promise.all(
      manifest.map(async (rec) => {
        const img = new Image();
        img.src = "./devices/" + rec.file;
        await img.decode();
        check(img.naturalWidth > 4, rec.file);
      })
    );
    const normalized = normalizeServiceDevices({
      grade: "bogus",
      branch: "bad",
    });
    check(
      normalized.grade === "sgt" && normalized.branch === "Infantry",
      "malformed saved profile"
    );
    check(
      !permitsShoulderDUI({ grade: "o8" }) &&
        !permitsShoulderDUI({ grade: "sma" }) &&
        permitsShoulderDUI({ grade: "o4" }),
      "shoulder DUI"
    );
    const {insigniaPicker,insigniaMeshes,profileCrest} = await import("/insignia.js");
    const {mosBranch} = await import("/profile.js");
    let branch=mosBranch("25B"), selected, mode;
    document.body.innerHTML='<details id="heraldry"><select id="heraldType"><option>RDI</option></select><input id="unitSearch"><select id="unitResults"></select><span id="heraldStatus"></span><details id="unitDirectory"></details><ul id="directoryLinks"></ul><span id="directoryCount"></span><span id="sizeNote"></span><a id="unitSource"></a></details>';
    const receive=(items,preference)=>{selected=items;mode=preference;};
    const picker=await insigniaPicker(receive,[],{
      getBranch:()=>branch, unitId:3611, unitSlots:["SSI","DUI"]
    });
    check(selected.find(i=>i.slot==="SSI")?.record.id==="tioh-6377", "1st Infantry Division sleeve patch");
    check(selected.find(i=>i.slot==="DUI")?.record.id==="tioh-6379", "1st Infantry Division shoulder crests");
    const {fieldMesh} = await import("/field-uniform.js");
    const {ocpDevices} = await import("/ocp-devices.js");
    const ocp=await Promise.all(["ocp-coat","ocp-cap"].map(id=>fieldMesh(id,false)));
    const insignia=await ocpDevices(ocp,false,{surname:"GARZA",grade:"o2",ssi:selected.find(i=>i.slot==="SSI")});
    check(insignia.filter(m=>m.file==="ocp-grade-o2").length===2,"OCP chest and patrol cap grade");
    check(insignia.filter(m=>m.file==="ocp-name-GARZA").length===2,"OCP chest and rear cap surname");
    for(const id of ["ocp-us-tape","ocp-ssi-tioh-6377","ocp-undershirt-knit","ocp-reverse-flag"])
      check(insignia.some(m=>m.file===id && m.position.length && m.position.every(Number.isFinite)),id);
    const withExtras=await ocpDevices(ocp,false,{deployment:selected.find(i=>i.slot==="SSI"),tabs:["ranger","sapper"],badges:["combatinfantryman","airassault"]});
    for(const id of ["ocp-deployment-tioh-6377","ocp-tab-ranger","ocp-tab-sapper","ocp-badge-combatinfantryman","ocp-badge-airassault"])
      check(withExtras.some(m=>m.file===id && m.index.length>0 && m.position.every(Number.isFinite)),id);
    const {depthAt}=await import("/garment.js");
    const chestBadge=withExtras.find(m=>m.file==="ocp-badge-combatinfantryman");
    function frontVertexAt(mesh,u,v){
      let best=Infinity,vertex=-1;
      for(let i=0;i<mesh.uv.length;i+=2){
        const dist=(mesh.uv[i]-u)**2+(mesh.uv[i+1]-v)**2;
        if(dist<best){best=dist;vertex=i/2;}
      }
      return mesh.position.slice(3*vertex,3*vertex+3);
    }
    for(const [u,under] of [[.12,true],[.85,false]]){
      const [x,y,z]=frontVertexAt(chestBadge,u,.35);
      const shell=depthAt(ocp[0],x,y);
      check(under?z<shell-1:z>shell,"Upper badge is behind the collar and above exposed chest cloth");
    }
    const deploy=withExtras.find(m=>m.file==="ocp-deployment-tioh-6377");
    const rightFlag=withExtras.find(m=>m.file==="ocp-reverse-flag");
    const vertical=m=>Array.from(m.position).filter((_,i)=>i%3===1);
    check(deploy.position[0]<0 && Math.max(...vertical(deploy))<Math.min(...vertical(rightFlag)),"Deployment SSI below flag");
    const bare=await ocpDevices(ocp,false,{surname:"LEE",grade:"pv1"});
    check(!bare.some(m=>m.file.startsWith("ocp-grade") || m.file.startsWith("ocp-ssi") || m.file.includes("GARZA")),"No inherited rank or assignment");
    const signal=selected.find(item=>item.slot==="RDI");
    check(signal?.record.id===profileCrest("Signal") && mode==="profile","MOS picks Signal RDI");
    branch="Infantry";await picker.applyProfile();check(selected.length===2 && selected.every(i=>i.slot!=="RDI"),"changing branch preserves assigned unit devices");
    branch="Signal";await picker.applyProfile();
    const field=document.querySelector("#unitResults");field.value="";await field.onchange();
    await picker.applyProfile();check(!selected.some(i=>i.slot==="RDI") && mode==="manual","explicit None survives branch sync");
    field.value="@profile";await field.onchange();check(selected.find(i=>i.slot==="RDI")?.record.id===signal.record.id,"restore profile crest");
    await insigniaPicker(receive,["tioh-15356"],{getBranch:()=>branch});
    check(selected[0]?.record.id==="tioh-15356" && mode==="manual","legacy manual selection survives");
    let cases = 0;
    for (const variant of ["MA", "FA", "MB", "FB"]) {
      const parts = await ensemble(variant);
      const options = {
        marks: profiles[variant].marks,
        serviceCapCleared: true,
      };
      if (variant==="MA" || variant==="MB") {
        const marks=profiles[variant].marks;
        const [crest]=insigniaMeshes(signal.record,signal.art,parts.Coat,variant,marks);
        let low=Infinity,xmin=Infinity,xmax=-Infinity;
        for(let i=0;i<crest.position.length;i+=3){
          xmin=Math.min(xmin,crest.position[i]);xmax=Math.max(xmax,crest.position[i]);low=Math.min(low,crest.position[i+1]);
        }
        check(Math.abs(low-marks[1][1]-(variant==="MA"?3.175:6.35))<.001,"RDI clearance");
        check(Math.abs((xmin+xmax-marks[3][0]-marks[4][0])/2)<.001,"RDI centered on flap");
      }
      if (variant.endsWith("A")) {
        for (const ribbonCount of [3, 4]) {
          const items = await buildServiceDevices(parts, variant, "Uncovered",
            { grade: "o2", branch: "Signal" },
            { ...options, ribbonCount, qualifications: {skill: "airassault"} });
          const badge = items.find(item => item.key === "badge_airassaultbadge").mesh;
          const pos = badge.position;
          let bottom = Infinity;
          for (let i = 1; i < pos.length; i += 3) bottom = Math.min(bottom, pos[i]);
          const rackTop = options.marks[0][1] + 3.175 + Math.ceil(ribbonCount/3)*9.525;
          check(Math.abs(bottom - rackTop - 6.35) < .001, variant + " Air Assault gap");
          // Sample triangle interiors separately from the mount calculation.
          const stride = 3*Math.max(1,Math.floor(badge.index.length/90));
          for (let j = 0; j < badge.index.length; j += stride) {
            const center = [0,0,0];
            for (const vertex of badge.index.subarray(j,j+3)) {
              for (let d=0; d<3; d++) center[d] += pos[3*vertex+d]/3;
            }
            const [x,y,z] = center, fabric = depthAt(parts.Coat,x,y);
            check(fabric !== null && z-fabric >= .699, variant + " Air Assault intersects coat");
          }
        }
      }
      const savedQualifications = {service:2, overseas:1, braid:true, level:"Expert", clasp:"rifle"};
      for (const grade of ["sgt","w1","o1","sgt"]) {
        const draws = await buildServiceDevices(parts,variant,"Uncovered",{grade,branch:"Infantry"},
          {...options,qualifications:savedQualifications});
        const has = key => draws.some(d=>d.key===key);
        const coat = variant.endsWith("A");
        check(has("badge_marksmanship-expert-badge")===(coat && enlistedGrade(grade)),"qualification by grade");
        check(has("clasp_rifle")===(coat && enlistedGrade(grade)),"clasp by grade");
        check(has("service-stripes")===(coat && enlistedGrade(grade)),"service stripes by grade");
        check(has("officer-braid")===(coat && !enlistedGrade(grade)),"braid by grade");
        check(has("overseas-bars")===coat,"overseas bars retained");
      }
      for (const grade of Object.keys(grades)) {
        const config = { grade, branch: "Infantry" };
        const draws = await buildServiceDevices(
          parts,
          variant,
          "Garrison cap",
          config,
          options
        );
        for (const d of draws) {
          check(
            d.mesh.index?.length > 0 && d.mesh.position.every(Number.isFinite),
            variant + " " + grade + " mesh"
          );
        }
        const enlisted = enlistedGrade(grade);
        const cap = draws.filter((d) => d.part === "Garrison cap");
        check(
          grade === "sma"
            ? cap.length > 0 && cap.every((d) => d.key === "sma-device")
            : cap.length === (grade.startsWith("w") ? 2 : !enlisted ? 1 : 0),
          variant + " " + grade + " cap"
        );
        if (!enlisted) {
          const f = parts["Garrison cap"].curtainDatum.frame;
          for (const d of cap) {
            check(
              d.material && !d.image,
              "Solid cap rank uses a surface material"
            );
            let lo = Infinity,
              hi = -Infinity;
            for (let i = 0; i < d.mesh.position.length; i += 3) {
              const p = d.mesh.position,
                depth =
                  -p[i + 2] * f.normal[0] +
                  p[i + 1] * f.normal[1] +
                  p[i] * f.normal[2];
              lo = Math.min(lo, depth);
              hi = Math.max(hi, depth);
            }
            check(hi - lo > 0.075, "Rank must have modeled thickness");
          }
        }
        if (variant.endsWith("A")) {
          const pins = draws.filter(
            (d) => d.part === "Coat" && d.key !== "sleeve-" + grade
          );
          check(
            pins.length > 0 && pins.every((d) => d.material && !d.image),
            "Coat pins must have solid geometry"
          );
          if (!enlisted) {
            const pair = pins.filter((d) => d.key === "metal-" + grade);
            check(
              pair.length === 2 * (grade.startsWith("w") ? 2 : 1),
              "Both shoulder castings"
            );
            check(
              pair[0].mesh.index.length === cap[0].mesh.index.length,
              "Shoulder shares cap geometry"
            );
          }
        }
        const sleeves = draws.filter((d) => d.key === "sleeve-" + grade);
        check(
          sleeves.length === (enlisted && grade !== "pv1" ? 2 : 0),
          variant + " " + grade + " sleeves"
        );
        if (variant.endsWith("B")) {
          check(
            !draws.some((d) => d.key.startsWith("u-s-letters")),
            "U.S. letters on shirt"
          );
          if (!enlisted)
            check(
              draws.filter(d => /^[mf]mark-/.test(d.key)).length === 2 &&
              draws.filter(d => d.key === "shirt-epaulette").length === 2 &&
              draws.filter(d => d.key === "shirt-epaulette-button").length === 2,
              "Class B shoulder pair"
            );
        }
        cases++;
      }
      for (const grade of ["sgt", "sma", "w1", "o3"]) {
        const draws = await buildServiceDevices(
          parts,
          variant,
          "Service cap",
          { grade, branch: "Infantry" },
          options
        );
        const cap = draws.filter((d) => d.part === "Service cap");
        check(
          cap.length === 1 &&
            cap[0].material?.metal > 0.8 &&
            cap[0].mesh.index.length > 1000 &&
            cap[0].mesh.position.every(Number.isFinite) &&
            cap[0].mesh.normal.every(Number.isFinite) &&
            cap[0].key ===
              "service-cap-" +
                (grade === "sgt"
                  ? "enlisted"
                  : grade === "sma"
                  ? "sma"
                  : "officer"),
          "service cap device"
        );
        cases++;
      }
      for (const branch of [
        "Buddhist Chaplain",
        "Christian Chaplain",
        "Hindu Chaplain",
        "Jewish Chaplain",
        "Muslim Chaplain",
      ]) {
        const draws = await buildServiceDevices(
          parts,
          variant,
          "Garrison cap",
          { grade: "o3", branch },
          options
        );
        const key = branch.toLowerCase().replaceAll(" ", "-") + "-officer";
        check(
          draws.filter((d) => d.key === key).length ===
            (variant.endsWith("B") ? 2 : 3),
          variant + " " + branch
        );
        cases++;
      }
    }
    return {
      artFiles: manifest.length,
      grades: Object.keys(grades).length,
      sceneConfigurations: cases,
    };
  });
  assert.ok(result.sceneConfigurations >= 140);
  console.log(result);
} finally {
  await browser?.close();
  await server.close();
}
