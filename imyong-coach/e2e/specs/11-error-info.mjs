// 오류 정보 복사: 키가 섞인 오류 문구는 가리고, 개인 내용은 넣지 않음
import { selectVideo } from "../lib/app.mjs";

export const title = "오류 정보 복사 · 키 가림";

export default async function run(t) {
  const { page, context, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: t.base });
  const alert = () => visible('[role=alert]:has-text("분석 중 문제가 생겼어요")');

  t.step("1. 키·토큰이 섞인 오류 → 화면에서 가림");
  await t.fake.mode("leaky-400");
  await page.goto(`${t.base}/`);
  await page.locator("#prompt-text").fill("비밀 문제 내용 ABC");
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await alert().waitFor({ timeout: 180000 });
  const alertText = await alert().innerText();
  t.ok(!alertText.includes("AIzaSy") && !alertText.includes("SECRET123") && alertText.includes("[API 키 숨김]"), "on-screen message redacts the key");

  t.step("2. 오류 정보 복사");
  await page.getByRole("button", { name: "오류 정보 복사", exact: true }).filter({ visible: true }).click();
  await visible("text=복사했어요").waitFor();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  t.ok(clip.startsWith("[임용 2차 AI 코치 오류 정보]"), "clipboard has the report header");
  t.ok(clip.includes("오류 종류: BAD_REQUEST") && clip.includes("단계: AI 분석"), "code and step");
  t.ok(clip.includes("원래 오류 문구: HTTP 400 · ApiError · (내용은 안내 문구와 같음)"), "raw detail keeps HTTP status, no duplicate text");
  t.ok(clip.includes("실사용 모드") && /프로그램 준비 시각: \d{4}-\d{2}-\d{2}/.test(clip) && clip.includes("Chrome"), "run mode, build time, browser");
  t.ok(clip.includes("분석용 영상:") && clip.includes("첨부 문제지: 없음"), "video and attachment summary");
  t.ok(!/AIzaSy|SECRET123|test-40s|fake-key|비밀 문제/.test(clip), "no key, token, file name, prompt text");
  await visible('summary:has-text("복사될 내용 보기")').click();
  t.ok((await visible("pre").innerText()).includes("오류 종류: BAD_REQUEST"), "preview shows the same text");
  await alert().screenshot({ path: t.shot("error-copy.png") });

  t.step("3. 다시 시도 → 다른 오류면 내용도 바뀜");
  await t.fake.mode("bad-key");
  await page.getByRole("button", { name: "다시 시도", exact: true }).filter({ visible: true }).click();
  await page.waitForFunction(() => document.body.innerText.includes("API 키가 올바르지 않습니다"), null, { timeout: 120000 });
  t.ok((await visible("text=복사했어요").count()) === 0, "copied state reset for the new error");
  await page.getByRole("button", { name: "오류 정보 복사", exact: true }).filter({ visible: true }).click();
  await visible("text=복사했어요").waitFor();
  const clip2 = await page.evaluate(() => navigator.clipboard.readText());
  t.ok(clip2.includes("오류 종류: INVALID_KEY") && clip2.includes("API key not valid"), "new error copied");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
