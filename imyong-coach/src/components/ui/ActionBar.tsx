import clsx from "clsx";

/**
 * 다음 할 일 버튼 막대: 휴대폰은 엄지가 닿는 아래(탭 막대 바로 위)에 붙고, 큰 화면은 화면 아래 4에 떠 있음.
 * 한 화면에 하나만 — 그 화면의 주된 동작(분석 시작·실전 시작·구상 끝)을 담음.
 */
export function ActionBar({ children, className, label }: { children: React.ReactNode; className?: string; label: string }) {
  return (
    <div role="region" aria-label={label} className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 sm:bottom-4 print:hidden">
      <div
        className={clsx(
          "flex items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg shadow-slate-900/5 backdrop-blur-xl sm:p-4",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
