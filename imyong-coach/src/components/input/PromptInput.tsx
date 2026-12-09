"use client";

import { Button } from "@astryxdesign/core/Button";
import { useRef, useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import { FileText, ImagePlus, LoaderCircle, X } from "lucide-react";
import { MODE_META } from "@/lib/constants";
import { formatBytes } from "@/lib/format";
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_TOTAL,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  attachmentKind,
  prepareAttachment,
} from "@/lib/attachments";
import { useSessionStore } from "@/lib/store";

export function PromptInput() {
  const mode = useSessionStore((s) => s.mode);
  const promptText = useSessionStore((s) => s.promptText);
  const setPromptText = useSessionStore((s) => s.setPromptText);
  const files = useSessionStore((s) => s.promptFiles);
  const addPromptFiles = useSessionStore((s) => s.addPromptFiles);
  const removePromptFile = useSessionStore((s) => s.removePromptFile);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = files.reduce((sum, f) => sum + f.file.size, 0);
  const full = files.length >= MAX_ATTACHMENTS;

  /** 사진은 줄이고, 형식·개수·용량을 확인한 뒤 추가 */
  async function addFiles(list: File[]) {
    setError(null);
    if (list.length === 0) return;
    const problems: string[] = [];
    const accepted = list.filter((f) => {
      if (attachmentKind(f)) return true;
      problems.push(`'${f.name}'은(는) 사진이나 PDF가 아니라서 뺐어요.`);
      return false;
    });
    const room = MAX_ATTACHMENTS - files.length;
    if (accepted.length > room) problems.push(`문제지는 ${MAX_ATTACHMENTS}개까지 첨부할 수 있어서 ${accepted.length - room}개는 뺐어요.`);
    setBusy(true);
    try {
      const prepared = await Promise.all(accepted.slice(0, Math.max(0, room)).map(prepareAttachment));
      let running = total;
      const ok: { file: File; kind: "image" | "pdf" }[] = [];
      for (const file of prepared) {
        const kind = attachmentKind(file)!;
        const limit = kind === "pdf" ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
        if (file.size > limit) {
          problems.push(`'${file.name}'이(가) 너무 커요(${kind === "pdf" ? "PDF" : "사진"} ${formatBytes(limit)} 이하).`);
          continue;
        }
        if (running + file.size > MAX_ATTACHMENT_TOTAL) {
          problems.push(`합계가 ${formatBytes(MAX_ATTACHMENT_TOTAL)}를 넘어서 '${file.name}'은(는) 뺐어요. 필요한 쪽만 캡처해 올려 보세요.`);
          continue;
        }
        running += file.size;
        ok.push({ file, kind });
      }
      if (ok.length) addPromptFiles(ok);
    } finally {
      setBusy(false);
      if (problems.length) setError(problems.join(" "));
    }
  }

  return (
    <div
      className="space-y-4"
      // 화면 캡처를 Ctrl+V로 붙여넣으면 바로 첨부 (글자 붙여넣기는 그대로)
      onPaste={(e) => {
        const pasted = Array.from(e.clipboardData.files);
        if (pasted.length === 0) return;
        e.preventDefault();
        void addFiles(pasted);
      }}
    >
      <div>
        <label htmlFor="prompt-text" className="mb-1.5 block text-sm font-medium text-slate-700">
          {mode === "demo" ? "수업 조건 · 학습목표" : "면접 문항"}
        </label>
        <textarea
          id="prompt-text"
          value={promptText}
          onChange={(e) => setPromptText(e.target.value)}
          placeholder={MODE_META[mode].promptPlaceholder}
          rows={8}
          className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm leading-relaxed placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
        <p className="mt-1 text-right text-xs text-slate-500">{promptText.length.toLocaleString()}자</p>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">
          문제지 첨부{" "}
          <span className="font-normal text-slate-500">
            (선택 · 사진·캡처·PDF {MAX_ATTACHMENTS}개까지{files.length ? ` · ${files.length}개 첨부됨` : ""})
          </span>
        </p>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf,.pdf,.heic,.heif"
          aria-label="문제지 사진·PDF 고르기"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = "";
            void addFiles(list);
          }}
        />

        {files.length > 0 && (
          <ul className="mb-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {files.map((att, i) => (
              <li key={att.id} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                {att.kind === "image" ? (
                  <div className="relative aspect-[3/4]">
                    <Image src={att.url} alt={`문제지 ${i + 1}`} fill unoptimized className="object-cover" />
                  </div>
                ) : (
                  <div className="flex aspect-[3/4] flex-col items-center justify-center gap-1 p-2 text-center">
                    <FileText className="size-7 text-rose-500" aria-hidden />
                    <span className="text-xs font-semibold text-slate-600">PDF</span>
                  </div>
                )}
                <p className="truncate border-t border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-600" title={att.file.name}>
                  {i + 1}. {att.file.name}
                </p>
                <span className="absolute right-1 top-1">
                  <Button
                    label={`문제지 ${i + 1} 삭제`}
                    tooltip="빼기"
                    size="sm"
                    isIconOnly
                    elevation="low"
                    icon={<X className="size-3.5" aria-hidden />}
                    onClick={() => removePromptFile(att.id)}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}

        {!full && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragEnter={(e) => {
              e.preventDefault();
              dragDepth.current++;
              setDragging(true);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={() => {
              dragDepth.current = Math.max(0, dragDepth.current - 1);
              if (dragDepth.current === 0) setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              dragDepth.current = 0;
              setDragging(false);
              void addFiles(Array.from(e.dataTransfer.files));
            }}
            className={clsx(
              "flex w-full flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed px-4 py-3 text-sm transition-colors",
              dragging
                ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                : "border-slate-300 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40 hover:text-indigo-700",
            )}
          >
            <span className="flex items-center gap-2">
              {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
              {files.length ? "문제지 더 첨부" : "문제지 사진·캡처·PDF 첨부"}
            </span>
            <span className="text-xs text-slate-500">여러 개 한 번에 · 끌어다 놓기 · 캡처는 Ctrl+V로 붙여넣기</span>
          </button>
        )}
        {files.length > 1 && (
          <p className="mt-1.5 text-xs text-slate-500">
            여러 장이면 AI가 모든 장을 이어서 읽어요 (합계 {formatBytes(total)} / {formatBytes(MAX_ATTACHMENT_TOTAL)}).
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1.5 text-xs text-rose-600">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
