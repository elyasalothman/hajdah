/* Local server: python -m http.server 8013. External services stubbed for deterministic layout checks. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox"],
  });
  let count = 0;
  for (const width of [1440, 390])
    for (const reducedMotion of ["no-preference", "reduce"]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        reducedMotion,
      });
      await context.route("**/*", (r) =>
        new URL(r.request().url()).hostname === "127.0.0.1"
          ? r.continue()
          : r.fulfill({
              status: 200,
              body: "",
              contentType:
                r.request().resourceType() === "stylesheet"
                  ? "text/css"
                  : "application/javascript",
            }),
      );
      const page = await context.newPage();
      const errors = [];
      const failed = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("response", (r) => {
        if (r.url().startsWith("http://127.0.0.1:8013") && r.status() >= 400)
          failed.push(r.url());
      });
      for (const route of ["/", "/privacy.html", "/404.html"]) {
        await page.goto("http://127.0.0.1:8013" + route);
        await page.waitForTimeout(1100);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          route + " overflow",
        );
        assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
        const bad = await page.evaluate(() =>
          [...document.querySelectorAll("a[href]")]
            .filter(
              (a) =>
                a.getAttribute("href").startsWith("#") &&
                !document.getElementById(a.hash.slice(1)),
            )
            .map((a) => a.outerHTML),
        );
        assert.deepEqual(bad, []);
        const localLinks = await page
          .locator('a[href^="/"]')
          .evaluateAll((a) => [
            ...new Set(
              a.map((x) => x.getAttribute("href").split("#")[0] || "/"),
            ),
          ]);
        for (const link of localLinks)
          assert.equal(
            (
              await context.request.get("http://127.0.0.1:8013" + link)
            ).status(),
            200,
            link,
          );
        if (width === 390) {
          await page.locator(".menu-toggle").click();
          assert.equal(
            await page.locator(".menu-toggle").getAttribute("aria-expanded"),
            "true",
          );
          await page.keyboard.press("Escape");
          assert.equal(
            await page.locator(".menu-toggle").getAttribute("aria-expanded"),
            "false",
          );
          await page.locator(".menu-toggle").click();
          await page.locator("#navigation a").first().click();
          assert.equal(
            await page.locator(".menu-toggle").getAttribute("aria-expanded"),
            "false",
          );
          await page.goto("http://127.0.0.1:8013" + route);
          await page.waitForTimeout(1100);
        }
        await page.screenshot({
          path: `/tmp/hajdah-${width}-${reducedMotion}-${route.replace(/\W/g, "") || "home"}.png`,
          fullPage: true,
        });
        count++;
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(failed, []);
      await context.close();
    }
  await browser.close();
  console.log(
    "PASS",
    count,
    "page/viewport/motion cases, console, overflow, internal links, mobile menu",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
