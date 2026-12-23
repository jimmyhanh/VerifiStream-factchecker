import { test, expect, Page } from "@playwright/test";
async function upload(page: Page) {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: /Upload & extract/ }),
  ).toBeDisabled();
  await page.getByLabel("Video file").setInputFiles({
    name: "synthetic-browser-test.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("fixture media"),
  });
  await page.getByRole("button", { name: /Upload & extract/ }).click();
  await expect(
    page.getByRole("heading", { name: "Timestamped transcript" }),
  ).toBeVisible();
}
async function toAtoms(page: Page) {
  await upload(page);
  await page
    .getByRole("button", { name: "Transcribe video", exact: true })
    .click();
  await expect(
    page.getByText("In 2024, London opened 2 schools.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Detect check-worthy/ }).click();
  const claims = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Check-worthy candidates" }),
  });
  await claims.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Decompose selected claims" }).click();
  await expect(
    page.getByRole("button", { name: /Retrieve evidence/ }),
  ).toBeDisabled();
  const atoms = page.locator("section").filter({
    has: page.getByRole("heading", {
      name: "Atomic propositions",
      exact: true,
    }),
  });
  await atoms.getByRole("checkbox").first().check();
  await page.getByLabel(/Automatically screen retrieved evidence/).uncheck();
}
async function toMapping(page: Page) {
  await toAtoms(page);
  await page.getByRole("button", { name: /Retrieve evidence/ }).click();
  await expect(
    page.getByRole("heading", { name: "Retrieved evidence", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Map selected evidence/ }),
  ).toBeDisabled();
  await page.getByRole("checkbox").first().check();
  await page.getByRole("button", { name: /Map selected evidence/ }).click();
  await expect(
    page.getByText("SUPPORTS", { exact: true }).first(),
  ).toBeVisible();
}
async function complete(page: Page) {
  await toMapping(page);
  await page.getByRole("button", { name: /Rank evidence & group/ }).click();
  await page
    .getByRole("button", { name: "Verify selected evidence", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Calculate Evidence Confidence", exact: true })
    .click();
  await expect(
    page.getByText("Evidence Confidence: 50%", { exact: true }),
  ).toBeVisible();
}
test("complete upload-to-confidence workflow, citations, export and reload", async ({
  page,
}) => {
  await complete(page);
  await expect(page.getByText("Supported", { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      "Evidence adequacy—not the probability that this claim is true.",
    ),
  ).toBeVisible();
  const source = page.getByRole("link", { name: "City report" });
  await expect(source).toHaveAttribute("href", "https://example.org/report");
  await expect(page.locator("blockquote")).toContainText(
    "In 2024, London opened 2 schools.",
  );
  await page
    .getByText("Inspect score components and limits", { exact: true })
    .click();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByText(/Maximum 50%: Only one/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download selected run JSON" })
    .click();
  expect((await download).suggestedFilename()).toMatch(
    /^verifistream-.*\.json$/,
  );
  await page.reload();
  await expect(
    page.getByText("Evidence Confidence: 50%", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/findings-desktop.png",
    fullPage: true,
  });
});
test("selecting an earlier stage clears downstream results and history restores exact ancestry", async ({
  page,
}) => {
  await complete(page);
  const oldVerification = await page
    .getByLabel("Verification history")
    .inputValue();
  const confidence = await page.getByLabel("Confidence history").inputValue();
  await page.getByLabel("Verification history").selectOption(oldVerification);
  await expect(
    page.getByText("Evidence Confidence: 50%", { exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Confidence history").selectOption(confidence);
  await expect(
    page.getByText("Evidence Confidence: 50%", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /02\s*Transcript/ }).click();
  const originalTranscript = await page
    .getByLabel("Transcript history")
    .inputValue();
  await page.getByLabel(/Reuse matching transcript/).uncheck();
  await page
    .getByRole("button", { name: "Transcribe video", exact: true })
    .click();
  await expect(page.getByLabel("Transcript history")).not.toHaveValue(
    originalTranscript,
  );
  await page.getByRole("button", { name: /05\s*Findings/ }).click();
  await expect(
    page.getByText("Evidence Confidence: 50%", { exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Confidence history").selectOption(confidence);
  await page.getByRole("button", { name: /02\s*Transcript/ }).click();
  await expect(page.getByLabel("Transcript history")).toHaveValue(
    originalTranscript,
  );
});
test("201 failed run is not presented as successful transcription", async ({
  page,
}) => {
  await upload(page);
  await page.route("**/transcriptions", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({
      status: 201,
      json: {
        id: "failed-run",
        video_id: "fixture",
        created_at: new Date().toISOString(),
        status: "failed",
        result: null,
        text: "",
        error_code: "transcription_timeout",
        error_message: "Transcription timed out.",
      },
    });
  });
  await page
    .getByRole("button", { name: "Transcribe video", exact: true })
    .click();
  await expect(page.locator(".notice[role=alert]")).toContainText(
    "Transcription timed out.",
  );
  await expect(
    page.getByRole("button", { name: /Detect check-worthy/ }),
  ).toHaveCount(0);
});
test("manual URL validation and network failure do not silently retry mutations", async ({
  page,
}) => {
  await toAtoms(page);
  await page.getByLabel("Evidence discovery").selectOption("manual_urls");
  await page.getByLabel("Source URLs 1").fill("http://insecure.example/report");
  await page.getByRole("button", { name: /Retrieve evidence/ }).click();
  await expect(page.locator(".notice[role=alert]")).toContainText("HTTPS");
  await page.getByLabel("Source URLs 1").fill("https://example.org/report");
  let calls = 0;
  await page.route("**/retrievals", async (route) => {
    if (route.request().method() === "POST") {
      calls++;
      await route.abort();
    } else await route.continue();
  });
  await page.getByRole("button", { name: /Retrieve evidence/ }).click();
  await expect(page.locator(".notice[role=alert]")).toContainText(
    "may still be running",
  );
  expect(calls).toBe(1);
  await expect(
    page.getByRole("button", { name: /Retrieve evidence/ }),
  ).toBeEnabled();
});
test("mobile workflow fits viewport and keeps sources and confidence accessible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await complete(page);
  const widths = await page.evaluate(() => ({
    viewport: innerWidth,
    body: document.documentElement.scrollWidth,
  }));
  expect(widths.body).toBeLessThanOrEqual(widths.viewport);
  await expect(page.getByRole("link", { name: "City report" })).toBeVisible();
  await page.screenshot({
    path: "test-results/findings-mobile.png",
    fullPage: true,
  });
});
test("unsafe citation links and source HTML are never executed", async ({
  page,
}) => {
  await complete(page);
  await page.route("**/verifications", async (route) => {
    const response = await route.fetch();
    const runs = await response.json();
    for (const run of runs) {
      for (const p of run.results) {
        for (const c of p.citations) {
          c.url = "javascript:alert(1)";
          c.title = "<img src=x onerror=alert(1)>";
        }
      }
    }
    await route.fulfill({ json: runs });
  });
  // Reopening runs reads exact records rather than trusting cached rendering.
  await page.getByRole("button", { name: "Refresh saved runs" }).click();
  await expect(
    page.getByText("<img src=x onerror=alert(1)> (link unavailable)", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(page.locator(".citation img")).toHaveCount(0);
});

test("proposition selection is capped at three", async ({ page }) => {
  await toAtoms(page);
  await page.route("**/decompositions", async (route) => {
    const response = await route.fetch();
    const runs = await response.json();
    const original = runs[0].results[0].propositions[0];
    runs[0].results[0].propositions = Array.from({ length: 4 }, (_, i) => ({
      ...original,
      id: `${original.id.slice(0, -1)}${i}`,
      text: `Synthetic selection-limit proposition ${i + 1}`,
    }));
    await route.fulfill({ json: runs });
  });
  await page.getByRole("button", { name: "Refresh saved runs" }).click();
  const atoms = page.locator("section").filter({
    has: page.getByRole("heading", {
      name: "Atomic propositions",
      exact: true,
    }),
  });
  const boxes = atoms.locator(".atomic-option").getByRole("checkbox");
  await expect(boxes).toHaveCount(4);
  for (let i = 0; i < 3; i++) await boxes.nth(i).check();
  await expect(boxes.nth(3)).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Retrieve evidence (3/3)" }),
  ).toBeEnabled();
  await boxes.nth(0).uncheck();
  await expect(boxes.nth(3)).toBeEnabled();
});
test("passage selection is capped at twelve", async ({ page }) => {
  await toAtoms(page);
  await page.route("**/retrievals", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const response = await route.fetch();
    const run = await response.json();
    const original = run.results[0].passages[0];
    run.results[0].passages = Array.from({ length: 13 }, (_, i) => ({
      ...original,
      id: `selection-limit-${i}`,
    }));
    await route.fulfill({ json: run });
  });
  await page.getByRole("button", { name: /Retrieve evidence/ }).click();
  const boxes = page.getByRole("checkbox");
  await expect(boxes).toHaveCount(13);
  for (let i = 0; i < 12; i++) await boxes.nth(i).check();
  await expect(boxes.nth(12)).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Map selected evidence (12/12)" }),
  ).toBeEnabled();
});

for (const mode of ["manual", "AI"]) {
  test(`review ${mode} suggestions before evidence search`, async ({
    page,
  }) => {
    await toAtoms(page);
    const candidates = page.locator("section").filter({
      has: page.getByRole("heading", {
        name: "Check-worthy candidates",
        exact: true,
      }),
    });
    await candidates.getByRole("checkbox").first().check();
    await page
      .getByRole("button", {
        name:
          mode === "manual" ? "Review selected manually" : "Suggest with AI",
        exact: true,
      })
      .click();
    const panel = page.locator(".review-panel");
    await expect(panel.getByLabel("Proposition wording 1")).toHaveValue(
      "In 2024, London opened 2 schools.",
    );
    await panel.getByLabel("Needs search context", { exact: false }).uncheck();
    await expect(
      panel.getByRole("button", { name: "Approve & enable search" }),
    ).toBeDisabled();
    await panel.getByLabel(/I checked every proposition/).check();
    await panel
      .getByLabel("Proposition wording 1")
      .fill("London opened 2 schools in 2024.");
    await expect(
      panel.getByRole("button", { name: "Approve & enable search" }),
    ).toBeDisabled();
    await panel.getByLabel(/I checked every proposition/).check();
    await panel
      .getByRole("button", { name: "Approve & enable search" })
      .click();
    await expect(
      page.getByText(/User-reviewed interpretations\. The original/),
    ).toBeVisible();
    const atoms = page.locator("section").filter({
      has: page.getByRole("heading", {
        name: "Atomic propositions",
        exact: true,
      }),
    });
    await atoms.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: /Retrieve evidence/ }).click();
    await expect(
      page.getByRole("heading", { name: "Retrieved evidence", exact: true }),
    ).toBeVisible();
  });
}

test("delete and clear require confirmation and refresh the library", async ({
  page,
}) => {
  async function confirmAction(
    button: string,
    accept: boolean,
    expected: string,
  ) {
    const handled = new Promise<void>((resolve, reject) => {
      page.once("dialog", async (dialog) => {
        try {
          expect(dialog.message()).toContain(expected);
          if (accept) await dialog.accept();
          else await dialog.dismiss();
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
    await page.getByRole("button", { name: button, exact: true }).click();
    await handled;
    if (!accept)
      await expect(
        page.getByRole("button", { name: button, exact: true }),
      ).toBeEnabled();
  }
  await upload(page);
  await confirmAction("Delete this video", false, "synthetic-browser-test.mp4");
  await expect(
    page.getByRole("button", { name: "Delete this video", exact: true }),
  ).toBeVisible();
  await confirmAction("Delete this video", true, "synthetic-browser-test.mp4");
  await expect(
    page.getByRole("button", { name: "Delete this video", exact: true }),
  ).toHaveCount(0);
  await upload(page);
  await confirmAction(
    "Clear all videos",
    false,
    "Downloaded transcription models are kept",
  );
  await expect(
    page.getByRole("button", { name: "Delete this video", exact: true }),
  ).toBeVisible();
  await confirmAction(
    "Clear all videos",
    true,
    "Downloaded transcription models are kept",
  );
  await expect(
    page.getByRole("button", { name: "Delete this video", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("All uploaded videos and their associated runs cleared.", {
      exact: true,
    }),
  ).toBeVisible();
});

test("context suggestions append to manual text and travel with the selected proposition", async ({
  page,
}) => {
  await toAtoms(page);
  const field = page.getByRole("textbox", { name: /Search context 1/ });
  await field.fill("Local education records");
  const suggestions = page.getByRole("group", {
    name: "Suggested search context",
  });
  await suggestions.getByRole("button", { name: "2024", exact: true }).click();
  await expect(field).toHaveValue("Local education records\n2024");
  await expect(
    suggestions.getByRole("button", { name: "2024 · Added", exact: true }),
  ).toBeDisabled();
  const requestPromise = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/retrievals"),
  );
  await page.getByRole("button", { name: /Retrieve evidence/ }).click();
  const body = (await requestPromise).postDataJSON();
  expect(body.contexts[body.proposition_ids[0]]).toBe(
    "Local education records\n2024",
  );
  await expect(
    page.getByRole("heading", { name: "Retrieved evidence", exact: true }),
  ).toBeVisible();
  await page
    .getByText("Source trust assessment: Not rated", { exact: true })
    .first()
    .click();
  await expect(
    page.getByText(/Numeric trust score withheld/).first(),
  ).toBeVisible();
});

test("automatic screening labels evidence and builds confidence with exact reload ancestry", async ({
  page,
}) => {
  await toAtoms(page);
  await page.getByLabel(/Automatically screen retrieved evidence/).check();
  await page.getByRole("button", { name: /Retrieve evidence/ }).click();
  await expect(
    page
      .locator(".evidence-screen-result")
      .getByText("SUPPORTS", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Build findings & confidence", exact: true })
    .click();
  await expect(
    page.getByText("Evidence Confidence: 50%", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Moderate evidence confidence", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Evidence Confidence: 50%", { exact: true }),
  ).toBeVisible();
});

test("background analysis survives page reload and opens persisted claim results", async ({
  page,
}) => {
  await upload(page);
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/jobs"),
  );
  await page
    .getByRole("button", { name: "Analyze video in background", exact: true })
    .click();
  expect((await response).status()).toBe(202);
  await page.reload();
  const jobs = page.getByRole("region", { name: "Background processing" });
  await expect(
    jobs.getByText("analyze · needs review", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await jobs
    .getByRole("button", { name: "Open saved results", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Atomic propositions", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByText("In 2024, London opened 2 schools.", { exact: true })
      .first(),
  ).toBeVisible();
});

test("publisher ratings show attribution and historical snapshot in findings", async ({
  page,
}) => {
  await complete(page);
  await expect(
    page.getByText("Fictional evaluator: High", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Saved with this verification · synthetic-browser-v1/),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Methodology", exact: true }),
  ).toHaveAttribute("href", "https://ratings.example/method");
  await expect(page.getByText(/Older assessment/)).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Fictional evaluator: High", { exact: true }),
  ).toBeVisible();
});

test("accepted upload restores the same video and unlocks transcription after refresh", async ({ page }) => {
  const accepted = page.waitForResponse(r =>
    r.request().method() === "POST" && r.url().includes("/videos?background=true"));
  await upload(page);
  const response = await accepted;
  expect(response.status()).toBe(202);
  const video = await response.json();
  expect(video.status).toBe("queued");
  await page.reload();
  await expect(page).toHaveURL(new RegExp(video.id));
  await expect(page.getByText("Audio ready for transcription", {exact: true})).toBeVisible();
  await expect(page.getByRole("button", {name: "Transcribe video", exact: true})).toBeEnabled();
});

test("transcription can reuse the original run or explicitly create a fresh run", async ({ page }) => {
  await upload(page);
  const button = page.getByRole("button", {name: "Transcribe video", exact: true});
  async function transcribe() {
    const response = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/transcriptions"));
    await button.click();
    return await response;
  }
  const first = await transcribe();
  expect(first.status()).toBe(201);
  const original = await first.json();
  const hit = await transcribe();
  expect(hit.status()).toBe(200);
  expect((await hit.json()).id).toBe(original.id);
  await expect(page.getByText("Reused the matching saved transcript. No new transcription ran.")).toBeVisible();
  await page.getByLabel(/Reuse matching transcript/).uncheck();
  const fresh = await transcribe();
  expect(fresh.status()).toBe(201);
  expect((await fresh.json()).id).not.toBe(original.id);
});

test("reviewed search survives reload and opens its own findings", async ({ page }) => {
  await toAtoms(page);
  const queue = page.getByRole("button", { name: "Retrieve through confidence in background" });
  await expect(queue).toHaveCount(0);
  await page.getByLabel(/Automatically screen retrieved evidence/).check();
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith("/jobs"),
  );
  await queue.click();
  expect((await response).status()).toBe(202);
  await page.reload();
  const card = page.locator(".job-card").filter({ hasText: "Reviewed search · completed" });
  await expect(card).toBeVisible({ timeout: 15000 });
  await card.getByRole("button", { name: "Open this run" }).click();
  await expect(page.getByText("Evidence Confidence: 50%", { exact: true })).toBeVisible();
});

test("matching evidence can be reused or refreshed", async ({ page }) => {
  await toAtoms(page);
  async function retrieve() {
    const response = page.waitForResponse(
      (r) => r.request().method() === "POST" && r.url().endsWith("/retrievals"),
    );
    await page.getByRole("button", { name: /Retrieve evidence/ }).click();
    const result = await response;
    await expect(page.getByRole("heading", { name: "Retrieved evidence", exact: true })).toBeVisible();
    return { status: result.status(), id: (await result.json()).id };
  }
  async function selectAgain() {
    await page.locator("nav").getByRole("button", { name: /Claims/ }).click();
    const atoms = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Atomic propositions", exact: true }),
    });
    await atoms.getByRole("checkbox").first().check();
  }
  const first = await retrieve();
  expect(first.status).toBe(201);
  await selectAgain();
  expect(await retrieve()).toEqual({ status: 200, id: first.id });
  await expect(page.getByText(/Reused saved evidence/)).toBeVisible();
  await selectAgain();
  await page.getByLabel(/Reuse matching evidence/).uncheck();
  const fresh = await retrieve();
  expect(fresh.status).toBe(201);
  expect(fresh.id).not.toBe(first.id);
});
