// 이 컴퓨터 밖 요청 차단 · Gemini 일시 오류 자동 재시도 · 무료 등급/하루 한도 안내
import http from "node:http";
import { selectVideo, chooseCard } from "../lib/app.mjs";

export const title = "요청 차단 · 자동 재시도 · 한도 안내";

export default async function run(t) {
  const port = Number(new URL(t.base).port);
  const raw = (path, headers, method = "GET") =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () => resolve({ status: res.statusCode, body }));
      });
      req.on("error", reject);
      req.end(method === "POST" ? "" : undefined);
    });

  t.step("1. 다른 사이트·다른 주소에서 온 요청 차단");
  let r = await raw("/api/gemini/config", { Host: `localhost:${port}` });
  t.ok(r.status === 200 && r.body.includes("defaultModel"), "same-machine request allowed");
  r = await raw("/api/gemini/config", { Host: `evil.example:${port}` });
  t.ok(r.status === 403, "foreign Host (DNS rebinding) rejected");
  r = await raw("/api/gemini/analyze", { Host: `localhost:${port}`, Origin: "https://evil.example", "Content-Type": "multipart/form-data; boundary=x" }, "POST");
  t.ok(r.status === 403 && r.body.includes("다른 사이트"), "cross-origin POST rejected with ndjson error");
  r = await raw("/api/gemini/upload", { Host: `localhost:${port}`, "Sec-Fetch-Site": "cross-site" }, "POST");
  t.ok(r.status === 403, "Sec-Fetch-Site cross-site rejected");
  r = await raw("/api/gemini/upload", { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}` }, "POST");
  t.ok(r.status === 200 && r.body.includes("업로드할 분석용 영상이 없습니다"), "same-origin POST passes guard");

  const { page, errors, visible } = await t.open();

  t.step("2. 무료 등급 안내");
  await page.goto(`${t.base}/`);
  await visible("text=무료 등급 키로 분석하면 Google이").waitFor();
  t.ok((await visible("text=결제를 연결한 유료 등급 키에서만 사용 가능").count()) === 1, "Neon marked paid-only in picker");

  t.step("3. 서버 혼잡(503) → 자동 재시도 후 성공");
  await t.fake.mode("busy-once");
  let before = (await t.fake.log()).length;
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await visible("text=Gemini가 혼잡해").waitFor({ timeout: 120000 });
  t.ok(true, "retry status shown to user");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  let log = await t.fake.log();
  t.ok(log.length - before === 2, `503 then success (${log.length - before} calls)`);

  t.step("4. 분당 한도(429, retry in 2.1s) → 자동 재시도 후 성공");
  await t.fake.mode("rate-once");
  before = log.length;
  await visible('button:has-text("다시 분석")').click();
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  log = await t.fake.log();
  t.ok(log.length - before === 2, "per-minute 429 retried once");

  t.step("5. 무료 등급 키로 Neon → 안내 + Hydrogen으로 바꿔 다시 분석");
  await t.fake.mode("paid-only");
  await page.click('header >> role=link[name="새 분석"s]');
  await chooseCard(page, /Neon/);
  before = log.length;
  await visible('button:has-text("AI 분석 시작")').click();
  // 모델 고르기 칸의 안내문에도 '무료 등급'이 있어, 오류 알림(role=alert) 안의 글을 기다린다
  const paidOnly = visible("[role=alert]").filter({ hasText: "무료 등급" }).first();
  await paidOnly.waitFor({ timeout: 120000 });
  const errText = await paidOnly.innerText();
  t.ok(errText.includes("'Neon' 모델을 쓸 수 없습니다") && errText.includes("Hydrogen"), "paid-only message names the model and the alternative");
  log = await t.fake.log();
  t.ok(log.length - before === 1, "paid-only not retried");
  await page.locator("[role=alert]").first().screenshot({ path: t.shot("paid-only.png") });
  await visible('button:has-text("Hydrogen(으)로 바꿔 다시 분석")').click();
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  log = await t.fake.log();
  t.ok(log.at(-1).model === "gemini-4-hydrogen", "retried with Hydrogen");
  t.ok((await page.evaluate(() => localStorage.getItem("imyong-coach:model"))) === "gemini-4-hydrogen", "Hydrogen remembered as choice");

  t.step("6. 하루 한도 → 재시도 없이 안내");
  await t.fake.mode("daily");
  before = log.length;
  await visible('button:has-text("다시 분석")').click();
  await visible("text=오늘 쓸 수 있는 Gemini 사용량을 다 썼습니다").waitFor({ timeout: 60000 });
  log = await t.fake.log();
  t.ok(log.length - before === 1, "daily quota not retried");
  t.ok((await visible('button:has-text("(으)로 바꿔 다시 분석")').count()) === 0, "no model-switch button when already on Hydrogen");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
