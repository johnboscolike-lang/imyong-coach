import { AnalysisInputForm } from "@/components/input/AnalysisInputForm";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">연습 영상 AI 분석</h1>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          심층면접·수업실연 연습 영상을 올리면 채점표 점수와 장면별 피드백, 다음 연습에서 집중할 점을 받아볼 수 있어요.
        </p>
        <ol aria-label="연습 흐름" className="mt-4 flex flex-wrap gap-x-1 gap-y-2 text-xs font-medium text-slate-600 sm:text-sm">
          {["① 시험 유형 고르기", "② 문제 넣기 (샘플·보관함·사진)", "③ 녹화·업로드 (휴대폰 가능)", "④ 채점표 피드백 · 꼬리 질문", "⑤ 기록·다시 연습"].map((s, i) => (
            <li key={s} className="flex items-center gap-1">
              <span className="rounded-full bg-white px-2.5 py-1 ring-1 ring-slate-200">{s}</span>
              {i < 4 && <span aria-hidden className="text-slate-400">→</span>}
            </li>
          ))}
        </ol>
      </div>
      <AnalysisInputForm />
    </div>
  );
}
