import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Pin the date outside every season unless a test says otherwise.
const open = async (page, path = "/?mock", date = new Date(2026, 5, 1)) => {
  await page.clock.setFixedTime(date);
  await page.goto(path);
  await expect(page.locator("main")).toBeVisible();
};

test("in-season presets are shown on their dates (Thanksgiving)", async ({ page }) => {
  await open(page, "/?mock", new Date(2026, 10, 27));
  await expect(page.getByRole("region", { name: "Thanksgiving" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send Thanksgiving Medley to Sam" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Diwali" })).toHaveCount(0);
});

test("selecting the other device switches the destination", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: /Alex/ }).click();
  await expect(page.getByRole("heading", { name: "Presets for Alex" })).toBeVisible();
});

test("sending a preset updates the target's live LEDs", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Send Party to Sam" }).click();
  await expect(page.locator(".toast")).toContainText("sent to Sam");
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Iris" }).click();
  await page.getByRole("link", { name: "Diagnostics" }).click();
  await expect(page.locator(".wire")).toContainText("setPixels");
});

test("secret menu unlocks with five logo taps and lists seasonal presets", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { name: /Secret menu/ })).toHaveCount(0);
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Iris" }).click();
  await expect(page.getByRole("heading", { name: /Secret menu/ })).toBeVisible();
  for (const name of ["Diwali", "Thanksgiving", "Christmas", "Valentine's"])
    await expect(page.getByRole("region", { name })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send Diwali Medley to Sam" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send Christmas Candy cane to Sam" })).toBeVisible();
});

test("create page validates strict emoji + name, and saves to both devices", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "New preset" }).click();
  await page.getByRole("button", { name: "Save preset" }).click();
  await expect(page.getByText("Pick exactly one emoji.")).toBeVisible();
  await page.getByRole("button", { name: "Choose emoji" }).click();
  await expect(async () => {
    await page.locator("emoji-picker button.emoji").nth(3).click({ timeout: 1000 });
    await expect(page.getByRole("button", { name: "Choose emoji" })).toHaveText("😄", { timeout: 500 });
  }).toPass();
  await page.getByLabel("Name").fill("Sunrise");
  await page.getByLabel(/Description/).fill("Warm morning glow");
  await page.getByRole("button", { name: "Save preset" }).click();
  await expect(page.getByRole("button", { name: /^Send .*Sunrise to Sam/ })).toBeVisible();
});

test("create page live-previews on the selected device and restores it on leave", async ({ page }) => {
  await open(page);
  await page.getByRole("link", { name: "New preset" }).click();
  await page.getByLabel("Preview device").selectOption("alex-pi");
  await page.getByLabel(/Brightness/).fill("9");
  await expect.poll(() => page.evaluate(() => globalThis.__irisMock.state["alex-pi"].pixels[0][3])).toBe(0.9);
  await page.getByRole("link", { name: "Back" }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__irisMock.state["alex-pi"].pixels[0][3])).toBe(0);
});

test("emoji picker opens and selects", async ({ page }) => {
  await open(page, "/?mock#/create");
  await page.getByRole("button", { name: "Choose emoji" }).click();
  const emojis = page.locator("emoji-picker button.emoji");
  await expect(emojis).not.toHaveCount(0);
  await emojis.nth(3).click();
  await expect(page.getByRole("button", { name: "Choose emoji" })).toHaveText("😄");
});

test("theme toggle switches and logo returns home", async ({ page }) => {
  await open(page, "/?mock#/diagnostics");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Light mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Iris" }).click();
  await expect(page.getByRole("heading", { name: "Presets for Sam" })).toBeVisible();
});

test("power button turns a device off", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Send Party to Sam" }).click();
  await page.getByRole("button", { name: "Turn off Sam's lights" }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__irisMock.state["sam-pi"].pixels.every((p) => p[3] === 0 || (p[0] + p[1] + p[2]) === 0))).toBe(true);
});

test("power button stops an animated preset", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Send Rainbow to Sam" }).last().click();
  await page.getByRole("button", { name: "Turn off Sam's lights" }).click();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => globalThis.__irisMock.state["sam-pi"].pixels.every((p) => p[3] === 0))).toBe(true);
});

test("diagnostics can press device buttons", async ({ page }) => {
  await open(page, "/?mock#/diagnostics");
  await page.getByRole("button", { name: "Press B on Sam" }).click();
  await expect(page.locator(".wire")).toContainText("pressButton");
});

test("diagnostics fetch device log", async ({ page }) => {
  await open(page, "/?mock#/diagnostics");
  await page.getByRole("button", { name: "Device log" }).first().click();
  await expect(page.locator("pre.log").first()).toContainText("getLogs");
});

test("diagnostics flags an out-of-date device and updates it", async ({ page }) => {
  await open(page, "/?mock#/diagnostics");
  const card = page.locator(".card", { hasText: "Sam" }).first();
  await expect(card.getByText("Out of date")).toBeVisible();
  await expect(page.locator(".card", { hasText: "Alex" }).first().getByText("Up to date")).toBeVisible();
  await card.getByRole("button", { name: "Update" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Update" }).click();
  await expect(card.getByText("Up to date")).toBeVisible({ timeout: 15000 });
});

for (const scheme of ["light", "dark"]) {
  test(`no accessibility violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page);
    for (const [path] of [["/?mock"], ["/?mock#/create"], ["/?mock#/diagnostics"]]) {
      await page.goto(path);
      await page.reload();
      await expect(page.locator("main")).toBeVisible();
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
    }
  });
}

test("screenshots", async ({ page }, info) => {
  await open(page);
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Iris" }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "/tmp/iris-home.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.screenshot({ path: "/tmp/iris-home-mobile.png", fullPage: true });
  await page.goto("/?mock#/create");
  await page.screenshot({ path: "/tmp/iris-create.png", fullPage: true });
});
