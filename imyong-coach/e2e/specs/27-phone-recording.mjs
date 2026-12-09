// 휴대폰 녹화: 카메라 앱으로 바로 찍기 버튼 · 앞/뒤 카메라 전환 · 시작 전 준비 시간 · 화면 꺼짐 방지
//            · 세로 영상 비율 · 전화·앱 전환으로 녹화가 끊겼을 때 안내 · http 주소 안내
export const title = "휴대폰 녹화(카메라 앱 · 앞뒤 전환 · 준비 시간 · 꺼짐 방지 · 세로 영상 · 끊김 안내)";

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, contextOptions: { isMobile: true, hasTouch: true } };
const FAKE_CAM = ["--use-fake-ui-for-media-stream"];

// 페이지가 열리기 전에 넣는 스크립트: 화면 꺼짐 방지 호출과 카메라 요청을 기록
function spy() {
  window.__wl = [];
  window.__streams = [];
  window.__gum = [];
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: {
      request: async () => {
        window.__wl.push("request");
        let released = false;
        return {
          get released() {
            return released;
          },
          release: async () => {
            released = true;
            window.__wl.push("release");
          },
          addEventListener() {},
        };
      },
    },
  });
  const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    window.__gum.push(JSON.stringify(c.video?.facingMode ?? null));
    const s = await orig(c);
    window.__streams.push(s);
    return s;
  };
}

// 휴대폰을 세로로 든 것처럼 360x640 영상을 내놓는 카메라 (소리는 가짜 마이크 그대로)
function portraitCamera() {
  window.__streams = [];
  const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => {
    const real = await orig(c);
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 640;
    const g = canvas.getContext("2d");
    let n = 0;
    setInterval(() => {
      n += 5;
      g.fillStyle = `hsl(${n % 360} 60% 50%)`;
      g.fillRect(0, 0, 360, 640);
    }, 100);
    const out = canvas.captureStream(15);
    real.getAudioTracks().forEach((a) => out.addTrack(a));
    real.getVideoTracks().forEach((v) => v.stop());
    window.__streams.push(out);
    return out;
  };
}

// 화면이 옆으로 넓어지지 않았는지 (휴대폰 모의 화면은 넘치면 화면 폭을 늘려 버리므로 390과 비교)
const fitsPhone = (page) => page.evaluate(() => document.documentElement.scrollWidth <= 390);

export default async function run(t) {
  const two = await t.launch({ args: ["--use-fake-device-for-media-stream=device-count=2", ...FAKE_CAM] });
  const one = await t.launch({ args: ["--use-fake-device-for-media-stream", ...FAKE_CAM] });

  /* 1 ─ 카메라 앱으로 바로 찍기 (터치 화면에서만) */
  t.step("1. 휴대폰에는 '휴대폰 카메라로 찍기'가 보이고, 컴퓨터에는 보이지 않음");
  {
    const { page, errors, visible } = await t.open({ ...PHONE, using: one });
    await page.goto(`${t.base}/`);
    const btn = visible('button:has-text("휴대폰 카메라로 찍기")');
    await btn.waitFor();
    const box = await btn.boundingBox();
    t.ok(box.height >= 44, `camera-app button is easy to tap (${Math.round(box.height)}px)`);
    const attrs = await page.locator('input[capture]').evaluate((el) => ({ accept: el.accept, type: el.type }));
    t.ok(attrs.type === "file" && attrs.accept === "video/*", `capture input accepts any video ${JSON.stringify(attrs)}`);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), btn.click()]);
    await chooser.setFiles(t.assets.video);
    await visible("video").waitFor({ timeout: 15000 });
    t.ok((await visible("text=/\\.(mp4|mov|webm)/").count()) >= 1, "captured file shows up like an upload");
    t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

    const desktop = await t.open({ using: one });
    await desktop.page.goto(`${t.base}/`);
    await desktop.visible('button:has-text("영상을 끌어다 놓거나")').waitFor();
    t.ok((await desktop.visible('button:has-text("휴대폰 카메라로 찍기")').count()) === 0, "hidden on a computer (mouse)");
  }

  /* 2 ─ 카메라가 하나뿐이면 전환 버튼 없음 */
  t.step("2. 카메라가 하나뿐이면 앞/뒤 전환 버튼이 없음");
  {
    const { page, visible } = await t.open({ ...PHONE, using: one });
    await page.goto(`${t.base}/`);
    await visible('[role=tab]:has-text("웹캠 녹화")').click();
    await page.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).waitFor();
    t.ok(await fitsPhone(page), "camera-off card fits the phone width (no sideways scroll)");
    const idle = await page.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).evaluate((el) => el.closest("div.relative").getBoundingClientRect().height);
    t.ok(idle >= 200, `camera-off card is tall enough for its text (${Math.round(idle)}px)`);
    await page.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).click();
    await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).waitFor();
    await page.waitForTimeout(600);
    t.ok(await fitsPhone(page), "camera preview fits the phone width");
    t.ok((await page.locator('button[aria-label$="카메라로 바꾸기"]').count()) === 0, "no switch button with one camera");
  }

  /* 3~6 ─ 카메라 두 개짜리 휴대폰 */
  const { context, page, errors, visible } = await t.open({ ...PHONE, using: two });
  await context.addInitScript(spy);
  await page.goto(`${t.base}/`);
  await visible('[role=tab]:has-text("웹캠 녹화")').click();
  await page.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).waitFor();

  t.step("3. 앞/뒤 카메라 전환 (뒤쪽은 거울 반전 없음)");
  t.ok(await fitsPhone(page), "preview with the switch button fits the phone width");
  const sw = page.locator('button[aria-label="뒤쪽 카메라로 바꾸기"]');
  await sw.waitFor({ timeout: 5000 });
  const swBox = await sw.boundingBox();
  t.ok(swBox.width >= 44 && swBox.height >= 44, `switch button is easy to tap (${Math.round(swBox.width)}x${Math.round(swBox.height)})`);
  // Tailwind v4의 좌우 반전은 transform이 아니라 scale 속성(-100% 1)으로 적용됨
  const flipped = () => page.locator("video").first().evaluate((v) => getComputedStyle(v).scale.startsWith("-"));
  t.ok(await flipped(), "front camera preview is mirrored");
  t.ok(await visible("text=미리보기는 거울처럼 보여요").count(), "mirror hint shown for the front camera");
  await sw.click();
  await page.locator('button[aria-label="앞쪽 카메라로 바꾸기"]').waitFor({ timeout: 10000 });
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v && v.videoWidth > 0 && v.readyState >= 2;
  });
  const gum = await page.evaluate(() => window.__gum);
  t.ok(gum.length === 2 && gum[0] === '"user"' && gum[1] === '"environment"', `asked for front then back camera ${JSON.stringify(gum)}`);
  t.ok(!(await flipped()), "back camera preview is not mirrored");
  t.ok((await visible("text=미리보기는 거울처럼 보여요").count()) === 0, "mirror hint hidden for the back camera");
  await page.locator('button[aria-label="앞쪽 카메라로 바꾸기"]').click();
  await page.locator('button[aria-label="뒤쪽 카메라로 바꾸기"]').waitFor({ timeout: 10000 });
  t.ok(await flipped(), "switching back mirrors again");

  t.step("4. 화면 꺼짐 방지: 카메라가 켜진 동안 요청 → 끄면 해제");
  const wl1 = await page.evaluate(() => window.__wl);
  t.ok(wl1.includes("request"), `wake lock requested while the camera is on ${JSON.stringify(wl1)}`);
  const startBox = await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).boundingBox();
  t.ok(startBox.height >= 44, `record button is easy to tap (${Math.round(startBox.height)}px)`);
  await page.getByRole("button", { name: "카메라 끄기", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).waitFor();
  await page.waitForTimeout(300);
  const wl2 = await page.evaluate(() => window.__wl);
  const count = (arr, k) => arr.filter((x) => x === k).length;
  t.ok(count(wl2, "release") === count(wl2, "request"), `every request released after the camera is off ${JSON.stringify(wl2)}`);

  t.step("5. 시작 전 준비 시간 3초/10초 (고른 값은 기억)");
  await page.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).waitFor();
  const pressed = (label) => page.getByRole("button", { name: label, exact: true, pressed: true }).count();
  t.ok((await pressed("3초")) === 1, "3 seconds is the default");
  await page.getByRole("button", { name: "10초", exact: true }).click();
  t.ok((await pressed("10초")) === 1, "10 seconds can be chosen");
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).click();
  await page.locator('span.tabular-nums:text-is("10")').waitFor({ timeout: 2000 });
  t.ok(true, "countdown starts from 10");
  await page.getByRole("button", { name: "카운트다운 취소", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).waitFor();
  await page.reload();
  await visible('[role=tab]:has-text("웹캠 녹화")').click();
  await page.getByRole("button", { name: "카메라 켜기", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).waitFor();
  t.ok((await pressed("10초")) === 1, "10 seconds is remembered after reload");
  await page.getByRole("button", { name: "3초", exact: true }).click();
  t.ok((await pressed("3초")) === 1, "back to 3 seconds");

  t.step("6. 녹화 중 카메라가 끊기면(전화·앱 전환) 지금까지의 영상 저장 + 안내");
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "녹화 종료", exact: true }).filter({ visible: true }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__streams.at(-1).getTracks().forEach((tr) => tr.stop()));
  await visible('button:has-text("다시 녹화")').waitFor({ timeout: 15000 });
  t.ok((await visible("text=녹화가 중간에 멈춰서").count()) === 1, "interruption notice shown");
  t.ok((await visible('button:has-text("녹화 영상 저장")').count()) === 1, "what was recorded is kept and can be saved");
  const wl3 = await page.evaluate(() => window.__wl);
  t.ok(count(wl3, "release") === count(wl3, "request"), `wake lock released after the recording ended ${JSON.stringify(wl3)}`);
  // 직접 종료하면 안내가 뜨지 않아야 함
  await visible('button:has-text("다시 녹화")').click();
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).waitFor();
  await page.getByRole("button", { name: "녹화 시작", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "녹화 종료", exact: true }).filter({ visible: true }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "녹화 종료", exact: true }).filter({ visible: true }).click();
  await visible('button:has-text("다시 녹화")').waitFor({ timeout: 15000 });
  t.ok((await page.locator("text=녹화가 중간에 멈춰서").count()) === 0, "no interruption notice after a normal stop");
  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

  /* 7 ─ 세로로 든 휴대폰: 미리보기·재생이 세로 비율 */
  t.step("7. 세로 영상: 미리보기와 재생 화면이 영상 비율을 따라감 (화면 높이의 70% 이내)");
  {
    const { context: pctx, page: pp, errors: pe, visible: pv } = await t.open({ ...PHONE, using: one });
    await pctx.addInitScript(portraitCamera);
    await pp.goto(`${t.base}/`);
    await pv('[role=tab]:has-text("웹캠 녹화")').click();
    await pv('button:has-text("카메라 켜기")').click();
    await pv('button:has-text("녹화 시작")').waitFor();
    await pp.waitForFunction(() => {
      const v = document.querySelector("video");
      return v && v.videoWidth === 360 && v.videoHeight === 640;
    });
    await pp.waitForTimeout(300);
    const prev = await pp.locator("video").first().boundingBox();
    t.ok(prev.height > prev.width, `portrait preview is taller than wide (${Math.round(prev.width)}x${Math.round(prev.height)})`);
    t.ok(Math.abs(prev.width / prev.height - 360 / 640) < 0.02, `preview keeps the camera ratio (${(prev.width / prev.height).toFixed(3)})`);
    t.ok(prev.height <= 844 * 0.7 + 1, "preview is not taller than 70% of the screen");
    await pp.locator('button:has-text("녹화 시작")').first().click();
    await pv('button:has-text("녹화 종료")').waitFor({ timeout: 10000 });
    await pp.waitForTimeout(1500);
    await pv('button:has-text("녹화 종료")').click();
    await pv('button:has-text("다시 녹화")').waitFor({ timeout: 15000 });
    const play = await pp.locator("video[controls]").boundingBox();
    t.ok(play.height > play.width && Math.abs(play.width / play.height - 360 / 640) < 0.02, `playback keeps the portrait ratio (${Math.round(play.width)}x${Math.round(play.height)})`);
    t.ok(play.height <= 844 * 0.7 + 1, "playback is not taller than 70% of the screen");
    t.ok(pe.length === 0, `no page errors ${JSON.stringify(pe)}`);
  }

  /* 8 ─ http 주소(휴대폰에서 컴퓨터 주소로 접속)에서는 카메라가 막힘 → 안내 */
  t.step("8. 카메라를 쓸 수 없는 주소(http)에서는 이유와 대안을 알려 줌");
  {
    const { context: sctx, page: sp, visible: sv } = await t.open({ ...PHONE, using: one });
    await sctx.addInitScript(() => Object.defineProperty(window, "isSecureContext", { value: false }));
    await sp.goto(`${t.base}/`);
    await sv('[role=tab]:has-text("웹캠 녹화")').click();
    await sv('button:has-text("카메라 켜기")').click();
    const alert = sv('p[role=alert]');
    await alert.waitFor();
    const msg = await alert.innerText();
    t.ok(msg.includes("http") && msg.includes("휴대폰 카메라로 찍기"), `explains the reason and the alternative: ${msg}`);
    t.ok(!msg.includes("localhost로 접속해 주세요"), "no jargon-only hint");
  }
}
