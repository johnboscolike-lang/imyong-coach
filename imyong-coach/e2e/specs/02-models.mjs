// 모델 선택: Hydrogen·Neon만, .env의 목록에 없는 모델(argon)은 무시 (실행기가 GEMINI_MODEL=gemini-4-argon으로 켬)
import { analyze, selectVideo, chosenValue } from "../lib/app.mjs";

export const title = "모델 선택지 · 목록에 없는 모델 무시";

export default async function run(t) {
  const cfg = await (await fetch(`${t.base}/api/gemini/config`)).json();
  t.ok(JSON.stringify(cfg.options.map((o) => o.id)) === '["gemini-4-hydrogen","gemini-4-neon"]', `options only Hydrogen/Neon: ${cfg.options.map((o) => o.label).join(", ")}`);
  t.ok(cfg.defaultModel === "gemini-4-hydrogen" && cfg.ignoredModel === "gemini-4-argon", "env argon ignored, default Hydrogen");

  const { page, context, errors } = await t.open();
  await context.addInitScript(() => {
    try {
      localStorage.setItem("imyong-coach:model", "gemini-4-argon");
    } catch {}
  });
  await page.goto(`${t.base}/`);
  const models = page.getByRole("radiogroup", { name: "분석 모델 선택" });
  await models.waitFor();
  t.ok((await models.getByRole("radio").count()) === 2, "picker shows 2 options");
  t.ok((await chosenValue(page, "분석 모델 선택")) === "gemini-4-hydrogen", "saved argon choice falls back to Hydrogen");
  t.ok((await page.locator("text=목록에 없는 모델이라 쓰지 않아요").count()) === 1, "small note about ignored env model");
  t.ok((await models.getByRole("radio", { name: /Argon/ }).count()) === 0, "no Argon option");

  await selectVideo(page, t.assets.video);
  await analyze(page);
  const log = await t.fake.log();
  t.ok(log.at(-1).model === "gemini-4-hydrogen", "request used Hydrogen");
  t.ok(log.at(-1).key === "fake-key", "server sent the configured key (never from the browser)");
  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
