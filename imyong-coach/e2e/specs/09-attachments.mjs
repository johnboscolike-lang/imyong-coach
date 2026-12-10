// 문제지 여러 장 첨부: 사진 줄이기 · PDF · Ctrl+V 붙여넣기 · 형식/개수 검사 · 요청에 순서대로 포함
import fs from "node:fs";
import { selectVideo } from "../lib/app.mjs";

export const title = "문제지 사진·PDF 여러 장 첨부";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const fileInput = 'input[type=file][accept*="application/pdf"]';
  const tiles = () => page.locator('section:has(h2:text("수업 조건 입력")) ul > li');
  const photoSize = fs.statSync(t.assets.photo).size;

  t.step("1. 여러 개 첨부 (큰 사진은 줄임)");
  await page.goto(`${t.base}/`);
  await page.setInputFiles(fileInput, [t.assets.photo, t.assets.pdf]);
  await tiles().locator("img, svg").nth(1).waitFor(); // 첨부 카드 안의 미리보기 2개
  t.ok((await tiles().count()) === 2, "2 attachments listed");
  const sizes = await page.evaluate(() =>
    Promise.all([...document.querySelectorAll("section ul > li img")].map(async (img) => (await (await fetch(img.src)).blob()).size)),
  );
  t.ok(sizes[0] < photoSize * 0.6, `big photo downscaled: ${(photoSize / 1048576).toFixed(1)} MB → ${(sizes[0] / 1048576).toFixed(1)} MB`);
  t.ok((await visible("text=photo-page1.jpg").count()) === 1, "resized photo keeps .jpg name");

  t.step("2. Ctrl+V 붙여넣기 · 잘못된 형식");
  const png = fs.readFileSync(t.assets.png).toString("base64");
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "capture-page2.png", { type: "image/png" }));
    document.querySelector("#prompt-text").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, png);
  // 첨부 카드(tiles) 안에서만 기다림 — 화면 전체의 `section ul > li`는 다른 목록(고급 설정의 상태 설명 등)까지 세어 붙여넣기가 끝나기 전에 통과해 버림
  await tiles().nth(2).waitFor({ timeout: 5000 }).catch(() => {});
  t.ok((await tiles().count()) === 3, "pasted screenshot attached");
  await page.setInputFiles(fileInput, [t.assets.txt]);
  await visible("text=사진이나 PDF가 아니라서 뺐어요").waitFor();
  t.ok((await tiles().count()) === 3, "text file rejected with message");
  await page.locator('section:has(h2:text("수업 조건 입력"))').screenshot({ path: t.shot("attachments.png") });

  t.step("3. 분석 요청에 모두 담김");
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  const log = await t.fake.log();
  const parts = log.at(-1).payload.contents[0].parts;
  const inline = parts.filter((p) => p.inlineData).map((p) => p.inlineData.mimeType);
  t.ok(JSON.stringify(inline) === '["image/jpeg","application/pdf","image/png"]', `inline parts in order: ${inline.join(", ")}`);
  const text = parts.map((p) => p.text || "").join("");
  t.ok(text.includes("사진·캡처 2장, PDF 1개") && text.includes("모든 장을 빠짐없이 읽고"), "prompt tells model to read all sheets");
  t.ok((await visible("text=입력한 수업 조건").count()) === 1 && (await page.locator("aside ul > li").count()) === 3, "report prompt summary shows 3 attachments");

  t.step("4. 같은 입력 판단 · 하나 빼면 다시 분석");
  await page.click('header >> role=link[name="새 분석"s]');
  await page.waitForTimeout(400);
  t.ok((await visible("div.sticky button").last().innerText()).includes("리포트 보기"), "unchanged → 리포트 보기");
  await visible('button[aria-label="문제지 3 삭제"]').click();
  t.ok((await tiles().count()) === 2 && (await visible("div.sticky button").last().innerText()).includes("AI 분석 시작"), "removed one → AI 분석 시작");

  t.step("5. 서버 검사: 7개 → 거부, 이상한 형식 → 거부");
  const payload = JSON.stringify({ mode: "demo", promptText: "", durationSec: 40, timeLimits: null, model: null, file: { uri: "x", mimeType: "video/mp4" } });
  const form = new FormData();
  form.append("payload", payload);
  for (let i = 0; i < 7; i++) form.append("files", new Blob([fs.readFileSync(t.assets.png)], { type: "image/png" }), `c${i}.png`);
  t.ok((await (await fetch(`${t.base}/api/gemini/analyze`, { method: "POST", body: form })).text()).includes("6개까지 첨부할 수 있어요"), "server rejects 7 attachments");
  const form2 = new FormData();
  form2.append("payload", payload);
  form2.append("files", new Blob(["hello"]), "notes.txt");
  t.ok((await (await fetch(`${t.base}/api/gemini/analyze`, { method: "POST", body: form2 })).text()).includes("첨부할 수 없는 형식"), "server rejects non image/pdf");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
