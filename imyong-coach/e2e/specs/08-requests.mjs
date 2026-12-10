// 선생님 요청 사항: 예시 넣기 · 모드별 기억 · 요청에 포함 · 기록에 저장
import { openAdvanced, selectVideo, chooseCard } from "../lib/app.mjs";

export const title = "AI에게 요청할 점";

export default async function run(t) {
  const { page, errors, visible } = await t.open();
  const textarea = () => visible('textarea[placeholder^="예) 예시 대사는 짧게"]');

  t.step("0. 1단계 '고급 설정': 처음엔 접힘 · 켜진 것은 제목 줄에");
  await page.goto(`${t.base}/`);
  const toggle = visible('button[aria-controls="advanced-settings"]');
  await toggle.waitFor();
  t.ok((await toggle.getAttribute("aria-expanded")) === "false" && !(await page.locator("#advanced-settings").isVisible()), "advanced settings collapsed by default");
  t.ok((await toggle.innerText()).includes("연결 점검 전"), "chip: connection not checked yet");
  const models = page.getByRole("radiogroup", { name: "분석 모델 선택" });
  await models.waitFor();
  t.ok((await models.getByRole("radio").count()) === 2 && (await models.isVisible()), "model choice stays visible");
  await page.locator('section:has(h2:text("평가 모드"))').screenshot({ path: t.shot("step1-collapsed.png") });
  await openAdvanced(page);

  t.step("1. 요청 칸: 예시 넣기 · 기억");
  const box = visible('summary:has-text("AI에게 추가로 요청할 점")');
  await box.waitFor();
  await box.click();
  await visible('button:has-text("예시 대사는 2문장 이내로 짧게 써 줘.")').click();
  await visible('button:has-text("행동지원 장면을 특히 자세히 봐 줘.")').click();
  t.ok((await textarea().inputValue()) === "예시 대사는 2문장 이내로 짧게 써 줘.\n행동지원 장면을 특히 자세히 봐 줘.", "chips append lines");
  t.ok(await visible('button:has-text("예시 대사는 2문장 이내로 짧게 써 줘.")').isDisabled(), "used chip disabled");
  t.ok((await toggle.innerText()).includes("요청 사항"), "chip: request set");
  await page.locator('section:has(h2:text("평가 모드"))').screenshot({ path: t.shot("step1-open.png") });
  await page.reload();
  await textarea().waitFor();
  t.ok((await toggle.getAttribute("aria-expanded")) === "true", "open state remembered after reload");
  t.ok((await textarea().inputValue()).includes("행동지원 장면"), "remembered after reload (details open when filled)");
  await chooseCard(page, /^심층면접/);
  t.ok((await visible('summary:has-text("AI에게 추가로 요청할 점") >> text=심층면접용').count()) === 1, "per-mode box (interview empty)");
  t.ok((await textarea().count()) === 0, "interview box collapsed (empty)");
  await chooseCard(page, /^수업실연/);

  t.step("2. 분석 요청에 붙음");
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  const log = await t.fake.log();
  const userText = log.at(-1).payload.contents[0].parts.map((p) => p.text || "").join("");
  t.ok(userText.includes("[선생님 요청 사항") && userText.includes("행동지원 장면을 특히 자세히 봐 줘."), "request block sent to Gemini");
  t.ok((await visible("text=AI에게 요청한 점").count()) === 1, "report shows the request in prompt summary");

  t.step("3. 요청을 바꾸면 다시 분석 가능");
  await page.click('header >> role=link[name="새 분석"s]');
  t.ok((await visible("div.sticky button").last().innerText()).includes("리포트 보기"), "unchanged → 리포트 보기");
  await textarea().fill("잘한 점도 충분히 짚어 줘.");
  t.ok((await visible('button:has-text("AI 분석 시작")').count()) === 1, "changed request → AI 분석 시작");

  t.step("4. 기록에 저장된 요청");
  await page.click('header >> role=link[name="기록"s]');
  await visible('button:has-text("열기")').first().click();
  await page.waitForURL("**/report");
  await visible("text=저장된 기록").first().waitFor();
  t.ok((await visible("text=행동지원 장면을 특히 자세히 봐 줘.").count()) === 1, "saved record shows the request it was analyzed with");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
