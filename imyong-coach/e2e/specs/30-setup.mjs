// AI 연결 마법사: 네 가지 길 · Claude 구독 안내 · 키 붙여넣기 → 저장 → 연결 테스트 → 샘플 문항으로 바로 연습 · 휴대폰 크기
export const title = "AI 연결 마법사 · 연결 테스트 · 샘플 연습";

export default async function run(t) {
  const { page, errors, visible } = await t.open();

  t.step("1. 네 가지 연결 방법과 Claude 구독 안내");
  await page.goto(`${t.base}/setup`);
  await visible("text=AI를 어떻게 연결할까요?").waitFor();
  for (const name of ["ChatGPT 구독으로 로그인", "OpenRouter로 로그인 (Claude 등)", "API 키 붙여넣기", "내 PC의 무료 모델"]) {
    t.ok((await page.getByRole("radio", { name: new RegExp(name.replace(/[()]/g, "\\$&")) }).count()) === 1, `choice: ${name}`);
  }
  t.ok((await visible("text=Anthropic 약관상 다른 앱에서 쓸 수 없어요").count()) === 1, "Claude subscription note");

  t.step("2. 키 붙여넣기 → 저장 → 연결 테스트(쉬운 말 결과)");
  await page.getByText("API 키 붙여넣기", { exact: true }).click(); // 카드를 누름 (라디오는 카드 안에 숨어 있음)
  await page.getByRole("textbox", { name: "키", exact: true }).fill("  bad key with spaces  ");
  await visible('button:has-text("저장")').click();
  // Astryx 입력칸은 오류 글을 화면과 화면 읽기용 알림 두 곳에 둠 → 첫 번째만
  await visible("text=빈칸·한글이 들어 있어요").first().waitFor();
  t.ok(true, "invalid key characters rejected in plain words");
  await page.getByRole("textbox", { name: "키", exact: true }).fill("fake-key-from-wizard");
  await visible('button:has-text("저장")').click();
  await visible('button:has-text("연결 테스트")').click();
  await visible("text=Gemini에 연결됐어요").waitFor({ timeout: 30_000 });
  t.ok(true, "connection test succeeded against fake Gemini");
  const settings = await (await page.request.get(`${t.base}/api/settings`)).json();
  t.ok(settings.keys.gemini === "••••zard", `masked key only (${settings.keys.gemini})`);

  t.step("3. 샘플 문항으로 바로 연습");
  await visible('button:has-text("샘플 문제로 바로 연습하기")').click();
  await page.waitForURL(`${t.base}/`);
  await visible("text=통합학급 담임교사가 학생 A의").first().waitFor();
  t.ok(true, "sample question loaded on the input screen");
  t.ok((await (await page.request.get(`${t.base}/api/settings`)).json()).onboarded === true, "onboarded saved");

  t.step("4. 휴대폰 크기: 가로 넘침 없음 · 아래 탭");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${t.base}/setup`);
  await visible("text=AI를 어떻게 연결할까요?").waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  t.ok(overflow <= 1, `no sideways scroll (${overflow}px)`);
  t.ok((await page.getByRole("navigation", { name: "주요 화면" }).count()) === 1, "bottom tab bar on phones");
  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

  // 다른 점검에 영향이 없도록 화면 설정을 지움
  await page.request.post(`${t.base}/api/settings`, { data: { geminiApiKey: "", onboarded: false }, headers: { Origin: t.base } });
}
