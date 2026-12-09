/** 화면에서 고른 분석 모델을 이 컴퓨터에 기억 (브라우저 전용) */
const STORAGE_KEY = "imyong-coach:model";

export function loadSavedModel(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveModelChoice(id: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* 사생활 보호 모드 등 */
  }
}

/** 채점 엔진 선택도 이 컴퓨터에 기억 */
const ENGINE_KEY = "imyong-coach:engine";

export function loadSavedEngine(): string | null {
  try {
    return window.localStorage.getItem(ENGINE_KEY);
  } catch {
    return null;
  }
}

export function saveEngine(id: string) {
  try {
    window.localStorage.setItem(ENGINE_KEY, id);
  } catch {
    /* 사생활 보호 모드 등 */
  }
}

/** 점수 안정화(두 번 채점해 평균) 켜짐 여부도 이 컴퓨터에 기억 */
const STABILIZE_KEY = "imyong-coach:stabilize";

export function loadStabilize(): boolean {
  try {
    return window.localStorage.getItem(STABILIZE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveStabilize(on: boolean) {
  try {
    window.localStorage.setItem(STABILIZE_KEY, on ? "1" : "0");
  } catch {
    /* 사생활 보호 모드 등 */
  }
}
