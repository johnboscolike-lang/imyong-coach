// electron-builder는 extraResources에서 node_modules 폴더를 빼 버려서, 서버(Next standalone) 폴더는 포장 직후 직접 복사합니다.
const fs = require("node:fs");
const path = require("node:path");

exports.default = async function afterPack(context) {
  const { appOutDir, electronPlatformName, packager } = context;
  const resources =
    electronPlatformName === "darwin"
      ? path.join(appOutDir, `${packager.appInfo.productFilename}.app`, "Contents", "Resources")
      : path.join(appOutDir, "resources");
  const from = path.join(__dirname, "..", "server");
  const to = path.join(resources, "server");
  if (!fs.existsSync(path.join(from, "node_modules", "next"))) throw new Error("desktop/server가 준비되지 않았어요. npm run prepare-server를 먼저 실행하세요.");
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
  console.log(`  • server copied → ${path.relative(process.cwd(), to)}`);
};
