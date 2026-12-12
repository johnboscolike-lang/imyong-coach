import type { Metadata } from "next";
import { PrepPage } from "@/components/prep/PrepPage";

export const metadata: Metadata = { title: "경기 중등특수 수업실연 준비 · 임용 2차 AI 코치" };

export default function Page() {
  return <PrepPage />;
}
