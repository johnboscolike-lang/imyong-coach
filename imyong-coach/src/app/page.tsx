import { AnalysisInputForm } from "@/components/input/AnalysisInputForm";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 pb-8 pt-6 sm:px-6 sm:pt-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">연습 영상 AI 분석</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-600 sm:text-base">
          심층면접·수업실연 연습 영상을 올리면 채점표 점수와 장면별 피드백, 다음 연습에서 집중할 점을 받아볼 수 있어요.
        </p>
        {/* 휴대폰: 한 줄로 옆으로 밀어 보기(화면 끝까지), 큰 화면: 줄바꿈 */}
        <ol
          aria-label="연습 흐름"
          className="-mx-4 mt-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-4 pb-1 text-xs font-medium text-slate-600 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:text-sm"
        >
          {["시험 유형 고르기", "문제 넣기 (샘플·보관함·사진)", "녹화·업로드 (휴대폰 가능)", "채점표 피드백 · 꼬리 질문", "기록·다시 연습"].map((s, i) => (
            <li key={s} className="flex shrink-0 snap-start items-center gap-1">
              <span className="flex items-center gap-1.5 rounded-full bg-white py-1.5 pl-1.5 pr-3 ring-1 ring-slate-200">
                <span className="grid size-5 place-items-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{i + 1}</span>
                {s}
              </span>
              {i < 4 && <span aria-hidden className="text-slate-400">→</span>}
            </li>
          ))}
        </ol>
      </div>
      <AnalysisInputForm />
    </div>
  );
}
