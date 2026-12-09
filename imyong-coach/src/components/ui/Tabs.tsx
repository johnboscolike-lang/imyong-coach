"use client";

import { Fragment } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Tab, TabList } from "@astryxdesign/core/TabList";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  /** "more": 자주 보지 않는 탭 — 구분선 뒤에 (모두 같은 탭 목록이라 키보드·화면 읽기는 그대로) */
  group?: "more";
}

/**
 * 탭: Astryx TabList(role=tablist). 좁으면 옆으로 밀어 보고, 선택된 탭이 늘 보이게 스스로 맞춤.
 * 키보드 ←/→·Home/End는 Astryx가 포커스를 옮기고, 포커스가 간 탭을 바로 선택(자동 선택 방식).
 * 패널은 `${idPrefix}-panel`, 탭 id는 `${idPrefix}-tab-${id}`.
 */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  moreLabel = "자세히",
}: {
  tabs: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  idPrefix: string;
  moreLabel?: string;
}) {
  const firstMore = tabs.findIndex((t) => t.group === "more");
  const select = (v: string) => {
    if (v !== value && tabs.some((t) => t.id === v)) onChange(v as T);
  };
  return (
    <div
      className="min-w-0"
      // Home/End는 줄 끝까지 밀어 보이느라 포커스가 늦게 옮겨져, 누르는 즉시 선택 (포커스는 Astryx가 옮김)
      onKeyDown={(e) => {
        if (e.key === "Home" && tabs[0]) select(tabs[0].id);
        else if (e.key === "End" && tabs.length) select(tabs[tabs.length - 1].id);
      }}
      onFocus={(e) => {
        const v = (e.target as HTMLElement).closest<HTMLElement>("[data-tab-value]")?.dataset.tabValue;
        if (v) select(v);
      }}
    >
      <TabList value={value} onChange={select} role="tablist" aria-label={label} hasDivider>
        {tabs.map((tab, i) => (
          <Fragment key={tab.id}>
            {i === firstMore && (
              <span className="flex shrink-0 items-center gap-1.5 self-center px-1 text-xs font-medium text-slate-500" aria-hidden>
                <span className="h-4 w-px bg-slate-300" />
                {moreLabel}
              </span>
            )}
            <Tab
              value={tab.id}
              label={tab.label}
              icon={tab.icon}
              id={`${idPrefix}-tab-${tab.id}`}
              panelId={`${idPrefix}-panel`}
              data-group={tab.group === "more" ? "more" : "main"}
              endContent={tab.count !== undefined ? <Badge label={String(tab.count)} variant={tab.id === value ? "info" : "neutral"} /> : undefined}
            />
          </Fragment>
        ))}
      </TabList>
    </div>
  );
}
