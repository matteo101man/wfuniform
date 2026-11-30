const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 920 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("http://127.0.0.1:4178");
    await p.waitForSelector("#profileForm", { timeout: 10000 });
    for (const id of ["profileGrade", "service-grade"]) {
      const labels = await p
        .locator("#" + id + " optgroup option")
        .allTextContents();
      assert.equal(labels.length, 28);
      assert.deepEqual(
        labels.filter((s) => s.startsWith("E-4 ")),
        ["E-4 Specialist", "E-4 Corporal"]
      );
      assert(labels.includes("W-2 Chief warrant officer 2"));
      assert(labels.includes("O-10 General"));
    }
    await p.fill("#profileName", "Rivera");
    await p.fill("#profileOverseas", "1.5");
    await p.selectOption("#profileGrade", "sgt");
    await p.fill("#profileMos", "35F");
    assert.equal(await p.inputValue("#profileBranch"), "Military Intelligence");
    await p.fill("#profileYear", "2022");
    assert.match(
      await p.locator("#profileResult").textContent(),
      /National Defense/
    );
    await p.fill("#profileYear", "2015");
    await p.waitForTimeout(850);
    await p
      .locator("#appViewport")
      .screenshot({ path: "comparison/service-profile.png" });
    await p.click("#profileForm button[type=submit]");
    await p.waitForFunction(
      () => window.wfBench && document.querySelector("#setupSurvey").hidden
    );
    const s = await p.evaluate(() =>
      JSON.parse(localStorage.getItem("wfu-profile"))
    );
    assert.equal(s.surname, "RIVERA");
    assert.equal(s.history.overseasYears, 1.5);
    assert.deepEqual(s.awards.sort(), [3, 4]);
    assert.equal(
      s.qualifications.service,
      Math.floor((new Date().getFullYear() - 2015) / 3)
    );
    assert((await p.locator("#guideOptions input:checked").count()) > 3);
    assert(
      !/ribbon height/i.test(await p.locator("#guideOptions").textContent())
    );
    assert.equal(await p.locator("#measure").isChecked(), false);
    assert.equal(await p.locator(".piece-label").count(), 0);
    assert.equal(await p.locator("#itemLeader").isVisible(), false);
    const pos = await p.evaluate(() => {
      const d = wfBench.stage.draws.find((d) =>
        d.info?.title.includes("RIVERA")
      );
      const m = d.geo.pickMesh.position;
      const a = [0, 0, 0];
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 3; i++) a[i] += m[j * 3 + i] / 4;
      const t = wfBench.stage.project(a),
        r = document.querySelector("canvas").getBoundingClientRect();
      return [
        r.left + ((t[0] + 1) * r.width) / 2,
        r.top + ((1 - t[1]) * r.height) / 2,
      ];
    });
    await p.mouse.click(...pos);
    await p.waitForSelector("#itemInfo:not([hidden])");
    assert.match(
      await p.locator("#itemInfo").textContent(),
      /RIVERA nameplate/
    );
    await p
      .locator("#appViewport")
      .screenshot({ path: "comparison/profile-item.png" });
    assert.deepEqual(await p.locator(".piece-label").evaluateAll(ns => ns.map(n => n.dataset.guide).sort()), ["plate-margin-0", "plate-margin-1"]);
    assert.equal(await p.locator(".piece-label:visible").count(), 2);
    assert(await p.locator("#itemLeader").isVisible());
    assert.match(await p.locator("#itemLeader path").getAttribute("d"), /L.+H/);
    assert(await p.evaluate(() => wfBench.stage.draws.some(d => d.selected)));
    await p.mouse.click(...pos);
    await p.waitForSelector("#itemInfo", {state:"hidden"});
    assert.equal(await p.locator(".piece-label").count(), 0);
    assert.equal(await p.evaluate(() => wfBench.stage.draws.filter(d => d.selected).length), 0);
    for (const [part, direction] of [
      ["National Defense Service ribbon", [0, 0, 1]],
      ["U.S. insignia", [0, 0, 1]],
      ["Branch Insignia", [0, 0, 1]],
      ["E-5 Sergeant", [1, 0, 0]],
    ]) {
      const xy = await p.evaluate(
        async ([title, dir]) => {
          const stage = wfBench.stage,
            draw = stage.draws.find(
              (d) =>
                d.info?.title === title &&
                (dir[0] === 0 || d.geo.pickMesh.position[0] > 0)
            );
          const mesh = draw.geo.pickMesh,
            ps = mesh.position,
            ix = mesh.index;
          const points = [0, 1, 2].map((k) => {
            let min = Infinity,
              max = -Infinity;
            for (let i = k; i < ps.length; i += 3) {
              min = Math.min(min, ps[i]);
              max = Math.max(max, ps[i]);
            }
            return (min + max) / 2;
          });
          stage.target = points;
          stage.eye = points.map((x, i) => x + dir[i] * 230);
          stage.request();
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r))
          );
          const { pickDraw } = await import("/item-picking.js");
          for (
            let j = 0;
            j < ix.length;
            j += Math.max(3, 3 * Math.floor(ix.length / 150))
          ) {
            const a = [0, 1, 2].map(
                (k) =>
                  (ps[3 * ix[j] + k] +
                    ps[3 * ix[j + 1] + k] +
                    ps[3 * ix[j + 2] + k]) /
                  3
              ),
              q = stage.project(a);
            if (
              Math.abs(q[0]) > 0.89 ||
              Math.abs(q[1]) > 0.75 ||
              pickDraw(stage, q[0], q[1])?.title !== title
            )
              continue;
            const r = document.querySelector("canvas").getBoundingClientRect();
            return [
              r.left + ((q[0] + 1) * r.width) / 2,
              r.top + ((1 - q[1]) * r.height) / 2,
            ];
          }
        },
        [part, direction]
      );
      assert(xy, part + " has a visible surface");
      await p.mouse.click(...xy);
      await p.waitForFunction(
        (part) =>
          document.querySelector("#itemInfo").textContent.includes(part) &&
          !document.querySelector("#itemInfo").hidden,
        part
      );
      if (part === "Branch Insignia") {
        assert.equal(await p.locator("#itemInfo strong").innerText(), part);
        assert.match(await p.locator("#itemInfo small").innerText(), /inner lapel edge/);
        assert.equal(await p.locator("#itemInfo span").innerText(), "Military Intelligence enlisted");
      }
      if (part.endsWith(" ribbon")) {
        assert.equal(await p.locator(".piece-label").count(), 1);
        assert.equal(await p.locator(".piece-label:visible").innerText(), "⅛ in");
        await p.waitForTimeout(300);
        await p.locator("#stage").screenshot({path: "comparison/rack-tap.png"});
      }
    }
    await p.click("#browseAwards");
    const library = p.locator(".award-library");
    for(const [query,title] of [["MSM","Meritorious Service Medal"], ["pathfinder","Pathfinder Badge"]]) {
      await library.getByLabel("Award category").selectOption(query==="MSM"?"Joint and shared":"Army");
      await library.locator("input").fill(query);
      await library.locator(".award-results button").filter({hasText:title}).click();
      assert.equal(await library.locator("article a").count(),0);
      await library.locator(".award-action").click();
      assert.match(await library.locator(".award-action").innerText(),/Remove/);
      await library.locator(".back").click();
    }
    await library.locator(".dismiss").click();
    await p.waitForFunction(()=>wfBench.stage.draws.some(d=>d.info?.title==="Pathfinder"));
    assert(await p.evaluate(()=>wfBench.stage.draws.some(d=>d.info?.title==="Meritorious Service ribbon")));
    await p.click("#browseAwards");
    assert(await library.locator("input").isHidden());
    await library.getByLabel("Award category").selectOption("Army");
    await library.locator("input").fill("ARCOM");
    await library.getByRole("button",{name:"Add Army Commendation Medal",exact:true}).click();
    await library.locator(".dismiss").click();
    const count = p.getByLabel("Army Commendation award count");
    for (const [total, devices] of [[2, ["1 bronze OLC"]], [6, ["1 silver OLC"]], [10, ["1 silver, 3 bronze OLC", ""]], [11, ["2 silver OLC"]]]) {
      await count.selectOption(String(total));
      const actual = await p.evaluate(() => wfBench.stage.draws.filter(d => d.info?.title === "Army Commendation ribbon").map(d => d.info.devices));
      assert.deepEqual(actual, devices);
    }
    await p.reload();
    await p.waitForFunction(() => window.wfBench);
    assert.equal(await count.inputValue(), "11");
    assert(await p.getByRole("button",{name:"Remove Meritorious Service",exact:true}).count());
    assert.equal(await p.locator("#skillBadge").inputValue(),"pathfinder");
    await p.click("#editProfile");
    await p.selectOption("#profileGrade", "o3");
    assert.equal(await p.locator("#mosRow").isVisible(), false);
    await p.fill("#profileYear", "2023");
    assert(
      !/National Defense/.test(await p.locator("#profileResult").textContent())
    );
    assert.deepEqual(errors, []);
    console.log(
      "Survey, MOS mapping, service-year defaults, tailored guides and world-space nameplate selection passed."
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
