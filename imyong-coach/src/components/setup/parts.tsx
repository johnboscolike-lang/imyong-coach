import type { ReactNode } from "react";
import type { LogIn } from "lucide-react";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { Card } from "@/components/ui/Card";
import type { ConnectionTestResult } from "@/lib/ai/types";

/** AI 연결 화면(PC·웹 공통) 조각: 연결 방법 카드 · 패널 · 연결 테스트 결과 */

export function ChoiceCard(props: { id: string; icon: typeof LogIn; title: string; badge: string; children: ReactNode }) {
  const Icon = props.icon;
  return (
    <SelectableCard value={props.id} label={props.title} padding={4}>
      <span className="flex flex-col items-start gap-2">
        <span className="flex items-center gap-2.5 font-semibold text-slate-900">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
            <Icon className="size-5" aria-hidden />
          </span>
          {props.title}
        </span>
        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium leading-5 text-indigo-800">{props.badge}</span>
        <span className="text-sm leading-relaxed text-slate-600">{props.children}</span>
      </span>
    </SelectableCard>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div aria-label={title} role="region">
      <Card className="space-y-4 p-5">
        <Heading level={2} weight="semibold" className="text-lg">
          {title}
        </Heading>
        {children}
      </Card>
    </div>
  );
}

export function TestResult({ result }: { result: ConnectionTestResult | null }) {
  if (!result) return null;
  return (
    <div role={result.ok ? "status" : "alert"}>
      <Banner status={result.ok ? "success" : "error"} title={result.message} collapsible={false} />
    </div>
  );
}
