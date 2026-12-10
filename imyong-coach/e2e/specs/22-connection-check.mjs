// 연결 점검: 모두 정상(유료 등급) · 마지막 점검 기억 · 무료 등급 키(Neon 불가 / Hydrogen 정상) · 키 오류 · 결과 복사
import { openAdvanced, chooseCard } from "../lib/app.mjs";

export const title = "연결 점검";

export default async function run(t) {
  const { page, context, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: t.base });
  const panel = page.locator('section[aria-label="연결 점검"]');
  const status = async (id) => panel.locator(`[data-step="${id}"]`).getAttribute("data-status");
  const check = async () => {
    await panel.locator('button:has-text("연결 점검")').click();
    await panel.locator("p[role=status]").waitFor({ timeout: 60000 });
  };
  const checks = async () => (await t.fake.log()).filter((x) => x.kind === "check");

  t.step("1. 모두 정상 (가짜 서버는 Neon도 됨 → 유료 등급)");
  await page.goto(`${t.base}/`);
  await openAdvanced(page);
  await panel.waitFor();
  await check();
  t.ok((await panel.locator("p[role=status]").innerText()).includes("모두 정상이에요"), "summary: all good");
  for (const id of ["key", "model", "tier", "video"]) t.ok((await status(id)) === "ok", `${id} step ok`);
  t.ok((await panel.locator('[data-step="tier"]').innerText()).includes("유료 등급"), "tier: paid");
  const videoText = await panel.locator('[data-step="video"]').innerText();
  t.ok(videoText.includes("파란색") && videoText.includes("신호음 들림"), `video step shows what AI saw: ${videoText}`);
  t.ok((await panel.innerText()).includes("점검 비용"), "check cost shown");
  let log = await checks();
  t.ok(log.length === 3, `3 check calls (model, tier probe, video): ${log.length}`);
  t.ok(log[0].model === "gemini-4-hydrogen" && log[1].model === "gemini-4-neon" && log[2].model === "gemini-4-hydrogen", "models: chosen → paid probe → chosen");
  const videoCall = log[2].payload;
  t.ok(Boolean(videoCall.generationConfig?.responseJsonSchema?.properties?.color), "video call uses a JSON schema");
  t.ok(videoCall.contents[0].parts.some((p) => p.fileData?.fileUri), "video call sends the uploaded file");
  const files = await fetch(`${t.fake.url}/__files`).then((r) => r.json());
  t.ok(files.deleted === 1, "uploaded check video deleted afterwards");
  t.ok((await panel.locator('button:has-text("점검 결과 복사")').count()) === 0, "no copy button when all good");
  await panel.screenshot({ path: t.shot("check-ok.png") });

  t.step("2. 다시 열면 마지막 점검 결과");
  await page.reload();
  await openAdvanced(page);
  await panel.locator('[data-testid="last-check"]').waitFor();
  t.ok((await visible('button[aria-controls="advanced-settings"]').innerText()).includes("연결 정상"), "chip: connection ok");
  const lastText = await panel.locator('[data-testid="last-check"]').innerText();
  t.ok(lastText.includes("Hydrogen") && lastText.includes("정상") && lastText.includes("유료 등급"), `last check: ${lastText}`);

  t.step("3. 무료 등급 키 + Neon → 모델 문제 · 무료 등급 안내 · 영상 건너뜀 · 결과 복사");
  await t.fake.mode("paid-only");
  await chooseCard(page, /Neon/);
  await check();
  t.ok((await status("model")) === "fail" && (await status("tier")) === "warn" && (await status("video")) === "skip", "model fail / tier warn / video skip");
  t.ok((await panel.locator('[data-step="model"]').innerText()).includes("'Neon' 모델을 쓸 수 없습니다"), "paid-only message on model step");
  t.ok((await panel.locator('[data-step="tier"]').innerText()).includes("무료 등급"), "tier: free");
  t.ok((await panel.locator('[data-step="video"]').innerText()).includes("Hydrogen"), "video step suggests Hydrogen");
  t.ok((await panel.locator("p[role=status]").innerText()).includes("문제가 있는 단계"), "summary: problem");
  await panel.locator('button:has-text("점검 결과 복사")').click();
  await panel.locator('button:has-text("복사했어요")').waitFor();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  t.ok(clip.startsWith("[임용 2차 AI 코치 연결 점검]") && clip.includes("[PAID_ONLY]") && clip.includes("HTTP 429"), "copied report has code and HTTP status");
  t.ok(!/AIza|fake-key/.test(clip), "copied report has no key");
  await panel.screenshot({ path: t.shot("check-free-neon.png") });

  t.step("4. 무료 등급 키 + Hydrogen → 정상 (등급은 '참고')");
  await chooseCard(page, /Hydrogen/);
  await check();
  t.ok((await status("model")) === "ok" && (await status("tier")) === "warn" && (await status("video")) === "ok", "model ok / tier warn / video ok");
  t.ok((await panel.locator("p[role=status]").innerText()).includes("모두 정상이에요"), "free tier still counts as good");

  t.step("5. 키 오류 → 나머지 건너뜀");
  await t.fake.mode("bad-key");
  const before = (await checks()).length;
  await check();
  t.ok((await status("model")) === "fail" && (await status("tier")) === "skip" && (await status("video")) === "skip", "model fail, rest skipped");
  t.ok((await panel.locator('[data-step="model"]').innerText()).includes("API 키가 올바르지 않습니다"), "invalid key message");
  t.ok((await checks()).length - before === 1, "only one call when the key is bad");

  t.step("6. 휴대폰 너비: 가로 스크롤 없음");
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no page horizontal scroll (overflow ${overflow}px)`);
  await visible('section[aria-label="연결 점검"]').screenshot({ path: t.shot("check-phone.png") });

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
