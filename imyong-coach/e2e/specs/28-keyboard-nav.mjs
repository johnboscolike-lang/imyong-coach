// 키보드만으로 쓰기: 모든 화면에서 Tab으로 빠짐없이 지나가고(갇히지 않음) · 포커스가 눈에 보이고 · 머리글에 가려지지 않고
//                    · '본문으로 바로 가기' · 영상 선택·모드 선택·고급 설정을 키보드로 조작
// 마우스 없이 쓰는 사람(그리고 휴대폰 블루투스 키보드·스위치 입력)이 막히지 않게 하는 점검입니다.
import { chosenValue } from "../lib/app.mjs";
export const title = "키보드만으로 쓰기(Tab 순회·포커스 표시·머리글에 안 가림·건너뛰기·조작)";

const PAGES = [
  ["/", "새 분석"],
  ["/report", "리포트"],
  ["/exam", "실전 모드"],
  ["/history", "기록"],
  ["/practice", "구간 다시 연습"],
  ["/guide", "사용 안내"],
];
const HEADER_PX = 56;

// 화면 안에서 실행 ─ Tab으로 갈 수 있어야 할 것들의 목록과, 포커스 전 겉모습을 기록
function prepare() {
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  };
  const sel = "a[href], button, input, select, textarea, summary, [tabindex]";
  // 라디오는 묶음당 한 곳만 Tab으로 가므로(나머지는 화살표) 목록에서 뺌
  const els = [...document.querySelectorAll(sel)].filter(
    (el) => !el.disabled && el.tabIndex >= 0 && el.type !== "radio" && shown(el) && !el.closest("[inert]") && el.id !== "main",
  );
  // 포커스 표시는 겉모습이 바뀌는 곳(본인, 또는 1px짜리 숨김 입력이면 감싼 label)에서 확인
  const holder = (el) => (el.tagName === "INPUT" && el.getBoundingClientRect().width <= 2 ? (el.closest("label") ?? el.parentElement ?? el) : el);
  const sig = (el) => {
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 ? `${cs.outlineStyle}${cs.outlineWidth}${cs.outlineColor}` : "-";
    return [outline, cs.boxShadow, cs.borderTopColor, cs.backgroundColor, cs.color, cs.textDecorationLine].join("|");
  };
  window.__kb = { els, before: els.map((el) => sig(holder(el))), holder, sig };
  return els.length;
}

// 지금 포커스된 것의 정보 (목록 번호 · 이름 · 포커스 표시가 보이는지 · 머리글에 가려졌는지)
function stop(headerPx) {
  const el = document.activeElement;
  const kb = window.__kb;
  if (!el || el === document.body || el === document.documentElement) return { body: true };
  const idx = kb.els.indexOf(el);
  const r = el.getBoundingClientRect();
  const name = ((el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || el.placeholder || el.tagName) + "").trim().replace(/\s+/g, " ").slice(0, 24);
  const target = kb.holder(el);
  const changed = idx >= 0 ? kb.sig(target) !== kb.before[idx] : true;
  const hiddenByHeader = r.height > 0 && r.bottom > 0 && r.top < headerPx - 1 && window.scrollY > 0 && !el.closest("header");
  return { idx, name: `${el.tagName.toLowerCase()} "${name}"`, changed, hiddenByHeader };
}

export default async function run(t) {
  // 낮은 창: 긴 화면이 스크롤되어야 '머리글에 가려지는지'를 확인할 수 있음
  const { page, errors, visible } = await t.open({ viewport: { width: 1280, height: 520 } });
  const settle = async () => {
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
  };

  for (const [path, label] of PAGES) {
    t.step(`${label} (${path}): Tab으로 끝까지`);
    await page.goto(`${t.base}${path}`);
    await settle();
    const total = await page.evaluate(prepare);

    const seen = new Set();
    const noIndicator = [];
    const covered = [];
    let prevIdx = null;
    let trapped = null;
    let cycled = false;
    for (let i = 0; i < total + 40; i++) {
      await page.keyboard.press("Tab");
      const s = await page.evaluate(stop, HEADER_PX);
      if (s.body || (s.idx >= 0 && seen.has(s.idx))) {
        cycled = true;
        break;
      }
      if (s.idx >= 0 && s.idx === prevIdx) {
        trapped = s.name; // Tab을 눌러도 같은 곳에 머무름
        break;
      }
      prevIdx = s.idx;
      if (s.idx >= 0) seen.add(s.idx);
      if (!s.changed) noIndicator.push(s.name);
      if (s.hiddenByHeader) covered.push(s.name);
    }
    const missed = await page.evaluate((seenIdx) => window.__kb.els.map((el, i) => (seenIdx.includes(i) ? null : `${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 20)}"`)).filter(Boolean), [...seen]);
    t.ok(total >= 5, `${total} focusable controls found`);
    t.ok(!trapped, `Tab never gets stuck${trapped ? `: stuck on ${trapped}` : ""}`);
    t.ok(cycled, "Tab went all the way through and came back around");
    t.ok(missed.length === 0, `every control is reachable with Tab${missed.length ? `: missed ${missed.slice(0, 5).join(", ")}` : ""}`);
    t.ok(noIndicator.length === 0, `every focused control looks different${noIndicator.length ? `: ${[...new Set(noIndicator)].slice(0, 5).join(", ")}` : ""}`);
    t.ok(covered.length === 0, `focused controls are not hidden under the header${covered.length ? `: ${covered.slice(0, 5).join(", ")}` : ""}`);
  }

  t.step("본문으로 바로 가기");
  await page.goto(`${t.base}/guide`);
  await settle();
  await page.keyboard.press("Tab");
  const skip = page.locator('a:has-text("본문으로 바로 가기")');
  t.ok(await skip.evaluate((el) => el === document.activeElement), "first Tab lands on the skip link");
  const box = await skip.boundingBox();
  t.ok(box && box.width > 40 && box.height >= 32 && box.y >= 0, `skip link is visible when focused (${Math.round(box?.width ?? 0)}x${Math.round(box?.height ?? 0)})`);
  await page.keyboard.press("Enter");
  t.ok(await page.evaluate(() => document.activeElement?.id === "main"), "Enter moves focus into the main content");
  await page.keyboard.press("Tab");
  t.ok(await page.evaluate(() => Boolean(document.activeElement?.closest("main")) && document.activeElement?.id !== "main"), "next Tab is the first control in the page, not the header");

  t.step("입력 화면 조작: 영상 고르기 · 모드 · 고급 설정");
  await page.goto(`${t.base}/`);
  await settle();
  const drop = visible('button:has-text("영상을 끌어다 놓거나")');
  for (const key of ["Enter", " "]) {
    await drop.focus();
    const [chooser] = await Promise.all([page.waitForEvent("filechooser", { timeout: 5000 }), page.keyboard.press(key)]);
    t.ok(Boolean(chooser), `${key === " " ? "Space" : key} on the upload button opens the file chooser`);
  }
  const mode = () => chosenValue(page, "평가 모드 선택");
  const before = await mode();
  await page.getByRole("radiogroup", { name: "평가 모드 선택" }).getByRole("radio", { checked: true }).focus();
  await page.keyboard.press("ArrowRight");
  const after = await mode();
  t.ok(after && after !== before, `arrow key switches the evaluation mode (${before} → ${after})`);
  await page.keyboard.press("ArrowLeft");
  t.ok((await mode()) === before, "arrow key switches back");
  const adv = visible('button[aria-expanded]:has-text("고급 설정")');
  const expanded = () => adv.getAttribute("aria-expanded");
  const was = await expanded();
  await adv.focus();
  await page.keyboard.press("Enter");
  t.ok((await expanded()) !== was, "Enter toggles 고급 설정");
  await page.keyboard.press(" ");
  t.ok((await expanded()) === was, "Space toggles it back");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
