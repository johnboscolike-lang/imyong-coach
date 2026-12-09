import type { Metadata } from "next";
import { PhoneCompanion } from "@/components/phone/PhoneCompanion";
import { IS_WEB } from "@/lib/web/mode";

export const metadata: Metadata = { title: "휴대폰 연결 · 임용 2차 AI 코치" };

export default function PhonePage() {
  if (IS_WEB) {
    return (
      <div className="mx-auto max-w-xl space-y-3 px-4 py-10">
        <h1 className="text-xl font-bold">이 화면은 PC 앱 기능이에요</h1>
        <p className="text-slate-600">웹판은 휴대폰에서 바로 녹화·업로드해 쓰면 돼요. &lsquo;연습&rsquo; 탭에서 카메라로 찍거나 갤러리의 영상을 고르세요.</p>
      </div>
    );
  }
  return <PhoneCompanion />;
}
