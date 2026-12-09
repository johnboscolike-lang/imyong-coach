// 구간 다시 연습: 리포트 장면 → 연습 화면 → 파일·카메라로 다시 찍기 → AI 확인 → 기록에 쌓임 → 리포트에 표시
import { analyze, localRecords, selectVideo } from "../lib/app.mjs";

export const title = "구간 다시 연습";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const tab = (name) => visible(`[role=tab]:has-text("${name}")`);

  t.step("1. 샘플 리포트에는 버튼이 없고, 바로 열면 안내");
  await page.goto(`${t.base}/report`);
  await tab("구간 피드백").click();
  t.ok((await visible('button:has-text("이 장면 다시 연습")').count()) === 0, "no practice buttons on the sample report");
  await page.goto(`${t.base}/practice`);
  await visible("text=다시 연습할 장면을 먼저 골라 주세요").waitFor();

  t.step("2. 분석 → 구간 피드백의 '반드시 보완' 장면 다시 연습");
  await page.goto(`${t.base}/`);
  await page.fill("#prompt-text", "초등 국어, 상황에 맞는 인사말 [조건] AAC 활용");
  await selectVideo(page, t.assets.video);
  await analyze(page, { waitSaved: true });
  await tab("구간 피드백").click();
  const segCard = visible('section:has(h2:text("구간별 피드백"))');
  const strengths = await segCard.locator('ol > li:has(span:text-is("잘한 점"))').count();
  t.ok((await segCard.locator('button:has-text("이 장면 다시 연습")').count()) === 7 - strengths, "practice button on every non-strength scene");
  const critical = segCard.locator('ol > li:has(span:text-is("반드시 보완"))').first();
  const sceneTitle = await critical.locator("h3").innerText();
  await critical.locator('button:has-text("이 장면 다시 연습")').click();
  await page.waitForURL("**/practice");
  await visible(`h2:text-is("${sceneTitle}")`).waitFor();
  t.ok((await visible("text=소리 내어 해 보기").count()) === 1, "script to read aloud shown");
  t.ok((await page.locator('video[aria-label="지난 영상의 그 장면"]').count()) === 1, "original scene player shown");

  t.step("3. 파일로 올려 확인 → 일부 개선, 기록에 남김");
  await visible('[role=tab]:has-text("파일로 올리기")').click();
  await page.setInputFiles('input[type=file][accept^="video"]', t.assets.video);
  await page.locator('video[aria-label="이번 연습 영상"]').waitFor();
  await page.getByRole("button", { name: "AI로 확인하기", exact: true }).filter({ visible: true }).click();
  const result = visible('section[aria-label="확인 결과"]');
  await result.waitFor({ timeout: 180000 });
  t.ok((await result.innerText()).includes("일부 개선") && (await result.innerText()).includes("기다림은 좋아졌지만"), "verdict + summary shown");
  t.ok((await result.locator("text=다음 시도에서 할 한 가지").count()) === 1, "next-try tip shown");
  await result.locator("text=이 결과를 분석 기록에 남겼어요.").waitFor();
  const log = await t.fake.log();
  const req = log.filter((x) => x.kind === "practice").at(-1);
  t.ok(JSON.stringify(req.payload.systemInstruction).includes("구간 다시 연습") && req.userText.includes("[지난 피드백]") && req.userText.includes("[개선 방법]"), "focused prompt with the scene's feedback");
  t.ok(req.payload.generationConfig.responseJsonSchema.properties.verdict.enum.length === 4, "small practice schema (verdict enum)");
  t.ok(req.model === "gemini-4-hydrogen", "Hydrogen by default");
  await page.screenshot({ path: t.shot("practice-result.png"), fullPage: true });

  t.step("4. 한 번 더 → 개선됨, 연습 기록 2회");
  await result.getByRole("button", { name: "한 번 더 찍기", exact: true }).click();
  await visible('[role=tab]:has-text("파일로 올리기")').click();
  await page.setInputFiles('input[type=file][accept^="video"]', t.assets.video);
  await page.locator('video[aria-label="이번 연습 영상"]').waitFor();
  await page.getByRole("button", { name: "AI로 확인하기", exact: true }).filter({ visible: true }).click();
  await visible('section[aria-label="확인 결과"] >> text=개선됨').waitFor({ timeout: 180000 });
  const attempts = visible('section:has(h2:text("이 장면 연습 기록")) ol > li');
  await attempts.nth(1).waitFor();
  t.ok((await attempts.count()) === 2, "attempt list shows 2 tries");

  t.step("5. 리포트로 돌아가면 그 장면에 결과 표시 · 기록에 저장됨");
  await visible('a:has-text("리포트로 돌아가기")').click();
  await page.waitForURL("**/report");
  await tab("구간 피드백").click();
  const sameScene = visible(`section:has(h2:text("구간별 피드백")) ol > li:has(h3:text-is("${sceneTitle}"))`);
  t.ok((await sameScene.innerText()).includes("다시 연습 2회") && (await sameScene.innerText()).includes("개선됨"), "scene shows practice count + latest verdict");
  const rec = (await localRecords(page)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
  t.ok(rec.practice?.length === 2 && rec.practice[1].verdict === "improved" && rec.practice[0].score === 3, "attempts stored on the record");

  t.step("6. 대체 발문에서도 다시 연습");
  await tab("대체 발문").click();
  await visible('section:has(h2:text("만능틀 탈피 제안")) button:has-text("이 장면 다시 연습")').first().click();
  await page.waitForURL("**/practice");
  // 같은 연습 화면을 다시 열 때 이전 장면이 잠깐 보일 수 있어 새 제목을 기다림
  await visible('h2:has-text("대체 발문")').first().waitFor();
  t.ok(true, "alternative target opened");

  t.step("7. 카메라로 바로 찍어 확인 (가짜 카메라)");
  const cam = await t.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const { page: p3, errors: errors3, visible: v3 } = await t.open({ using: cam });
  await p3.goto(`${t.base}/`);
  await selectVideo(p3, t.assets.video);
  await analyze(p3, { waitSaved: true });
  await v3('[role=tab]:has-text("구간 피드백")').click();
  await v3('section:has(h2:text("구간별 피드백")) button:has-text("이 장면 다시 연습")').first().click();
  await p3.waitForURL("**/practice");
  await p3.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).click();
  await p3.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).click();
  await p3.waitForTimeout(3000);
  await p3.getByRole("button", { name: "녹화 종료", exact: true }).filter({ visible: true }).click();
  await p3.locator('video[aria-label="이번 연습 영상"]').waitFor({ timeout: 15000 });
  t.ok((await v3("text=practice-").count()) === 1, "camera clip recorded");
  await p3.getByRole("button", { name: "AI로 확인하기", exact: true }).filter({ visible: true }).click();
  await v3('section[aria-label="확인 결과"]').waitFor({ timeout: 180000 });
  t.ok(true, "camera clip checked");

  t.ok(errors.length + errors3.length === 0, `no page errors ${JSON.stringify([...errors, ...errors3])}`);
}
