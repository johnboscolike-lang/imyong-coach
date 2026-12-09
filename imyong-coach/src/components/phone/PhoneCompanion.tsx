"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileAudio, FileVideo, Image as ImageIcon, LoaderCircle, RefreshCw, Smartphone, Unplug } from "lucide-react";
import { formatBytes } from "@/lib/format";
import { audioToVideo } from "@/lib/ffmpeg/audioToVideo";
import { useSessionStore } from "@/lib/store";
import { probeVideo } from "@/lib/video";

/**
 * 휴대폰 연결 (PC 화면): QR을 휴대폰 카메라로 찍으면 같은 Wi-Fi의 휴대폰에서 답변을 찍어 PC로 바로 보냄.
 * 받은 영상·녹음은 '분석 준비'로, 사진은 '문제지로 첨부'로 입력 화면에 넣습니다.
 */

interface Item {
  id: string;
  kind: "video" | "audio" | "photo";
  name: string;
  mime: string;
  size: number;
  receivedAt: number;
  taken: boolean;
}
interface Status {
  enabled: boolean;
  unavailable?: boolean;
  url: string | null;
  qrSvg: string | null;
  expiresAt: number | null;
  devices: { id: string; name: string; ip: string; pairedAt: number; lastSeen: number }[];
  inbox: Item[];
}

const post = async (body: unknown) => {
  const r = await fetch("/api/companion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? "요청이 실패했어요.");
  return j;
};

/** 받은 파일 하나를 입력 화면으로 (영상·녹음 → 분석할 영상, 사진 → 문제지) */
export async function takeInboxItem(item: Pick<Item, "id" | "kind" | "name" | "mime">): Promise<void> {
  const res = await fetch(`/api/companion/file?id=${encodeURIComponent(item.id)}`);
  if (!res.ok) throw new Error("휴대폰에서 받은 파일을 찾지 못했어요. 휴대폰에서 다시 보내 주세요.");
  const blob = await res.blob();
  let file = new File([blob], item.name || `phone-${item.kind}`, { type: item.mime });
  const s = useSessionStore.getState();
  if (item.kind === "photo") {
    s.addPromptFiles([{ file, kind: "image" }]);
  } else {
    if (item.kind === "audio") file = await audioToVideo(file);
    s.setVideo({ file, source: "upload", ...(await probeVideo(file)) });
  }
  await post({ action: "taken", id: item.id });
}

export function PhoneCompanion() {
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // 미리 렌더링 중에는 현재 시각을 읽지 않음 (남은 시간은 3초마다 갱신)
  const [now, setNow] = useState<number | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/companion", { cache: "no-store" });
    if (r.ok) setStatus((await r.json()) as Status);
  }, []);
  useEffect(() => {
    queueMicrotask(() => {
      setNow(Date.now());
      void load();
    });
    const t = setInterval(() => {
      setNow(Date.now());
      void load();
    }, 3000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  if (status?.unavailable) return <p className="p-6 text-sm text-slate-600">휴대폰 연결은 PC에서 실행할 때만 쓸 수 있어요.</p>;
  const left = status?.expiresAt && now ? Math.max(0, Math.round((status.expiresAt - now) / 1000)) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
          <Smartphone className="size-6 text-indigo-600" aria-hidden /> 휴대폰으로 찍어 보내기
        </h1>
        <p className="text-slate-600">
          PC와 휴대폰이 <b>같은 Wi-Fi</b>에 있으면, 휴대폰 카메라로 QR을 찍어 답변 영상·녹음·구상 메모 사진을 이 PC로 바로 보낼 수 있어요. 인터넷에 올리지 않고 집·학교 네트워크 안에서만 오가요.
        </p>
      </header>

      {!status?.enabled ? (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-700">켜면 이 PC가 같은 Wi-Fi 안에서만 휴대폰 연결을 받아요. 다 쓰면 꺼 두세요. (처음 켤 때 방화벽 허용 창이 뜨면 &lsquo;허용&rsquo;을 누르세요.)</p>
          <p className="text-sm text-amber-800">집처럼 믿을 수 있는 Wi-Fi에서만 켜세요. 카페·학교 공용 Wi-Fi에서는 같은 망의 다른 사람이 보내는 영상을 엿볼 수 있어요(암호화하지 않은 연결).</p>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void act("enable", () => post({ action: "enable" }))}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-indigo-600 px-5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {busy === "enable" && <LoaderCircle className="size-4 animate-spin" aria-hidden />} 휴대폰 연결 켜기
          </button>
        </section>
      ) : (
        <section className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-[14rem_1fr]">
          <div className="space-y-2">
            {status.qrSvg && (
              // eslint-disable-next-line @next/next/no-img-element -- 서버가 만든 QR SVG를 데이터 주소로 (HTML 삽입 없음)
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(status.qrSvg)}`}
                alt="휴대폰 연결 QR 코드"
                className="aspect-square w-full rounded-xl bg-white p-2 ring-1 ring-slate-200"
              />
            )}
            <p className="text-center text-xs text-slate-600">{left > 0 ? `${Math.floor(left / 60)}분 ${left % 60}초 뒤 만료 · 한 번 쓰면 새 코드` : "만료됨 — 새 QR을 만드세요"}</p>
          </div>
          <div className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1 pl-5 text-slate-700">
              <li>휴대폰 기본 카메라로 왼쪽 QR을 비추고, 뜨는 주소를 눌러요.</li>
              <li>휴대폰 화면에서 &lsquo;답변 영상 찍기&rsquo;를 누르면 카메라 앱이 열려요. 찍고 확인하면 자동으로 PC로 와요.</li>
              <li>아래 &lsquo;받은 파일&rsquo;에서 &lsquo;분석 준비&rsquo;를 누르면 입력 화면으로 넘어가요.</li>
            </ol>
            <p className="break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700">{status.url}</p>
            <p className="text-xs text-slate-500">
              휴대폰 브라우저는 보안 연결(https)이 아니면 화면 안 녹화를 막아서, 대신 휴대폰 기본 카메라·녹음 앱을 열어 찍어요. 인증서를 설치할 필요가 없어요.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void act("code", () => post({ action: "newCode" }))} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 ring-1 ring-slate-300 hover:bg-slate-50">
                <RefreshCw className="size-4" aria-hidden /> 새 QR
              </button>
              <button type="button" onClick={() => void act("disable", () => post({ action: "disable" }))} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
                <Unplug className="size-4" aria-hidden /> 휴대폰 연결 끄기
              </button>
            </div>
            {status.devices.length > 0 && (
              <div>
                <p className="font-medium text-slate-800">연결된 휴대폰</p>
                <ul className="mt-1 space-y-1">
                  {status.devices.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                      <span>
                        {d.name} <span className="font-mono text-xs text-slate-500">{d.ip}</span> <span className="text-xs text-slate-500">· {new Date(d.pairedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 연결</span>
                      </span>
                      <button type="button" onClick={() => void act("revoke", () => post({ action: "revoke", deviceId: d.id }))} className="min-h-9 rounded-md px-2 text-xs text-rose-700 hover:bg-rose-50">
                        연결 끊기
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      {status && status.inbox.length > 0 && (
        <section aria-label="받은 파일" className="space-y-2">
          <h2 className="font-semibold text-slate-900">받은 파일</h2>
          <ul className="space-y-2">
            {status.inbox.map((i) => {
              const Icon = i.kind === "video" ? FileVideo : i.kind === "audio" ? FileAudio : ImageIcon;
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                  <Icon className="size-5 text-indigo-600" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{i.name}</span>
                    <span className="text-xs text-slate-500">
                      {i.kind === "video" ? "영상" : i.kind === "audio" ? "녹음(음성 답변)" : "사진"} · {formatBytes(i.size)} · {new Date(i.receivedAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}
                      {i.taken && " · 가져감"}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void act(i.id, async () => {
                        await takeInboxItem(i);
                        router.push("/");
                      })
                    }
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {busy === i.id && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                    {i.kind === "photo" ? "문제지로 첨부" : i.kind === "audio" ? "음성 답변 분석 준비" : "분석 준비"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
