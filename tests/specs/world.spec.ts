import { test, expect } from "../support/test";
import { item, itemId, items } from "../support/ids";

/** The countries listed while choosing one ("join-country-poland"...), not "No country by that name". */
const OPTIONS = '#join-country-list > [id^="join-country-"]:not(#join-country-none)';

type Box = { x: number; y: number; width: number; height: number };

test.describe("World map", () => {
  test("a loading screen with The Ninth Age's emblem covers the page until the map is ready, then goes (CR-37)", async ({ page }) => {
    let arrive = () => {};
    const held = new Promise<void>((done) => (arrive = done));
    await page.route("**/data/countries-50m.json", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/");
    const loading = page.locator("#loading");
    await expect(loading).toBeVisible();
    await expect(page.locator("#loading-text")).toHaveText("Loading");
    await expect(page.locator("#loading-emblem")).toBeVisible();
    // Over everything: a click in the middle of the screen can't reach the page.
    const top = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("#loading")?.id);
    expect(top).toBe("loading");
    arrive();
    await expect(loading).toHaveCount(0);
    await expect(page.locator("#select-button")).toBeVisible();
  });

  test("the loading screen goes by itself after 12 seconds when the map never arrives", async ({ page }) => {
    await page.route("**/data/countries-50m.json", () => {}); // never answered
    await page.goto("/", { waitUntil: "commit" });
    const loading = page.locator("#loading");
    await expect(loading).toBeVisible();
    await expect(loading).toBeHidden({ timeout: 16_000 });
    await expect(page.locator("#select-button")).toBeInViewport();
  });

  test("draws the world's countries", async ({ world }) => {
    await world.goto();
    await expect(world.page).toHaveTitle("The Ninth Age (T9A) clubs, stores and tournaments | World map");
    expect(await world.countries.count()).toBeGreaterThan(100);
  });

  test(`"Select a country to start" and "Add yourself, a community or a store to the map" (the + before its words), side by side under the map's title (on narrower screens, one above the other under the map; on a phone, at the bottom of the screen, always there)`, async ({ page, world }) => {
    await world.goto();
    const select = page.locator("#select-button");
    const add = page.locator("#join-button");
    await expect(page.locator("#select-button-text")).toHaveText("Select a country to start");
    await expect(page.locator("#join-button-text")).toHaveText("Add yourself, a community or a store to the map");
    const words = (await page.locator("#join-button-text").boundingBox())!;
    const plus = (await page.locator("#join-button-plus").boundingBox())!;
    expect(plus.x + plus.width).toBeLessThanOrEqual(words.x + 1);
    const map = (await world.map.boundingBox())!;
    const first = (await select.boundingBox())!;
    const second = (await add.boundingBox())!;
    const frame = (await page.locator("#world-frame").boundingBox())!;
    const screen = page.viewportSize()!;
    const middle = (box: { x: number; width: number }) => box.x + box.width / 2;
    if (await world.isPhone()) {
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height); // one above the other
      expect(second.y + second.height).toBeGreaterThan(screen.height - 30); // at the bottom of the screen
      for (const box of [first, second]) {
        expect(box.width).toBeGreaterThan(screen.width * 0.9); // across it
        expect(box.height).toBeGreaterThanOrEqual(48); // big enough for the thumb
      }
      // Stuck there: still in the same place at the end of the page.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      expect(Math.abs((await select.boundingBox())!.y - first.y)).toBeLessThan(2);
      expect(Math.abs((await add.boundingBox())!.y - second.y)).toBeLessThan(2);
    } else if (screen.width >= 1100) {
      expect(second.x).toBeGreaterThanOrEqual(first.x + first.width); // side by side…
      for (const box of [first, second]) {
        // …in a line 5.5% of the map's width from its top, under its title.
        expect(Math.abs(box.y + box.height / 2 - (map.y + map.width * 0.055))).toBeLessThan(6);
      }
      // Clear of the buttons in the map's top corners.
      const major = (await page.locator("#major-button").boundingBox())!;
      const learn = (await page.locator("#learn-more-link").boundingBox())!;
      expect(first.x).toBeGreaterThanOrEqual(major.x + major.width);
      expect(second.x + second.width).toBeLessThanOrEqual(learn.x);
    } else {
      expect(first.y).toBeGreaterThanOrEqual(frame.y + frame.height - 1); // under the map
      expect(first.y).toBeLessThan(frame.y + frame.height + 60); // right under it
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
    }
    // The two together, in the middle.
    expect(Math.abs(middle((await page.locator("#join-buttons").boundingBox())!) - middle(map))).toBeLessThan(map.width * 0.03);
  });

  for (const [id, other] of [["select-button", "join-button"], ["join-button", "select-button"]]) {
    test(`#${id}: once either is clicked, both buttons give way to "Choose a country to start" in their place; × brings them back`, async ({ page, world }) => {
      await world.goto();
      const button = page.locator(`#${id}`);
      const before = (await page.locator("#join-buttons").boundingBox())!;
      await button.click();
      await expect(button).toBeHidden();
      await expect(page.locator(`#${other}`)).toBeHidden();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(`#${other}`)).toHaveAttribute("aria-pressed", "false");
      const hint = page.locator("#join-hint");
      await expect(hint).toHaveText("Choose a country to start");
      const after = (await hint.boundingBox())!;
      if (await world.isPhone()) {
        // In the bar at the bottom of the screen, with the country box under it.
        const bar = (await page.locator("#join-slot").boundingBox())!;
        expect(bar.y + bar.height).toBeCloseTo(page.viewportSize()!.height, 0);
        expect(after.y).toBeGreaterThanOrEqual(bar.y);
        await expect(page.locator("#join-country")).toBeInViewport();
      } else {
        expect(Math.abs(after.y - before.y)).toBeLessThan(12);
      }

      await page.locator("#join-cancel").click();
      await expect(hint).toBeHidden();
      await expect(page.locator(`#${other}`)).toBeVisible();
      await expect(button).toBeVisible();
      await expect(button).toBeFocused();
      await expect(button).toHaveAttribute("aria-pressed", "false");
    });
  }

  test("either button puts the cursor in the country box, its list still closed, to type at once (on a phone, the keyboard stays on ×)", async ({ page, world, country }) => {
    await world.goto();
    const box = page.locator("#join-country");
    const list = page.locator("#join-country-list");
    for (const id of ["join-button", "select-button"]) {
      await page.locator(`#${id}`).click();
      if (await world.isPhone()) {
        // The on-screen keyboard would cover the map.
        await expect(page.locator("#join-cancel")).toBeFocused();
        await expect(list).toBeHidden();
      } else {
        await expect(box).toBeFocused();
        await expect(list).toBeHidden();
        // Enter with nothing typed picks nothing, and doesn't close the box.
        await page.keyboard.press("Enter");
        await expect(box).toBeVisible();
        await expect(box).toBeFocused();
      }
      if (id === "join-button") await page.locator("#join-cancel").click();
    }
    if (await world.isPhone()) return;
    await page.keyboard.type("pol");
    await expect(page.locator(item("join-country", "Poland"))).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await country.expectOpen("Poland");
  });

  test("choosing a country after the add button opens the banner form at once", async ({ page, world, country, joinForm }) => {
    await world.goto();
    await world.pickCountry("Poland", { adding: true });
    await country.expectOpen("Poland");
    await expect(joinForm.dialog).toBeVisible();
    await expect(joinForm.field("country")).toHaveValue("Poland");
    await expect(page.locator("#join-hint")).toBeHidden();
  });

  test('choosing a country after "Select a country to start" opens the country, with no form', async ({ page, world, country, joinForm }) => {
    await world.goto();
    // The add button first, given up: it mustn't leave the form waiting.
    await page.locator("#join-button").click();
    await page.locator("#join-cancel").click();
    await world.pickCountry("Poland");
    await country.expectOpen("Poland");
    await expect(country.addButton).toBeVisible();
    await expect(joinForm.dialog).toBeHidden();
    await expect(page.locator("#join-hint")).toBeHidden();
  });

  test("while choosing, a box under the hint lists every country, narrowed as one types", async ({ page, world }) => {
    await world.goto();
    const box = page.locator("#join-country");
    await expect(box).toBeHidden();
    await page.locator("#join-button").click();
    const hint = (await page.locator("#join-hint").boundingBox())!;
    const pick = (await box.boundingBox())!;
    expect(pick.y).toBeGreaterThanOrEqual(hint.y + hint.height - 1); // under the hint
    await expect(box).toHaveAttribute("placeholder", "Type or pick your country");

    await box.click();
    const options = page.locator(OPTIONS);
    await expect(page.locator(item("join-country", "Poland"))).toHaveText("Poland");
    expect(await options.count()).toBeGreaterThan(150);

    // Names starting with what's typed come first.
    await box.fill("neth");
    expect(await options.evaluateAll((els) => els.map((el) => el.id))).toEqual([itemId("join-country", "Netherlands"), itemId("join-country", "Caribbean Netherlands")]);
    await expect(options).toHaveText(["Netherlands", "Caribbean Netherlands"]);
    await box.fill("atlantis");
    await expect(options).toHaveCount(0);
    await expect(page.locator("#join-country-none")).toHaveText("No country by that name on the map");
  });

  test("picking a country from the list opens the banner form at once", async ({ page, world, country, joinForm }) => {
    await world.goto();
    await page.locator("#join-button").click();
    const box = page.locator("#join-country");
    await box.fill("pol");
    await page.locator(item("join-country", "Poland")).click();
    await country.expectOpen("Poland");
    await expect(joinForm.dialog).toBeVisible();
    await expect(joinForm.field("country")).toHaveValue("Poland");
    await expect(box).toBeHidden();
  });

  test("typing a country and pressing Enter picks the first match; the arrow keys move through the list", async ({ page, world, country }) => {
    await world.goto();
    await page.locator("#join-button").click();
    const box = page.locator("#join-country");
    await box.fill("ger");
    const options = page.locator(OPTIONS);
    await expect(options.first()).toHaveId(itemId("join-country", "Germany"));
    await expect(options.first()).toHaveText("Germany");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await box.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await box.press("ArrowUp");
    await box.press("Enter");
    await country.expectOpen("Germany");
  });

  test("Escape closes the list, a second Escape stops choosing; clicking the map still works", async ({ page, world, country, joinForm }) => {
    await world.goto();
    await page.locator("#join-button").click();
    const box = page.locator("#join-country");
    await box.fill("fra");
    const list = page.locator("#join-country-list");
    await expect(list).toBeVisible();
    await box.press("Escape");
    await expect(list).toBeHidden();
    await expect(page.locator("#join-hint")).toBeVisible();
    await box.press("Escape");
    await expect(page.locator("#join-hint")).toBeHidden();
    await expect(box).toBeHidden();
    await expect(page.locator("#join-button")).toBeFocused();

    await page.locator("#join-button").click();
    await expect(box).toHaveValue("");
    await world.pickCountry("Poland"); // as a click on the map: the country opens, with the banner form (the add button was clicked)
    await country.expectOpen("Poland");
    await expect(joinForm.dialog).toBeVisible();
    await expect(joinForm.field("country")).toHaveValue("Poland");
  });

  test('there is no "Find players near you" plaque any more', async ({ page, world }) => {
    await world.goto();
    expect(await page.locator("#site-root").textContent()).not.toContain("Find players near you");
    await expect(page.locator("#world-map .plaque")).toHaveCount(0);
  });

  test('there is no search box above the map any more: the country is picked with "Select a country to start"', async ({ page, world }) => {
    await world.goto();
    await expect(page.locator("#country-search")).toHaveCount(0);
    await expect(world.selectButton).toBeVisible();
  });

  test('a bar along the bottom has a "T9A News!" button to the Ninth Age news (on a phone, fixed right above the two buttons)', async ({ page, world }) => {
    await world.goto();
    const phone = await world.isPhone();
    const bar = page.locator("#news-bar");
    const news = page.locator("#news-link");
    await expect(news).toHaveText("T9A News!");
    await expect(news).toBeInViewport();
    await expect(news).toHaveAttribute("href", "https://community.the-ninth-age.com/news/");
    await expect(news).toHaveAttribute("target", "_blank");
    await expect(news).toHaveAttribute("rel", /noopener/);
    const barBox = (await bar.boundingBox())!;
    const screen = page.viewportSize()!;
    if (!phone) expect(barBox.y + barBox.height).toBeCloseTo(screen.height, 0);
    else {
      const join = (await page.locator("#join-slot").boundingBox())!;
      expect(Math.abs(barBox.y + barBox.height - join.y)).toBeLessThan(2); // right on the join bar
    }
    expect(barBox.width).toBeCloseTo(screen.width, 0);
    // Only the button is a link (in the middle; on a phone at the left); the bar around it isn't.
    const newsBox = (await news.boundingBox())!;
    expect(newsBox.width).toBeLessThan(screen.width / 2);
    if (!phone) expect(Math.abs(newsBox.x + newsBox.width / 2 - screen.width / 2)).toBeLessThan(screen.width * 0.05);
    else expect(newsBox.x).toBeLessThan(30);
    const social = (await page.locator("#social-links").boundingBox())!;
    const about = (await page.locator("#site-links").boundingBox())!;
    const besideX = phone
      ? (newsBox.x + newsBox.width + social.x) / 2 // between the button and the channels
      : (about.x + about.width + newsBox.x) / 2; // between "Who makes this map" and the button
    const besideIt = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("a")?.href ?? null, [besideX, barBox.y + barBox.height / 2]);
    expect(besideIt).toBeNull();
  });

  test("YouTube, Facebook, Discord and forum links sit in the bottom right corner", async ({ page, world }) => {
    await world.goto();
    const phone = await world.isPhone();
    const social = page.locator("#social-links");
    const youtube = page.locator("#social-youtube");
    const facebook = page.locator("#social-facebook");
    await expect(youtube).toHaveAttribute("href", "https://www.youtube.com/@the9thage/videos");
    await expect(facebook).toHaveAttribute("href", "https://www.facebook.com/9thage/");
    const discord = page.locator("#social-discord");
    await expect(discord).toHaveAttribute("href", "https://discord.gg/4tj2UcEBd");
    const forum = page.locator("#social-forum");
    await expect(forum).toHaveAttribute("href", "https://community.the-ninth-age.com/");
    await expect(youtube).toHaveAccessibleName("The Ninth Age on YouTube");
    await expect(forum).toHaveAccessibleName("The Ninth Age forum");
    // Four, the forum last.
    expect(await social.evaluate((nav) => [...nav.children].map((a) => a.id))).toEqual(["social-youtube", "social-facebook", "social-discord", "social-forum"]);
    for (const link of [youtube, facebook, discord, forum]) {
      await expect(link).toBeInViewport();
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/);
    }
    const box = (await social.boundingBox())!;
    const screen = page.viewportSize()!;
    if (phone) {
      // In the bar fixed above the join bar, just left of ☰ at its end.
      const menu = (await page.locator("#menu-button").boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(menu.x + 1);
      expect(menu.x - (box.x + box.width)).toBeLessThan(20);
      expect(box.y + box.height).toBeLessThanOrEqual((await page.locator("#join-slot").boundingBox())!.y + 1);
    } else {
      expect(box.x + box.width).toBeGreaterThan(screen.width - 40); // right edge
      expect(box.y + box.height).toBeGreaterThan(screen.height - 40); // bottom edge
    }
    // Separate from the news button: a click on one is its own.
    const centre = await youtube.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("a")?.href;
    });
    expect(centre).toBe("https://www.youtube.com/@the9thage/videos");
  });

  test("the notes at the end of the page clear the news bar (a phone has none there)", async ({ page, world }) => {
    await world.goto();
    test.skip(await world.isPhone(), "on \"Who makes this map\" instead (mobile.spec.ts)");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const note = (await page.locator("#fan-note").boundingBox())!;
    // The AI note (CR-22) comes under it, the last thing before the bar.
    const ai = (await page.locator("#ai-art-note").boundingBox())!;
    const banner = (await page.locator("#news-link").boundingBox())!;
    expect(ai.y).toBeGreaterThanOrEqual(note.y + note.height - 1);
    expect(ai.y + ai.height).toBeLessThanOrEqual(banner.y);
  });

  test(`"Learn more about Ninth Age" (top right) is level with "Major global community events" (top left); the language is above "Learn more"; "Show only events" and "Show only stores" under "Learn more"`, async ({ page, world }) => {
    test.skip(page.viewportSize()!.width <= 760, "the phone view puts them in the menu (mobile.spec.ts)");
    await page.clock.setFixedTime(new Date("2026-11-10T12:00:00"));
    await page.route("**/data/communities.json", async (route) => {
      const fixture = await (await route.fetch()).json();
      await route.fulfill({ json: { ...fixture, majorEvents: [{ name: "Test Open", start: "2026-11-21", country: "Germany", links: [] }] } });
    });
    await world.goto();
    const learn = (await page.locator("#learn-more-text").boundingBox())!;
    const major = (await page.locator("#major-button-text").boundingBox())!;
    const lang = (await page.locator("#lang-select").boundingBox())!;
    const events = (await page.locator("#world-events-toggle").boundingBox())!;
    const stores = (await page.locator("#world-stores-toggle").boundingBox())!;
    const screen = page.viewportSize()!;
    expect(events.y).toBeGreaterThanOrEqual(learn.y + learn.height - 1); // under "Learn more"
    expect(stores.y).toBeGreaterThanOrEqual(events.y + events.height - 1); // and under it
    {
      expect(Math.abs(learn.y - major.y)).toBeLessThan(4); // level
      expect(major.x + major.width).toBeLessThan(screen.width / 2); // left
      expect(learn.x).toBeGreaterThan(screen.width / 2); // right
      expect(lang.x).toBeGreaterThan(screen.width / 2); // right
      expect(lang.y + lang.height).toBeLessThanOrEqual(learn.y + 1); // above "Learn more"
      expect(Math.abs(events.x + events.width / 2 - (learn.x + learn.width / 2))).toBeLessThan(4); // under it, not beside
    }
  });

  test(`The Ninth Age's emblem, large, on the map's right, under "Show only stores" (on a phone, top left), linking to The Ninth Age; the banner right of "Major global community events", top-aligned`, async ({ page, world }) => {
    await page.clock.setFixedTime(new Date("2026-11-10T12:00:00"));
    await page.route("**/data/communities.json", async (route) => {
      const fixture = await (await route.fetch()).json();
      await route.fulfill({ json: { ...fixture, majorEvents: [{ name: "Test Open", start: "2026-11-21", country: "Germany", links: [] }] } });
    });
    await world.goto();
    const emblem = page.locator("#t9a-emblem");
    if (await world.isPhone()) {
      await expect(emblem).toBeVisible(); // its place: mobile.spec.ts
      return;
    }
    const banner = page.locator("#major-button-banner");
    await expect(emblem).toBeVisible();
    await expect(banner).toBeVisible();
    for (const img of [emblem, banner]) expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0); // loaded
    await expect(page.locator("#t9a-emblem-link")).toHaveAttribute("href", "https://www.the-ninth-age.com/");
    const e = (await emblem.boundingBox())!;
    const map = (await world.map.boundingBox())!;
    const stores = (await page.locator("#world-stores-toggle").boundingBox())!;
    expect(e.x + e.width / 2).toBeGreaterThan(map.x + map.width * 0.75); // the right quarter
    expect(e.y).toBeGreaterThanOrEqual(stores.y + stores.height); // under "Show only stores"
    expect(e.height).toBeGreaterThanOrEqual(130); // large
    expect(e.y + e.height).toBeLessThanOrEqual(map.y + map.height); // within the map
    const b = (await banner.boundingBox())!;
    const major = (await page.locator("#major-button-text").boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(major.x + major.width - 1); // right of "Major…"
    expect(Math.abs(b.y - major.y)).toBeLessThan(4); // top-aligned
  });

  // CR-32 (KD-13): js/corners.js measures the room there is.
  test("the next major events and the emblem keep clear of each other, the buttons and the zoom, however wide the window; the list has every event", async ({ page, world }) => {
    test.skip(await world.isPhone(), "a phone has neither on the map");
    const names = ["Bavarian Team Championship 2027", "Heart Breaker III Teams Challenge", "Scandinavian Grand Masters Championship"];
    const majorEvents = names.map((name, n) => ({ name, start: `2026-12-0${n + 1}`, country: "Germany", links: [] }));
    await page.clock.setFixedTime(new Date("2026-11-10T12:00:00"));
    await page.route("**/data/communities.json", async (route) => {
      const fixture = await (await route.fetch()).json();
      await route.fulfill({ json: { ...fixture, majorEvents } });
    });
    await world.goto();
    const [zoom, emblem, stores, foot, artists] = ["#map-zoom", "#t9a-emblem", "#world-stores-toggle", "#map-foot", "#artists-button"].map((id) => page.locator(id));
    const shown = page.locator(items("major-preview", "major-preview")).filter({ visible: true });
    const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

    for (const [width, height, zoomOnLeft, events] of [[1900, 950, false, 3], [1280, 800, true, 3], [1024, 768, true, null], [800, 768, true, null]] as const) {
      await page.setViewportSize({ width, height });
      if (zoomOnLeft) await expect(zoom).toHaveClass(/on-left/);
      else await expect(zoom).not.toHaveClass(/on-left/);
      if (events) await expect(shown).toHaveCount(events);
      const z = (await zoom.boundingBox())!;
      const map = (await page.locator("#map-stage").boundingBox())!;
      for (const li of await shown.all()) {
        const box = (await li.boundingBox())!;
        expect(overlap(box, z), `an event over the zoom buttons at ${width}`).toBe(false);
        expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height);
      }
      const a = (await artists.boundingBox())!; // CR-39
      for (const other of [zoom, stores, foot]) expect(overlap(a, (await other.boundingBox())!), `the call for artists over something at ${width}`).toBe(false);
      expect(overlap(z, (await stores.boundingBox())!), `zoom over "Show only stores" at ${width}`).toBe(false);
      if (width >= 1024) {
        const e = (await emblem.boundingBox())!;
        for (const other of [zoom, stores, foot, artists]) expect(overlap(e, (await other.boundingBox())!), `the emblem over something at ${width}`).toBe(false);
      } else await expect(emblem).toBeHidden(); // no room
    }
    await page.locator("#major-button-text").click();
    await expect(page.locator(items("major-list", "major-event"))).toHaveCount(3);
  });

  test("\"Call for artists and AI policy\" is left of the zoom buttons (on a phone, in the menu), clear of the rest, and opens its window (CR-39)", async ({ page, world }) => {
    await world.goto();
    const button = page.locator("#artists-button");
    if (await world.isPhone()) {
      await expect(button).toBeHidden();
      await world.openMenu();
      await page.locator("#menu-artists").click();
      await expect(page.locator("#phone-menu")).toBeHidden();
    } else {
      await page.setViewportSize({ width: 1900, height: 950 });
      await expect(page.locator("#map-zoom")).not.toHaveClass(/on-left/);
      await expect(page.locator("#artists-label")).toHaveText("Call for artists and AI policy");
      const box = (await button.boundingBox())!;
      const zoom = (await page.locator("#map-zoom").boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(zoom.x);
      expect(Math.abs(box.y - zoom.y)).toBeLessThanOrEqual(2); // their tops level
      await button.click();
    }
    const dialog = page.locator("#artists-window");
    await expect(dialog).toBeVisible();
    await expect(page.locator("#artists-title")).toHaveText("Call for artists and AI policy");
    await expect(page.locator("#artists-email")).toHaveAttribute("href", "mailto:team@the-ninth-age.com");
    await expect(page.locator("#artists-position-link")).toHaveAttribute("href", /^https:\/\/community\.the-ninth-age\.com\/news\//);
    await page.locator("#artists-close").click();
    await expect(dialog).toBeHidden();
  });

  test("the call for artists speaks the site's language", async ({ page, world }) => {
    await page.addInitScript(() => localStorage.setItem("lang", "pl"));
    await world.goto();
    await expect(page.locator("#artists-title")).toHaveText("Apel do artystów i zasady dotyczące AI");
    await expect(page.locator("#menu-artists")).toHaveText("Apel do artystów i zasady dotyczące AI");
  });

  test("the next major events show under their button, each opening the full list", async ({ page, world }) => {
    test.skip(page.viewportSize()!.width <= 760, "the phone view has only the button, in the menu (mobile.spec.ts)");
    const majorEvents = [1, 2, 3, 4].map((n) => ({ name: `Major ${n}`, start: `2026-12-0${n}`, country: "Germany", links: [{ label: "New Recruit", url: "https://www.newrecruit.eu/" }] }));
    await page.clock.setFixedTime(new Date("2026-11-10T12:00:00"));
    await page.route("**/data/communities.json", async (route) => {
      const fixture = await (await route.fetch()).json();
      await route.fulfill({ json: { ...fixture, majorEvents } });
    });
    await world.goto();
    await expect(page.locator(items("major-preview", "major-preview")).filter({ visible: true })).toHaveCount(4);
    const first = page.locator(`#${itemId("major-preview", "Major 1", "2026-12-01")}-button`);
    await expect(page.locator(`#${itemId("major-preview", "Major 1", "2026-12-01")}-name`)).toHaveText("Major 1");
    // A red button like the others, with the blue glow of a country under the pointer.
    await expect(first).toHaveCSS("background-image", /linear-gradient/);
    await expect(first).toHaveCSS("box-shadow", /rgba\(11, 79, 216/);
    await page.locator(`#${itemId("major-preview", "Major 3", "2026-12-03")}-button`).click();
    await expect(page.locator("#major-dialog")).toBeVisible();
    await expect(page.locator(items("major-list", "major-event"))).toHaveCount(4);
  });

  test("every major event that fits has a tile on the map, down to the compass; a small window keeps the next ones (CR-38)", async ({ page, world }) => {
    test.skip(await world.isPhone(), "a phone has them in the menu");
    const majorEvents = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ name: `Major team championship ${n}`, start: `2026-12-0${n}`, country: "Germany", links: [] }));
    await page.clock.setFixedTime(new Date("2026-11-10T12:00:00"));
    await page.route("**/data/communities.json", async (route) => {
      const fixture = await (await route.fetch()).json();
      await route.fulfill({ json: { ...fixture, majorEvents } });
    });
    await page.setViewportSize({ width: 1900, height: 950 });
    await world.goto();
    const tiles = page.locator(items("major-preview", "major-preview"));
    const shown = tiles.filter({ visible: true });
    await expect(shown).toHaveCount(7);
    const last = (await shown.last().boundingBox())!;
    const map = (await page.locator("#map-stage").boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(map.y + map.height * 0.73); // above the painted compass

    await page.setViewportSize({ width: 1100, height: 768 });
    await expect.poll(() => shown.count()).toBeLessThan(7);
    expect(await shown.count()).toBeGreaterThanOrEqual(3);
    await expect(tiles.first()).toBeVisible(); // the soonest stay
    await expect(tiles.last()).toBeHidden();
    await shown.last().click();
    await expect(page.locator(items("major-list", "major-event"))).toHaveCount(7); // the list has them all
  });

  test("the bottom bar links to who makes the map and to the privacy note (on a phone, the ☰ menu)", async ({ page, world }) => {
    await world.goto();
    if (await world.isPhone()) {
      await expect(page.locator("#site-links")).toBeHidden(); // not in the bar
      await world.openMenu();
    }
    const [who, privacy] = (await world.isPhone()) ? ["#menu-who", "#menu-privacy"] : ["#site-who", "#site-privacy"];
    await expect(page.locator(who)).toHaveText("Who makes this map");
    await expect(page.locator(who)).toHaveAttribute("href", "privacy.html#who");
    await expect(page.locator(privacy)).toHaveText("Privacy");
    await expect(page.locator(privacy)).toHaveAttribute("href", "privacy.html");
    await page.locator(who).click();
    await expect(page.locator("#who")).toHaveText("Who runs this map");
    await expect(page.locator("#who")).toBeInViewport();
  });

  test('there is no "AI-generated temporary placeholder" note on the map any more; the line under the map (on a phone, on "Who makes this map") says its images are tagged', async ({ page, world }) => {
    await world.goto();
    await expect(page.locator("#ai-note")).toHaveCount(0);
    expect(await page.locator("#site-root").textContent()).not.toContain("temporary placeholder");
    // The artwork has its own small "AI gen" tag, painted on it (CR-26).
    if (await world.isPhone()) await page.goto("/privacy.html#who");
    await expect(page.locator("#ai-art-note-tagged")).toBeVisible();
  });

  test("a #country link opens that country", async ({ world, country }) => {
    await world.goto("France");
    await country.expectOpen("France");
  });
});
