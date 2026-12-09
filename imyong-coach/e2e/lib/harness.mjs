// 각 테스트(spec)에 넘기는 도구 모음 t
import fs from "node:fs";
import path from "node:path";

export class AssertionError extends Error {}

export function createT({ name, base, base127, fakeUrl, browser, chromium, assets, outDir }) {
  const contexts = [];
  const browsers = [];
  const shotDir = path.join(outDir, name);
  fs.mkdirSync(shotDir, { recursive: true });

  const t = {
    name,
    /** http://localhost:포트 (평소 쓰는 주소) */
    base,
    /** http://127.0.0.1:포트 (저장소가 주소별로 나뉘는 것을 확인할 때) */
    base127,
    browser,
    chromium,
    assets,
    /** 스크린샷 저장 경로: e2e/.output/<spec>/<file> */
    shot: (file) => path.join(shotDir, file),
    /** 임시 파일 경로 (같은 폴더) */
    tmp: (file) => path.join(shotDir, file),

    ok(cond, msg) {
      if (!cond) throw new AssertionError(`FAIL: ${msg}`);
      console.log(`    ✓ ${msg}`);
    },
    step(title) {
      console.log(`  ${title}`);
    },

    fake: {
      url: fakeUrl,
      mode: (m) => fetch(`${fakeUrl}/__mode/${m}`),
      log: () => fetch(`${fakeUrl}/__log`).then((r) => r.json()),
    },

    /** 새 브라우저 창(컨텍스트) 열기. 페이지 오류는 errors에 모이고, 대화상자는 기본으로 확인 */
    async open({ viewport = { width: 1440, height: 900 }, deviceScaleFactor = 1, dialogs = "accept", contextOptions = {}, using } = {}) {
      const context = await (using ?? browser).newContext({ viewport, deviceScaleFactor, ...contextOptions });
      contexts.push(context);
      // 맥의 헤드리스 Chromium은 가짜 카메라 플래그가 있어도 getUserMedia가 끝나지 않음 → 캔버스 영상 + 사인파 소리로 대신
      // (리눅스 CI는 진짜 가짜 장치를 씀. 맥에서도 장치를 쓰려면 E2E_REAL_CAMERA=1)
      if (process.platform === "darwin" && !process.env.E2E_REAL_CAMERA) await context.addInitScript(macCameraStub);
      const page = await context.newPage();
      return { context, ...t.wrap(page, { dialogs }) };
    },

    /** 이미 있는 페이지에 오류 수집·대화상자 처리·visible() 붙이기 */
    wrap(page, { dialogs = "accept" } = {}) {
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      if (dialogs !== "none") page.on("dialog", (d) => void (dialogs === "accept" ? d.accept() : d.dismiss()).catch(() => {}));
      const visible = (sel) => page.locator(`${sel} >> visible=true`);
      return { page, errors, visible };
    },

    /** 옵션이 다른 브라우저가 필요할 때 (예: 가짜 카메라) — 끝나면 자동으로 닫힘 */
    async launch(options) {
      const b = await chromium.launch(options);
      browsers.push(b);
      return b;
    },
    /** 직접 만든 컨텍스트(예: launchPersistentContext)도 끝나면 닫기 */
    track(context) {
      contexts.push(context);
      return context;
    },

    async cleanup() {
      for (const c of contexts.reverse()) await c.close().catch(() => {});
      for (const b of browsers) await b.close().catch(() => {});
    },
  };
  return t;
}

/** 브라우저 안에서 실행: 캔버스(움직이는 막대) 영상 + 440Hz 소리 스트림을 돌려주는 getUserMedia */
function macCameraStub() {
  if (!navigator.mediaDevices) return;
  navigator.mediaDevices.getUserMedia = async (c = {}) => {
    const v = typeof c.video === "object" ? c.video : {};
    const num = (x, d) => (typeof x === "number" ? x : typeof x?.ideal === "number" ? x.ideal : d);
    const w = num(v.width, 640);
    const h = num(v.height, 480);
    const tracks = [];
    if (c.video) {
      const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const g = cv.getContext("2d");
      let x = 0;
      setInterval(() => {
        g.fillStyle = "#334155";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#94a3b8";
        g.fillRect((x = (x + 8) % w), 0, 20, h);
      }, 66);
      tracks.push(...cv.captureStream(15).getVideoTracks());
    }
    if (c.audio) {
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      const dest = ac.createMediaStreamDestination();
      osc.connect(dest);
      osc.start();
      tracks.push(...dest.stream.getAudioTracks());
    }
    return new MediaStream(tracks);
  };
}
