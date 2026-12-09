import { getFFmpeg } from "@/lib/ffmpeg/client";

/**
 * 목소리만 녹음한 답변(심층면접)을 분석 파이프라인이 받는 영상으로: 고정 화면 한 장 + 원래 소리 (브라우저 안에서, 1fps).
 * 화면에는 '음성 답변'이라고 적어 두어 AI가 비언어(자세·시선)를 판단하지 않도록 합니다.
 */
export function isAudioFile(file: File): boolean {
  return file.type.startsWith("audio/") || /\.(m4a|mp3|wav|aac|ogg|opus|amr|3gp)$/i.test(file.name);
}

async function stillFramePng(): Promise<Uint8Array> {
  const c = document.createElement("canvas");
  c.width = 854;
  c.height = 480;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0f172a";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#e2e8f0";
  g.font = "bold 40px Pretendard, sans-serif";
  g.textAlign = "center";
  g.fillText("음성 답변 (영상 없음)", c.width / 2, c.height / 2);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

export async function audioToVideo(file: File): Promise<File> {
  const ff = await getFFmpeg();
  const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? ".m4a").toLowerCase();
  const id = Date.now();
  const [img, aud, out] = [`/still${id}.png`, `/voice${id}${ext}`, `/voice${id}.mp4`];
  await ff.writeFile(img, await stillFramePng());
  await ff.writeFile(aud, new Uint8Array(await file.arrayBuffer()));
  try {
    const code = await ff.exec([
      "-loop", "1", "-framerate", "1", "-i", img,
      "-i", aud,
      "-shortest", "-r", "1",
      "-c:v", "libx264", "-preset", "ultrafast", "-tune", "stillimage", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-ac", "1", "-ar", "16000", "-b:a", "48k",
      out,
    ]);
    if (code !== 0) throw new Error("녹음 파일을 변환하지 못했어요. 다른 형식(m4a·mp3)으로 다시 녹음해 보세요.");
    const data = (await ff.readFile(out)) as Uint8Array<ArrayBuffer>;
    return new File([data], `${file.name.replace(/\.[^.]+$/, "")}_음성답변.mp4`, { type: "video/mp4" });
  } finally {
    await Promise.all([img, aud, out].map((f) => ff.deleteFile(f).catch(() => undefined)));
  }
}
