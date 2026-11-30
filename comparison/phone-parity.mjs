import { preview } from "vite";
import { chromium, webkit, devices } from "playwright";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";

const server = await preview({
  build: { outDir: "ios/App/App/public" },
  preview: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
});
const browsers = [];
try {
  const layouts = [],
    appearances = [];
  for (const native of [false, true]) {
    const browser = native
      ? await webkit.launch()
      : await chromium.launch({ channel: "chrome" });
    browsers.push(browser);
    const p = await browser.newPage(
      native
        ? { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }
        : { viewport: { width: 1024, height: 920 } }
    );
    await p.addInitScript(() =>
      localStorage.setItem(
        "wfu-profile",
        JSON.stringify({
          setupDone: true,
          serviceDevices: { grade: "o3", branch: "Infantry" },
        })
      )
    );
    await p.goto(
      native ? server.resolvedUrls.local[0] : "http://127.0.0.1:4178"
    );
    if (native) {
      // Desktop WebKit's mobile profile has no notch. Supply the target phone's safe areas.
      await p.addStyleTag({
        content: "#appViewport {--inset-top:47px;--inset-bottom:34px;}",
      });
    }
    await p.waitForFunction(
      () =>
        document.querySelector("#loading").hidden &&
        !document.querySelector("#headTurn").disabled
    );
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(650);
    const header = await p.locator("header").boundingBox();
    const mark = await p.locator("header .identity").boundingBox();
    assert(Math.abs(mark.x + mark.width / 2 - header.x - header.width / 2) < 1);
    assert.equal(await p.locator("header img").count(), 1);
    assert.deepEqual(await p.locator(".fieldHeading .inspect").allInnerTexts(), ["Inspect", "Inspect"]);
    assert.equal(await p.locator("#variant").evaluate(n => getComputedStyle(n).colorScheme), "dark");
    appearances.push(
      await p.evaluate(() => {
        const sample = (selector, props) => {
          const css = getComputedStyle(document.querySelector(selector));
          return props.map((k) => css.getPropertyValue(k));
        };
        return {
          fontLoaded: document.fonts.check("550 16px Inter"),
          header: sample("header", ["background-image"]),
          panel: sample("aside", ["background-image", "color"]),
          heading: sample("aside h1", [
            "font-family",
            "font-size",
            "font-weight",
            "letter-spacing",
          ]),
          label: sample("#itemInfo", [
            "font-family",
            "font-weight",
            "font-variant-numeric",
          ]),
          launch: sample("#intro", ["animation-name", "animation-duration"]),
          sheet: sample("#profileForm", ["font-family"]),
        };
      })
    );
    assert(appearances.at(-1).fontLoaded);
    layouts.push(
      await p.evaluate(() => {
        const view = document
          .getElementById("appViewport")
          .getBoundingClientRect();
        const result = {};
        for (const id of [
          "#appViewport",
          "header",
          "#stage",
          "canvas",
          "nav",
          "aside",
          "aside h1",
          "#variant",
          "#surname",
        ]) {
          const el = document.querySelector(id),
            r = el.getBoundingClientRect();
          result[id] = [
            r.left - view.left,
            r.top - view.top,
            r.width,
            r.height,
          ].map((x) => Math.round(x));
        }
        result.buffer = [
          document.querySelector("canvas").width,
          document.querySelector("canvas").height,
        ];
        return result;
      })
    );
    await p.locator("#appViewport").screenshot({
      path: "comparison/" + (native ? "ios-package" : "web-phone") + ".png",
      scale: "css",
    });
    if (!native) {
      await p.evaluate(() => {
        const s = wfBench.stage;
        s.target = [93, 1450, 0];
        s.eye = [248, 1655, 270];
        s.request();
      });
      await p.waitForTimeout(450);
      await p
        .locator("canvas")
        .screenshot({ path: "comparison/coat-castings.png" });
    }
    await p.locator("#cap").click();
    const menu=p.locator(".option-picker");
    await menu.waitFor({state:"visible"});
    await menu.locator("button").filter({hasText:"Uncovered"}).click();
    await menu.waitFor({state:"hidden"});
    assert.equal(await p.locator("#cap").inputValue(),"Uncovered");
    await p.locator("#cap").selectOption("Garrison cap");
    const handle = p.locator("#sheetHandle");
    const h = await handle.boundingBox();
    await p.mouse.move(h.x + h.width/2,h.y + h.height/2);
    await p.mouse.down();
    await p.mouse.move(h.x + h.width/2,h.y - 120,{steps:8});
    await p.mouse.up();
    await p.waitForFunction(() => document.querySelector("#sheetHandle").getAttribute("aria-valuetext")==="Expanded");
    await handle.press("ArrowDown");
    assert.equal(await handle.getAttribute("aria-valuetext"),"Medium");
    const disclosure = p.locator("summary").filter({hasText:"Branch and grade"});
    await disclosure.click();
    await p.waitForSelector("#service-grade.has-art:visible");
    assert.match(await p.locator("#service-grade").getAttribute("data-art"), /metal-o3.svg$/);
    await p.selectOption("#service-branch","Signal");
    await p.waitForSelector("#service-branch.has-art");
    assert.match(await p.locator("#service-branch").getAttribute("data-art"), /signal-officer.png$/);
    await disclosure.click();
    await p.waitForSelector("#service-grade",{state:"hidden"});

  }
  assert.deepEqual(
    appearances[0],
    appearances[1],
    "Web preview and mobile package must use matching colors, type and motion"
  );
  writeFileSync(
    "comparison/phone-layouts.json",
    JSON.stringify({ web: layouts[0], iosPackage: layouts[1] }, null, 2)
  );
  for (const k in layouts[0])
    layouts[0][k].forEach((x, i) =>
      assert(
        Math.abs(x - layouts[1][k][i]) <= 1,
        k + ": " + JSON.stringify(layouts)
      )
    );
  console.log(
    "Desktop preview and packaged mobile WebKit layouts agree within one CSS pixel, including camera buffer."
  );
} finally {
  for (const b of browsers) await b.close();
  await new Promise((r) => server.httpServer.close(r));
}
