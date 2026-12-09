import type { Metadata } from "next";
import { SetupWizard } from "@/components/setup/SetupWizard";
import { WebSetupWizard } from "@/components/setup/WebSetupWizard";
import { IS_WEB } from "@/lib/web/mode";

export const metadata: Metadata = { title: "AI 연결 · 임용 2차 AI 코치" };

export default function SetupPage() {
  // 웹판: 키는 브라우저에만, OpenRouter 로그인·API 키 / PC판: 로컬 서버에 저장, ChatGPT 구독·내 PC 모델까지
  return IS_WEB ? <WebSetupWizard /> : <SetupWizard />;
}
