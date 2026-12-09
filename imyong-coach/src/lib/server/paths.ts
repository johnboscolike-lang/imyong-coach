import "server-only";
import path from "node:path";

/**
 * 서버가 파일을 두는 폴더.
 *  - 시작하기.bat·npm: 프로그램 폴더의 .data (지금과 같음)
 *  - 데스크톱 앱: 사용자 폴더(IMYONG_DATA_DIR, Electron이 userData 아래로 지정) — 앱 폴더는 읽기 전용이고 업데이트로 바뀌므로
 */
export function dataDir(): string {
  return process.env.IMYONG_DATA_DIR?.trim() || path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");
}

/** 데스크톱 앱(Electron)에서 실행 중인지 */
export const isDesktop = () => process.env.IMYONG_DESKTOP === "1";
