// 여러 테스트에서 쓰는 앱 조작 도우미

/** 입력 화면에서 영상 파일 고르기 */
export async function selectVideo(page, file) {
  await page.setInputFiles('input[type=file][accept^="video"]', file);
  // 같은 이름이 '지난 연습과 비교' 목록(숨은 option)에도 있을 수 있어 보이는 것만
  await page.locator(`text=${file.split("/").pop()} >> visible=true`).first().waitFor();
}

/** 'AI 분석 시작' → 리포트 화면에서 완료까지 기다리기 */
export async function analyze(page, { waitSaved = false, timeout = 180000 } = {}) {
  await page.locator('button:has-text("AI 분석 시작") >> visible=true').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout });
  if (waitSaved) await page.waitForSelector("text=기록에 저장됨", { timeout: 15000 });
}

/** 인쇄용 화면을 잠깐 그려 글자만 가져오기 */
export function printText(page) {
  return page.evaluate(() => {
    window.dispatchEvent(new Event("beforeprint"));
    const text = document.querySelector(".print-root")?.textContent ?? "";
    window.dispatchEvent(new Event("afterprint"));
    return text;
  });
}

/** 브라우저(IndexedDB)에 저장된 분석 기록 */
export function localRecords(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("imyong-coach");
        req.onsuccess = () => {
          const get = req.result.transaction("records").objectStore("records").getAll();
          get.onsuccess = () => {
            req.result.close();
            resolve(get.result);
          };
          get.onerror = reject;
        };
        req.onerror = reject;
      }),
  );
}

/** 기록 백업 파일 형식으로 감싸기 */
export const historyFile = (records) => ({ app: "imyong-coach", kind: "history", version: 1, exportedAt: new Date().toISOString(), records });

/** 기록 화면의 '기록 불러오기'로 파일 넣기 */
export async function importHistory(page, file) {
  await page.setInputFiles('input[type=file][accept="application/json,.json"]', file);
}

/** 입력 화면 1단계의 '고급 설정' 펼치기 (이미 펼쳐져 있으면 그대로) */
export async function openAdvanced(page) {
  const button = page.locator('button[aria-controls="advanced-settings"] >> visible=true');
  await button.waitFor();
  // 새로 고친 직후에는 화면이 아직 연결(hydration)되지 않아 누름이 무시될 수 있어, 펼쳐질 때까지 다시 누름
  for (let i = 0; i < 10 && (await button.getAttribute("aria-expanded")) !== "true"; i++) {
    await button.click();
    await page.waitForTimeout(300);
  }
  await page.locator("#advanced-settings >> visible=true").waitFor();
}

/** 고르기 카드(Astryx SelectableCard) 누르기 — 라디오는 카드 안에 숨어 있어서 그 카드를 누름. name: 문자열(포함) 또는 정규식 */
export async function chooseCard(page, name) {
  await page.getByRole("radio", { name }).filter({ visible: true }).first().locator("..").click();
}

/** 고르기 묶음(radiogroup 이름)에서 지금 골라져 있는 값 */
export function chosenValue(page, group) {
  return page.getByRole("radiogroup", { name: group }).getByRole("radio", { checked: true }).getAttribute("value");
}

/** 확인 창(큰 화면 Astryx AlertDialog · 휴대폰 아래 시트)에서 동작 버튼 누르기 */
export async function confirmAction(page, name) {
  const box = page.locator("[role=alertdialog], [role=dialog], dialog[open]").filter({ visible: true }).last();
  await box.waitFor();
  await box.getByRole("button", { name, exact: true }).click();
}

/** 문제 보관함 목록에서 문제 불러오기 — 입력한 내용과 다르면 뜨는 '바꿀까요?' 확인도 눌러 줌 */
export async function loadProblem(page, title) {
  await page
    .locator("li", { hasText: title })
    .filter({ visible: true })
    .getByRole("button", { name: /^(다시 )?불러오기$/ })
    .click();
  const ask = page.locator("[role=alertdialog], [role=dialog], dialog[open]").filter({ hasText: "입력한 문제를 바꿀까요?" }).filter({ visible: true });
  const done = page.locator("text=을(를) 불러왔어요").filter({ visible: true });
  await Promise.race([ask.waitFor().catch(() => {}), done.waitFor().catch(() => {})]);
  if (await ask.count()) await ask.getByRole("button", { name: "바꾸기", exact: true }).click();
  await done.waitFor();
}
