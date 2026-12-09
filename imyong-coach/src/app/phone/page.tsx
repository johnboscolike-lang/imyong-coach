import type { Metadata } from "next";
import { PhoneCompanion } from "@/components/phone/PhoneCompanion";

export const metadata: Metadata = { title: "휴대폰 연결 · 임용 2차 AI 코치" };

export default function PhonePage() {
  return <PhoneCompanion />;
}
