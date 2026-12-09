import type { Metadata } from "next";
import { SetupWizard } from "@/components/setup/SetupWizard";

export const metadata: Metadata = { title: "AI 연결 · 임용 2차 AI 코치" };

export default function SetupPage() {
  return <SetupWizard />;
}
