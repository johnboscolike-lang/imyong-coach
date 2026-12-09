import type { Metadata } from "next";
import { OpenRouterReturn } from "@/components/setup/OpenRouterReturn";

export const metadata: Metadata = { title: "OpenRouter 연결 · 임용 2차 AI 코치" };

export default function OpenRouterCallbackPage() {
  return <OpenRouterReturn />;
}
