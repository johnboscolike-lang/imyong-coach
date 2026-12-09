import { ArrowDown, LifeBuoy, Quote, Users, WandSparkles } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { ExemplarButton } from "@/components/report/ExemplarButton";
import { PracticeButton } from "@/components/report/PracticeButton";
import { exemplarFromAlternative } from "@/lib/exemplars";
import { TimestampButton } from "@/components/report/TimestampButton";
import { alternativeTarget } from "@/lib/practice/session";
import { MODE_META } from "@/lib/constants";
import type { Alternative, EvalMode } from "@/lib/schema/report";

/**
 * 만능틀 탈피 제안: 상황 → 기존 표현 → 대체 발문·답변 → 왜 더 나은지 → 학생 수준별(면접은 부분별) → 막힐 때
 * (예전 기록에는 자세한 항목이 없을 수 있어 있는 것만 보여 줌)
 */
export function AlternativeList({ alternatives, mode }: { alternatives: Alternative[]; mode: EvalMode }) {
  const altLabel = MODE_META[mode].alternativeLabel;
  const variantsTitle = mode === "demo" ? "학생 수준별 발문" : "부분별로 나눠 보기";
  const stuckTitle = mode === "demo" ? "학생이 반응하지 않으면" : "꼬리 질문이 이어지면";

  return (
    <Card>
      <CardHeader
        icon={WandSparkles}
        title="만능틀 탈피 제안"
        description={`상투적인 표현을 문제 조건과 학생 특성에 맞춘 ${altLabel}으로 바꿔 보세요.`}
      />
      <ul className="grid gap-4 p-5">
        {alternatives.map((alt, i) => (
          <li key={`${alt.at}-${i}`} className="break-inside-avoid rounded-xl border border-slate-200 p-4">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs font-semibold text-slate-500">제안 {i + 1}</span>
                {alt.context && <p className="mt-0.5 text-xs text-slate-500">상황: {alt.context}</p>}
              </div>
              <TimestampButton start={alt.at} />
            </div>

            {/* 내 답변 → 고친 답변: 휴대폰은 위아래로 겹친 카드(고친 답변이 위에 올라옴), 넓은 화면은 나란히 */}
            <div className="relative grid md:grid-cols-2 md:gap-3">
              <div className="rounded-xl bg-rose-50 px-3.5 pb-6 pt-2.5 ring-1 ring-rose-100 md:pb-2.5">
                <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-rose-700">
                  <Quote className="size-3" aria-hidden /> 내 답변 (기존 표현)
                </p>
                <p className="text-sm text-rose-950 line-through decoration-rose-300/70 decoration-1">“{alt.original}”</p>
                <p className="mt-1.5 text-xs leading-relaxed text-rose-900/90">
                  <span className="font-semibold">왜 바꿔야 할까요? </span>
                  {alt.problem}
                </p>
              </div>
              <div className="relative z-10 -mt-3 mx-1.5 rounded-xl bg-emerald-50 px-3.5 py-2.5 shadow-md shadow-emerald-900/10 ring-1 ring-emerald-200 md:mx-0 md:mt-0 md:shadow-none">
                <span className="absolute -top-3 left-1/2 grid size-6 -translate-x-1/2 place-items-center rounded-full bg-white text-emerald-600 shadow ring-1 ring-emerald-200 md:hidden" aria-hidden>
                  <ArrowDown className="size-3.5" />
                </span>
                <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <WandSparkles className="size-3" aria-hidden /> 고친 {altLabel}
                </p>
                <p className="text-[15px] font-medium leading-relaxed text-emerald-950">“{alt.alternative}”</p>
                {alt.why && (
                  <p className="mt-1.5 text-xs leading-relaxed text-emerald-900/90">
                    <span className="font-semibold">왜 더 나은가요? </span>
                    {alt.why}
                  </p>
                )}
              </div>
            </div>

            {alt.variants && alt.variants.length > 0 && (
              <div className="mt-3">
                <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-slate-600">
                  <Users className="size-3.5" aria-hidden /> {variantsTitle}
                </p>
                <ul className="space-y-1.5">
                  {alt.variants.map((v, k) => (
                    <li key={k} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                      {v.label && <span className="mb-0.5 block text-xs font-medium text-indigo-700">{v.label}</span>}
                      <span className="text-slate-800">“{v.text}”</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {alt.ifStuck && (
              <p className="mt-3 flex gap-2 rounded-lg bg-amber-50/70 px-3 py-2 text-sm leading-relaxed text-slate-800">
                <LifeBuoy className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
                <span>
                  <span className="font-medium">{stuckTitle} </span>
                  {alt.ifStuck}
                </span>
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2 print:hidden">
              <PracticeButton target={alternativeTarget(alt, mode)} />
              <ExemplarButton exemplar={exemplarFromAlternative(alt)} mode={mode} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
