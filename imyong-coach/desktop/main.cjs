// 임용 2차 AI 코치 — 데스크톱 앱 (Electron)
// 앱 안에 서버(Next standalone)를 함께 넣어, 설치 후 더블클릭만으로 실행됩니다. Node.js·명령어 설치 불필요.
//  - 서버는 이 컴퓨터(127.0.0.1)에서만 열림. AI 키·ChatGPT 토큰은 서버 프로세스(로컬)에만 있고 화면(렌더러)으로 가지 않음
//  - 암호화 키는 OS 보안 저장소(safeStorage: macOS 키체인 / Windows DPAPI)로 보호
//  - 로그인(ChatGPT·OpenRouter)은 기본 브라우저로 열림 (공식 문서가 권하는 방식)
const { app, BrowserWindow, Menu, safeStorage, session, shell, dialog } = require("electron");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

// 기록(브라우저 저장소)은 주소(포트)마다 따로라서 항상 같은 포트를 씀
const PORTS = [3210, 3211, 3212, 3213, 3214];
// 실행마다 새로 만드는 표: 그 포트의 서버가 이 앱이 띄운 서버인지 확인 (다른 프로그램이 먼저 가로챈 경우 방지)
const LAUNCH_TOKEN = crypto.randomBytes(24).toString("base64url");
const LAUNCH_HASH = crypto.createHash("sha256").update(LAUNCH_TOKEN).digest("hex");
let server = null;
let win = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

const freePort = (port) =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });

/**
 * OS 보안 저장소로 감싼 서버용 암호화 키 (처음 한 번 만들고 계속 씀).
 * 주의: 앱 내부 이름(productName)은 영문이어야 함 — 한글 이름이면 Electron 45가 시작하자마자 멈춤(맥에서 확인). 화면 이름은 한글.
 */
async function secretKey(dir) {
  const file = path.join(dir, "secret.bin");
  const secure = await safeStorage.isAsyncEncryptionAvailable();
  if (fs.existsSync(file)) {
    const buf = fs.readFileSync(file);
    if (!secure) return buf.toString("utf8");
    try {
      const r = await safeStorage.decryptStringAsync(buf);
      return typeof r === "string" ? r : r.result;
    } catch {
      /* 다른 계정·기기에서 옮겨 온 파일 → 새로 만듦 (저장한 키는 다시 넣어야 함) */
    }
  }
  const key = crypto.randomBytes(32).toString("base64url");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, secure ? await safeStorage.encryptStringAsync(key) : key, { mode: 0o600 });
  return key;
}

const ready = (port) =>
  new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/api/session", headers: { Host: `127.0.0.1:${port}` }, timeout: 2000 }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => {
        try {
          resolve(res.statusCode === 200 && JSON.parse(body).launch === LAUNCH_HASH);
        } catch {
          resolve(false);
        }
      });
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => (req.destroy(), resolve(false)));
  });

async function startServer() {
  let port = null;
  for (const p of PORTS) if (await freePort(p)) { port = p; break; }
  if (!port) throw new Error("3210~3214번 포트가 모두 사용 중이에요. 컴퓨터를 다시 시작한 뒤 실행해 주세요.");
  const userData = app.getPath("userData");
  const dataDir = path.join(userData, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const serverDir = app.isPackaged ? path.join(process.resourcesPath, "server") : path.join(__dirname, "server");
  const logFile = fs.openSync(path.join(userData, "server.log"), "w");
  server = spawn(process.execPath, [path.join(serverDir, "server.js")], {
    cwd: serverDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      IMYONG_DESKTOP: "1",
      IMYONG_DATA_DIR: dataDir,
      IMYONG_SECRET_KEY: await secretKey(userData),
      IMYONG_APP_VERSION: app.getVersion(),
      IMYONG_LAUNCH_TOKEN: LAUNCH_TOKEN,
    },
    stdio: ["ignore", logFile, logFile],
    windowsHide: true,
  });
  server.on("exit", (code) => {
    if (!app.isQuitting) dialog.showErrorBox("임용 2차 AI 코치", `앱 서버가 멈췄어요 (코드 ${code}). 앱을 다시 실행해 주세요.\n기록: ${path.join(userData, "server.log")}`);
  });
  for (let i = 0; i < 120; i++) {
    if (await ready(port)) return port;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("앱 서버가 60초 안에 켜지지 않았어요.");
}

// 확인한 주소 그대로(127.0.0.1)만 앱 화면으로 봄 — 'localhost'는 IPv6(::1)로 다른 프로그램에 갈 수 있어 쓰지 않음
function isOwn(url, port) {
  try {
    const u = new URL(url);
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && u.port === String(port) && !u.pathname.startsWith("/api/ai/");
  } catch {
    return false;
  }
}

/** 앱 밖 주소는 기본 브라우저로 — http·https만 (file:·smb: 등 다른 형식은 열지 않음) */
function openOutside(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "https:" || u.protocol === "http:") void shell.openExternal(u.toString());
  } catch {
    /* 잘못된 주소는 무시 */
  }
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    title: "임용 2차 AI 코치",
    autoHideMenuBar: true,
    backgroundColor: "#f8fafc",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  await win.loadFile(path.join(__dirname, "loading.html"));
  let port;
  try {
    port = await startServer();
  } catch (err) {
    dialog.showErrorBox("임용 2차 AI 코치", String(err && err.message ? err.message : err));
    app.quit();
    return;
  }
  // 앱 밖 주소(로그인·키 발급·안내)는 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isOwn(url, port)) openOutside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!isOwn(url, port)) {
      e.preventDefault();
      openOutside(url);
    }
  });
  // 카메라·마이크(녹화), 클립보드(오류 정보 복사), 폴더 선택(드라이브 동기화)만 허용
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
    const ok = ["media", "clipboard-sanitized-write", "fullscreen", "fileSystem"].includes(permission) && isOwn(details.requestingUrl || wc.getURL(), port);
    cb(ok);
  });
  await win.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      { label: "편집", submenu: [{ role: "undo", label: "실행 취소" }, { role: "redo", label: "다시 실행" }, { type: "separator" }, { role: "cut", label: "잘라내기" }, { role: "copy", label: "복사" }, { role: "paste", label: "붙여넣기" }, { role: "selectAll", label: "모두 선택" }] },
      { label: "보기", submenu: [{ role: "reload", label: "새로 고침" }, { role: "resetZoom", label: "원래 크기" }, { role: "zoomIn", label: "크게" }, { role: "zoomOut", label: "작게" }, { type: "separator" }, { role: "togglefullscreen", label: "전체 화면" }] },
      { label: "도움말", submenu: [{ label: "사용 안내 (GitHub)", click: () => shell.openExternal("https://github.com/johnboscolike-lang/imyong-coach#readme") }, { label: "데이터 폴더 열기", click: () => shell.openPath(app.getPath("userData")) }] },
    ]),
  );
  void createWindow();
});

app.on("before-quit", () => {
  app.isQuitting = true;
  if (server && !server.killed) server.kill();
});
app.on("window-all-closed", () => app.quit());
