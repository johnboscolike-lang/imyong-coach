import clsx from "clsx";
import { splitKeys } from "@/lib/prep";

/**
 * {중괄호} 핵심어가 든 글.
 * hide: 핵심어를 가림(카드 앞면) · 안 가리면 핵심어를 진하게 보여 줌(카드 뒷면, 이해 답)
 */
export function Keyed({ text, hide = false, className }: { text: string; hide?: boolean; className?: string }) {
  return (
    <span className={className}>
      {splitKeys(text).map((p, i) =>
        !p.key ? (
          <span key={i}>{p.text}</span>
        ) : hide ? (
          <span key={i} className="mx-0.5 inline-block rounded-md bg-slate-200 px-1 align-baseline text-transparent select-none">
            <span aria-hidden>{p.text}</span>
            <span className="sr-only">(빈칸)</span>
          </span>
        ) : (
          <b key={i} className={clsx("font-semibold text-indigo-700 underline decoration-indigo-300 decoration-2 underline-offset-4")}>
            {p.text}
          </b>
        ),
      )}
    </span>
  );
}

/** 근거 한 줄: 주소가 있으면 누를 수 있게 */
export function Source({ src, className }: { src: string; className?: string }) {
  const m = src.match(/https:\/\/\S+/);
  const url = m?.[0].replace(/[),.]+$/, "");
  const label = url ? src.replace(m![0], "").replace(/\s+/g, " ").trim() : src;
  return (
    <p className={clsx("text-xs leading-relaxed text-slate-500", className)}>
      <span className="font-medium text-slate-600">근거</span> {label}
      {url && (
        <>
          {" "}
          <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-indigo-700">
            원문
          </a>
        </>
      )}
    </p>
  );
}
