import type { Page } from "@playwright/test";
import { expect, openApp, test, uid } from "./helpers";

// The app only adds its own pull-to-refresh in the home-screen app, so pretend to be one.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
});

/** Drag a finger down from near the top of the page by `distance` px and let go. */
async function pull(page: Page, distance: number) {
  // The page can finish loading before the app mounts and starts listening for touches.
  await page.getByTestId("pull-to-refresh").waitFor({ state: "attached" });
  await page.evaluate((distance) => {
    const fire = (type: string, y: number) => {
      const touch = new Touch({
        identifier: 1,
        target: document.body,
        clientX: 180,
        clientY: y,
      });
      document.body.dispatchEvent(
        new TouchEvent(type, {
          touches: type === "touchend" ? [] : [touch],
          changedTouches: [touch],
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    fire("touchstart", 100);
    for (let y = 110; y <= 100 + distance; y += 10) fire("touchmove", y);
    // Released after evaluate returns, since letting go may reload the page.
    setTimeout(() => fire("touchend", 100 + distance));
  }, distance);
}

/** Marks the current page so a reload can be told apart from staying put. */
async function mark(page: Page) {
  await page.evaluate(() => (document.body.dataset.marked = "yes"));
}

const marked = (page: Page) =>
  page.evaluate(() => document.body.dataset.marked ?? null);

test("pulling down far enough syncs in place, without reloading", async ({
  page,
  request,
}) => {
  await openApp(page);
  await mark(page);

  const name = `Remote ${uid()}`;
  const now = Date.now();
  await request.post("/api/sync", {
    data: {
      cursor: 0,
      changes: {
        routines: [
          {
            id: `r-${uid()}`,
            updated_at: now,
            deleted: false,
            name,
            split: "",
            split_name: "",
          },
        ],
      },
    },
  });

  await pull(page, 220);
  await expect(
    page.getByRole("link", { name: new RegExp(name) }),
  ).toBeVisible();
  await expect(page.getByTestId("pull-to-refresh")).toHaveCSS("opacity", "0");
  expect(await marked(page)).toBe("yes");
});

test.describe(() => {
  // Requests a service worker passes on skip page.route, so the fake version would be missed.
  test.use({ serviceWorkers: "block" });

  test("a pull reloads when a new app version is out", async ({ page }) => {
    // Not openApp: it waits for the service worker, which is blocked here.
    await page.goto("/");
    await mark(page);
    await page.route("**/_app/version.json", (route) =>
      route.fulfill({ json: { version: "newer" } }),
    );

    await Promise.all([page.waitForEvent("load"), pull(page, 220)]);
    expect(await marked(page)).toBeNull();
    await expect(page.getByRole("heading", { name: "Workout" })).toBeVisible();
  });
});

test("a short pull springs back without reloading", async ({ page }) => {
  await openApp(page, "/profile");
  await mark(page);

  await pull(page, 60);
  await expect(page.getByTestId("pull-to-refresh")).toHaveCSS("opacity", "0");
  expect(await marked(page)).toBe("yes");
});
