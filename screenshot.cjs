const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 820 },
  });
  page.on("pageerror", (e) => console.error(e));
  await page.goto("http://127.0.0.1:4178");
  await page.waitForFunction(
    () =>
      document.querySelector("#loading").hidden && !document.querySelector("#headTurn").disabled
  );
  await page.screenshot({ path: "preview.png" });
  await page.getByRole("button", { name: "Full view", exact: true }).click();
  await page.screenshot({ path: "full-view.png" });
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

