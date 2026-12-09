import type { LucideIcon } from "lucide-react";
import { Card as AstryxCard } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";

/** 카드: Astryx Card(임용 테마의 바탕·선·모서리). 화면 읽기·인쇄·점검이 쓰는 <section> 구획은 그대로 */
export function Card({
  className,
  outerClassName,
  children,
  id,
}: {
  className?: string;
  /** 바깥 구획에 붙일 위치 클래스 (sticky·scroll-margin) */
  outerClassName?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={outerClassName}>
      <AstryxCard padding={0} elevation="low" className={className}>
        {children}
      </AstryxCard>
    </section>
  );
}

export function CardHeader({
  icon: Icon,
  title,
  description,
  step,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  step?: number;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        {step !== undefined ? (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
            {step}
          </span>
        ) : Icon ? (
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
        <div className="min-w-0">
          <Heading level={2} weight="semibold">
            {title}
          </Heading>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
