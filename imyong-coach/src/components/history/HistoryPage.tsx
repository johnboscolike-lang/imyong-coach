"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import {
  Download,
  FileJson,
  FolderOpen,
  History,
  Trash2,
  Upload,
  Video,
  VideoOff,
} from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Tabs } from "@/components/ui/Tabs";
import { BackupReminder } from "@/components/history/BackupReminder";
import { CriterionTrendCard } from "@/components/history/CriterionTrendCard";
import { Delta } from "@/components/history/Delta";
import { PracticePlanCard } from "@/components/history/PracticePlanCard";
import { FolderSyncCard, FolderSyncHint } from "@/components/history/FolderSyncCard";
import { ScoreTrendChart, Sparkline } from "@/components/history/ScoreTrendChart";
import { StorageCard, useVideoSizes } from "@/components/history/StorageCard";
import { MODE_META } from "@/lib/constants";
import { formatBytes, formatSeconds } from "@/lib/format";
import { downloadFullBackup, importBackupExtras } from "@/lib/backup";
import { downloadHistoryFile, parseHistoryFile } from "@/lib/history/files";
import { useHistoryStore } from "@/lib/history/store";
import type { HistoryRecord } from "@/lib/history/types";
import { openRecord, removeStoredVideos } from "@/lib/history/viewer";
import { useProblemsStore } from "@/lib/problems/store";
import { SCORE_MAX, TONE_CLASS, areaAverage, getRubric, overallScore, toneFor100 } from "@/lib/rubrics";
import { EVAL_MODES, type EvalMode } from "@/lib/schema/report";
import { selfOverall } from "@/lib/selfScore";
import { COST_NOTE, PRICING_AS_OF, estimateCostUsd, formatUsd, modelLabel } from "@/lib/models";

const fmtDate = (iso: string) => new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
const fmtShort = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

const noopSubscribe = () => () => {};
const monthKeyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}`;
/** 렌더 중 현재 시각·주소를 읽되 서버 프리렌더에서는 null (Cache Components 안전) */
const useThisMonth = () => useSyncExternalStore(noopSubscribe, () => monthKeyOf(new Date()), () => null);
const useOrigin = () => useSyncExternalStore(noopSubscribe, () => window.location.origin, () => null);

const recordCost = (r: HistoryRecord) => (r.meta && !r.meta.mock ? estimateCostUsd(r.meta.model, r.meta.usage) : null);

export function HistoryPage() {
  const router = useRouter();
  const records = useHistoryStore((s) => s.records);
  const status = useHistoryStore((s) => s.status);
  const error = useHistoryStore((s) => s.error);
  const [modeChoice, setModeChoice] = useState<EvalMode | null>(null);
  /** 문제별로 보기: "all" | "none"(보관함 문제 없이 분석) | 문제 id */
  const [problemFilter, setProblemFilter] = useState<string>("all");
  const problems = useProblemsStore((s) => s.problems);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const thisMonth = useThisMonth();
  const origin = useOrigin();

  useEffect(() => {
    void useHistoryStore.getState().load();
    void useProblemsStore.getState().load();
  }, []);

  const sizes = useVideoSizes(records);

  // 기본 탭: 가장 최근 기록의 모드
  const mode: EvalMode = modeChoice ?? records.at(-1)?.mode ?? "demo";
  const rubric = getRubric(mode);
  const modeRecords = records.filter((r) => r.mode === mode);
  const problemTitle = new Map(problems.map((p) => [p.id, p.title]));
  const knownProblem = (r: HistoryRecord) => (r.problemId && problemTitle.has(r.problemId) ? r.problemId : null);
  // 이 모드의 문제 중 기록이 있거나 보관함에 있는 것 (기록 많은 순)
  const problemOptions = problems
    .filter((p) => p.mode === mode)
    .map((p) => ({ id: p.id, title: p.title, count: modeRecords.filter((r) => r.problemId === p.id).length }))
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  const unlinkedCount = modeRecords.filter((r) => !knownProblem(r)).length;
  const filter = problemFilter === "all" || problemFilter === "none" || problemOptions.some((o) => o.id === problemFilter) ? problemFilter : "all";
  const list = modeRecords.filter((r) => (filter === "all" ? true : filter === "none" ? !knownProblem(r) : r.problemId === filter));
  const rows = list.map((record, i) => ({
    record,
    round: i + 1,
    overall: overallScore(rubric, record.report.scores),
    areas: rubric.areas.map((a) => areaAverage(a, record.report.scores)),
  }));
  const first = rows[0];
  const latest = rows.at(-1);
  const best = rows.reduce<number | null>((m, r) => (m === null || r.overall > m ? r.overall : m), null);
  // 이번 달 예상 비용 (두 모드 모두, 동기화로 받은 다른 컴퓨터 기록 포함)
  const monthly = records.reduce(
    (acc, r) => {
      if (!thisMonth || monthKeyOf(new Date(r.createdAt)) !== thisMonth) return acc;
      const c = recordCost(r);
      return c === null ? acc : { usd: acc.usd + c, count: acc.count + 1 };
    },
    { usd: 0, count: 0 },
  );

  async function handleOpen(id: string) {
    if (await openRecord(id)) router.push("/report");
  }

  async function handleDelete(r: HistoryRecord) {
    if (!window.confirm(`${fmtDate(r.createdAt)} 기록("${r.title}")을 삭제할까요? 되돌릴 수 없습니다.`)) return;
    try {
      await useHistoryStore.getState().remove(r.id);
      setNotice({ tone: "ok", text: "기록을 삭제했어요." });
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    }
  }

  async function handleRemoveVideo(r: HistoryRecord) {
    if (!window.confirm(`${fmtDate(r.createdAt)} 기록의 분석용 영상만 지울까요? 리포트·점수는 그대로 남아요.`)) return;
    try {
      await removeStoredVideos([r.id]);
      setNotice({ tone: "ok", text: "영상을 지웠어요. 리포트·점수는 그대로 남아 있어요." });
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    }
  }

  async function handleImport(file: File) {
    try {
      const text = await file.text();
      let recordsText: string | null = null;
      let recordsError: unknown = null;
      let lastMode: EvalMode | null = null;
      try {
        const imported = parseHistoryFile(text);
        const { added, updated, unchanged } = await useHistoryStore.getState().importRecords(imported);
        const parts = [
          added && `새 기록 ${added}개를 불러왔어요`,
          updated && `${updated}개는 더 최근에 고친 내용(자기 채점 등)으로 바꿨어요`,
        ].filter(Boolean);
        recordsText = parts.length
          ? `${parts.join(", ")}${unchanged ? ` (이미 같은 ${unchanged}개는 그대로)` : ""}. 가져온 기록에는 영상이 포함되지 않아요.`
          : `새로 불러올 내용이 없어요. 파일의 기록 ${unchanged}개가 이미 이 컴퓨터에 같거나 더 최근 상태로 있어요.`;
        if (added + updated > 0) lastMode = imported.at(-1)?.mode ?? null;
      } catch (err) {
        recordsError = err;
      }
      // 전체 백업이면 문제 보관함·설정도 (예전 백업 파일에는 없음)
      const extras = await importBackupExtras(text).catch(() => null);
      const extraParts = [
        extras && extras.problemsAdded + extras.problemsUpdated > 0 && `문제 보관함 ${extras.problemsAdded + extras.problemsUpdated}개`,
        extras?.settingsUpdated && "AI 요청 사항·모범 예시",
      ].filter(Boolean);
      const extraText = extraParts.length
        ? ` ${extraParts.join(", ")}도 반영했어요.${extras?.problemsSkipped ? ` (문제지 파일이 빠진 문제 ${extras.problemsSkipped}개는 건너뜀)` : ""}`
        : "";
      if (recordsError && !extraText) throw recordsError;
      setNotice({ tone: "ok", text: `${recordsText ?? "기록은 없었어요."}${extraText}` });
      if (lastMode) setModeChoice(lastMode);
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">분석 기록</h1>
          <p className="mt-2 text-slate-600">이 컴퓨터에 저장된 분석 결과와 다음 연습 계획이에요.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            aria-label="백업 파일(.json) 고르기"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = "";
            }}
          />
          <Button label="기록 불러오기" icon={<Upload className="size-4" aria-hidden />} onClick={() => importRef.current?.click()} />
          <Button
            label={`전체 백업 (${records.length})`}
            isDisabled={records.length === 0}
            tooltip="분석 기록 + 문제 보관함(문제지 포함) + AI 요청 사항·모범 예시를 한 파일로"
            icon={<Download className="size-4" aria-hidden />}
            onClick={() => void downloadFullBackup(records)}
          />
        </div>
      </div>

      <FolderSyncHint />
      <BackupReminder records={records} />

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={clsx(
            "mb-4 rounded-xl px-4 py-3 text-sm",
            notice.tone === "error" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800",
          )}
        >
          {notice.text}
        </p>
      )}

      {status === "error" && (
        <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          기록을 불러오지 못했어요: {error}
        </p>
      )}

      {status !== "ready" && status !== "error" ? (
        <p className="py-16 text-center text-sm text-slate-500">기록을 불러오는 중…</p>
      ) : records.length === 0 ? (
        <Card className="px-6 py-16 text-center">
          <History className="mx-auto size-10 text-slate-300" aria-hidden />
          <p className="mt-3 font-semibold">아직 저장된 기록이 없어요</p>
          <p className="mt-1 text-sm text-slate-500">
            AI 분석이 끝나면 자동으로 여기에 저장됩니다. 다른 컴퓨터에서 만든 백업 파일은 &lsquo;기록 불러오기&rsquo;로 가져올 수 있어요.
          </p>
          <div className="mt-5">
            <Button label="새 분석 시작하기" variant="primary" href="/" as={Link} />
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* 필터는 차트 위 한 줄: 아래 모든 카드에 적용 */}
          <Tabs
            tabs={EVAL_MODES.map((m) => ({ id: m, label: MODE_META[m].label, count: records.filter((r) => r.mode === m).length }))}
            value={mode}
            onChange={setModeChoice}
            label="평가 모드"
            idPrefix="history"
          />

          <div role="tabpanel" id="history-panel" aria-labelledby={`history-tab-${mode}`} className="space-y-6">
            {problemOptions.length > 0 && modeRecords.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <label className="flex items-center gap-2 text-slate-600">
                  문제별로 보기
                  <select
                    value={filter}
                    onChange={(e) => setProblemFilter(e.target.value)}
                    className="max-w-[20rem] rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
                  >
                    <option value="all">모든 기록 ({modeRecords.length})</option>
                    {problemOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.title} ({o.count})
                      </option>
                    ))}
                    {unlinkedCount > 0 && <option value="none">보관함 문제 없이 분석한 기록 ({unlinkedCount})</option>}
                  </select>
                </label>
                {filter !== "all" && <span className="text-xs text-slate-500">회차는 고른 문제 안에서 다시 세요.</span>}
              </div>
            )}
            {rows.length === 0 ? (
              <Card className="px-6 py-12 text-center text-sm text-slate-500">
                {filter === "all" ? `${MODE_META[mode].label} 기록이 아직 없어요.` : "이 문제로 분석한 기록이 아직 없어요."}
              </Card>
            ) : (
              <>
                <PracticePlanCard records={list} rubric={rubric} mode={mode} onOpen={(id) => void handleOpen(id)} />
                {/* grid-cols-1(minmax 0): 창을 좁히면 그래프가 예전 너비에 걸려 페이지가 옆으로 밀리지 않게 */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <Card>
                    <CardHeader
                      title="종합 점수 변화"
                      description={`${MODE_META[mode].label} · 회차별 100점 환산 점수`}
                    />
                    <div className="flex flex-wrap gap-x-6 gap-y-1 px-5 pt-4 text-sm">
                      <span className="text-slate-500">
                        최근 <b className="text-lg text-slate-900">{latest?.overall}</b>점
                      </span>
                      {rows.length > 1 && first && latest && (
                        <span className="text-slate-500">
                          첫 회 대비 <Delta value={latest.overall - first.overall} unit="점" />
                        </span>
                      )}
                      <span className="text-slate-500">
                        최고 <b className="text-slate-900">{best}</b>점
                      </span>
                      <span className="text-slate-500">
                        총 <b className="text-slate-900">{rows.length}</b>회
                      </span>
                    </div>
                    <div className="px-3 pb-4 pt-2">
                      <ScoreTrendChart
                        points={rows.map((r) => ({
                          id: r.record.id,
                          score: r.overall,
                          dateLabel: fmtShort(r.record.createdAt),
                          title: r.record.title,
                        }))}
                        onOpen={(id) => void handleOpen(id)}
                      />
                      {rows.length === 1 && (
                        <p className="px-2 text-xs text-slate-500">기록이 2회 이상 쌓이면 변화 추이가 선으로 그려져요.</p>
                      )}
                    </div>
                  </Card>

                  {/* 옆 그래프 카드와 높이를 맞추고, 남는 높이는 영역 줄 사이에 고르게 나눔 */}
                  <Card className="flex flex-col">
                    <CardHeader title="영역별 변화" description={`영역 점수(${SCORE_MAX}점 만점) · 첫 회 → 최근`} />
                    <table className="w-full flex-1 text-sm">
                      <thead className="sr-only">
                        <tr>
                          <th>영역</th>
                          <th>추세</th>
                          <th>최근 점수</th>
                          <th>첫 회 대비</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rubric.areas.map((area, ai) => {
                          const values = rows.map((r) => r.areas[ai]);
                          const now = values.at(-1) ?? 0;
                          return (
                            <tr key={area.id}>
                              <th scope="row" className="px-5 py-3 text-left font-medium">
                                {area.label}
                              </th>
                              <td className="py-3">
                                <Sparkline
                                  values={values}
                                  max={SCORE_MAX}
                                  label={`${area.label} 변화: ${values.map((v) => v.toFixed(1)).join(" → ")}`}
                                />
                              </td>
                              <td className="py-3 text-right tabular-nums">
                                <b>{now.toFixed(1)}</b>
                              </td>
                              <td className="px-5 py-3 text-right text-xs tabular-nums">
                                {values.length > 1 ? <Delta value={now - values[0]} digits={1} /> : <span className="text-slate-500">–</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Card>
                </div>

                <CriterionTrendCard
                  rubric={rubric}
                  records={list}
                  rounds={rows.map((r) => r.round)}
                  onOpen={(id) => void handleOpen(id)}
                />

                <Card>
                  <CardHeader title="기록 목록" description="최근 기록부터 · 열면 리포트와 타임스탬프 이동을 다시 볼 수 있어요" />
                  <ol className="divide-y divide-slate-100">
                    {[...rows].reverse().map(({ record, round, overall }) => {
                      const grade = toneFor100(overall);
                      return (
                        <li key={record.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                          <span className="w-10 shrink-0 text-sm font-semibold text-slate-500">{round}회</span>
                          {/* 최소 폭: 휴대폰에서 날짜·정보가 한 단어씩 세로로 쌓이지 않고 점수·버튼이 아래 줄로 */}
                          <div className="min-w-[12rem] flex-1">
                            <p className="truncate font-medium">{record.title}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                              <span>{fmtDate(record.createdAt)}</span>
                              {record.durationSec !== null && <span>· 영상 {formatSeconds(record.durationSec)}</span>}
                              {record.hasVideo && (
                                <span className="inline-flex items-center gap-0.5">
                                  · <Video className="size-3" aria-hidden /> 영상 저장됨
                                  {sizes?.has(record.id) && ` ${formatBytes(sizes.get(record.id) ?? 0)}`}
                                </span>
                              )}
                              {record.meta?.model && record.meta.model !== "mock" && <span>· {modelLabel(record.meta.model)}</span>}
                              {recordCost(record) !== null && (
                                <span title={COST_NOTE}>· 약 {formatUsd(recordCost(record)!)}</span>
                              )}
                              {record.source === "imported" && <span>· 가져온 기록</span>}
                              {knownProblem(record) && filter === "all" && (
                                <span className="text-indigo-700">· 문제: {problemTitle.get(record.problemId!)}</span>
                              )}
                              {record.report.followUp && (
                                <span title="지난 연습 피드백 중 이번에 개선된 항목 수">
                                  · 지난 피드백 개선{" "}
                                  {record.report.followUp.items.filter((i) => i.status === "improved").length}/
                                  {record.report.followUp.items.length}
                                </span>
                              )}
                            </p>
                          </div>
                          {record.selfScore?.mode === record.mode && (
                            <span className="shrink-0 text-xs text-slate-500" title="자기 채점 종합 점수">
                              나 <b className="tabular-nums text-slate-700">{selfOverall(rubric, record.selfScore)}</b>
                            </span>
                          )}
                          <span className="w-24 shrink-0 text-right">
                            <b className="text-lg tabular-nums">{overall}</b>
                            <span className="text-sm text-slate-500">점 </span>
                            <span className={clsx("text-xs font-semibold", TONE_CLASS[grade.tone].text)}>{grade.label}</span>
                          </span>
                          <div className="flex shrink-0 gap-1">
                            <Button label="열기" variant="primary" size="sm" icon={<FolderOpen className="size-3.5" aria-hidden />} onClick={() => void handleOpen(record.id)} />
                            <Button
                              label={`${round}회 기록 JSON 내보내기`}
                              tooltip="JSON 내보내기"
                              size="sm"
                              isIconOnly
                              icon={<FileJson className="size-4" aria-hidden />}
                              onClick={() => downloadHistoryFile([record], `imyong-report-${record.mode}`)}
                            />
                            {record.hasVideo && (
                              <Button
                                label={`${round}회 기록 영상만 지우기`}
                                tooltip="영상만 지우기 (리포트·점수는 남음)"
                                size="sm"
                                isIconOnly
                                icon={<VideoOff className="size-4" aria-hidden />}
                                onClick={() => void handleRemoveVideo(record)}
                              />
                            )}
                            <Button
                              label={`${round}회 기록 삭제`}
                              tooltip="삭제"
                              size="sm"
                              isIconOnly
                              icon={<Trash2 className="size-4" aria-hidden />}
                              onClick={() => void handleDelete(record)}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </Card>
              </>
            )}
          </div>
        </div>
      )}

      {/* 관리: 동기화 · 저장 공간 · 비용 (매일 보는 내용 아래로) */}
      <section aria-labelledby="history-manage" className="mt-10 space-y-4">
        <h2 id="history-manage" className="text-sm font-semibold text-slate-500">
          백업 · 동기화 · 저장 공간
        </h2>
        <FolderSyncCard />
        {records.length > 0 && <StorageCard records={records} sizes={sizes} />}
        {records.length > 0 && (
          <div className="space-y-1 text-xs text-slate-500">
            {monthly.count > 0 && (
              <p title={COST_NOTE}>
                이번 달 AI 분석 예상 비용 약 <b className="text-slate-700">{formatUsd(monthly.usd)}</b> · 분석{" "}
                {monthly.count}회 ({PRICING_AS_OF} 가격 기준 참고값, 실제 청구액은 Google AI Studio에서 확인)
              </p>
            )}
            <p>
              기록은 이 브라우저{origin && <>의 이 주소(<b className="text-slate-700">{origin}</b>)</>}에만 저장돼요.
              주소가 다르면(localhost ↔ 127.0.0.1) 기록도 따로 보여요. 사이트 데이터를 지우면 기록도 지워지니 폴더
              동기화를 켜 두거나 가끔 &lsquo;전체 백업&rsquo;을 해 두세요.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
