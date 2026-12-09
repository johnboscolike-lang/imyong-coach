import { useSyncExternalStore } from "react";

/** 휴대폰 너비(Tailwind sm 미만, 640px)인지 — 서버 렌더에서는 false */
const QUERY = "(max-width: 639px)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
export const useIsPhone = () => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);

/** 손가락 화면(터치가 주 입력)인지 — 서버 렌더에서는 false */
const TOUCH = "(pointer: coarse)";
const subscribeTouch = (cb: () => void) => {
  const mq = window.matchMedia(TOUCH);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
export const useIsTouch = () => useSyncExternalStore(subscribeTouch, () => window.matchMedia(TOUCH).matches, () => false);
