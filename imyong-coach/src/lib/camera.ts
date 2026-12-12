import { useEffect } from "react";

/**
 * 카메라 녹화 공용 도우미 (웹캠 녹화 · 구간 연습 · 실전 모드가 함께 씀)
 *  - 앞/뒤 카메라 선택, 오류 안내 문구(휴대폰에서도 알아듣게), 녹화 중 화면 꺼짐 방지
 */

export type Facing = "user" | "environment";

export function cameraConstraints(facing: Facing = "user"): MediaStreamConstraints {
  return {
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: facing },
    audio: { echoCancellation: true, noiseSuppression: true },
  };
}

/**
 * 녹화 화질(비트레이트). 휴대폰은 올리는 망이 느리고 저장 공간이 작아서 가볍게:
 * 20분 기준 휴대폰 약 150MB, 컴퓨터 약 300MB. AI 분석에는 휴대폰 화질로도 충분함.
 */
export function videoBitrate(phone: boolean): number {
  return phone ? 1_000_000 : 2_000_000;
}

/** 카메라를 못 쓰는 환경이면 그 이유(휴대폰에서 http 주소로 열었을 때 등)를, 쓸 수 있으면 null */
export function cameraUnavailableReason(): string | null {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return "이 주소(http://…)에서는 브라우저가 카메라를 막아요. 컴퓨터에서는 http://localhost:3000 으로 열고, 휴대폰에서는 '휴대폰 카메라로 찍기'로 찍은 영상을 올려 주세요.";
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    return "이 브라우저에서는 카메라 녹화를 쓸 수 없어요. 최신 Chrome·Edge·Safari로 열거나 영상 파일을 올려 주세요.";
  }
  return null;
}

export function describeCameraError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "카메라·마이크 권한이 거부되었어요. 주소창 옆 자물쇠(또는 설정)에서 카메라·마이크를 '허용'으로 바꾼 뒤 다시 시도해 주세요.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "사용할 수 있는 카메라나 마이크를 찾지 못했어요.";
    case "NotReadableError":
    case "AbortError":
      return "다른 앱(줌, 팀즈, 기본 카메라 앱 등)이 카메라를 쓰고 있는지 확인해 주세요.";
    default:
      return "카메라를 켜지 못했어요. 브라우저 권한과 장치 연결을 확인해 주세요.";
  }
}

/** 이 기기에 카메라가 2개 이상(앞·뒤)인지 */
export async function hasMultipleCameras(): Promise<boolean> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === "videoinput").length > 1;
  } catch {
    return false;
  }
}

/**
 * active인 동안 화면이 꺼지지 않게 합니다(Screen Wake Lock). 휴대폰은 몇십 초만 만지지 않아도
 * 화면이 꺼지면서 녹화가 끊기기 때문. 지원하지 않는 브라우저에서는 조용히 넘어갑니다.
 * 다른 앱을 다녀오면 브라우저가 잠금을 풀어 버리므로 화면으로 돌아올 때 다시 겁니다.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (cancelled) void next.release().catch(() => {});
        else lock = next;
      } catch {
        /* 절전 모드·권한 정책 등으로 거부 — 녹화에는 영향 없음 */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
