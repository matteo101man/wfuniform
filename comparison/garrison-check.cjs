const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 1024, height: 800 } });
    await p.goto("http://127.0.0.1:4178");
    await p.waitForFunction(() => window.wfBench);
    await p.getByText("Branch and grade", { exact: true }).click();
    await p.selectOption("#service-grade", "o3");
    for (const v of ["MA", "FA"]) {
      await p.selectOption("#variant", v);
      await p.waitForFunction(
        () =>
          document.querySelector("#loading").hidden &&
          window.wfBench?.stage.draws.some((d) => d.part === "Garrison cap")
      );
      for (const [view, angle] of [
        ["front", 0],
        ["left", 1.25],
        ["right", -0.76],
        ["rear", 2.9],
      ]) {
        await p.evaluate(
          ([v, a]) => {
            const s = wfBench.stage;
            s.target = [0, v === "MA" ? 1645 : 1590, v === "MA" ? 0 : -25];
            s.eye = [
              675 * Math.sin(a),
              s.target[1] + 75,
              s.target[2] + 675 * Math.cos(a),
            ];
            s.request();
          },
          [v, angle]
        );
        await p.waitForTimeout(250);
        await p
          .locator("canvas")
          .screenshot({ path: "comparison/cap-" + v + "-" + view + ".png" });
      }
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
