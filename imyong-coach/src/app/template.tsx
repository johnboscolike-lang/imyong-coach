"use client";

import { useEffect } from "react";
import { motion } from "motion/react";

/** 처음 연 화면은 바로 보이게(서버 그림 그대로), 그 뒤 화면을 옮길 때만 움직임 */
let firstPaint = true;

/** 화면을 옮길 때마다 새로 그려지는 겉: 살짝 떠오르며 나타남 (동작 줄이기면 MotionConfig가 움직임을 끔) */
export default function Template({ children }: { children: React.ReactNode }) {
  const initial = firstPaint ? false : { opacity: 0, y: 8 };
  useEffect(() => {
    firstPaint = false;
  }, []);
  return (
    <motion.div initial={initial} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}
