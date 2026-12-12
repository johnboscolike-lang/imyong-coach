import type { Metadata } from "next";
import { Card as AstryxCard } from "@astryxdesign/core/Card";
import Link from "next/link";
import {
  Archive,
  BookOpen,
  CircleAlert,
  Cloud,
  Coins,
  History,
  ListChecks,
  Repeat2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Video,
  type LucideIcon,
} from "lucide-react";

export const metadata: Metadata = { title: "사용 안내 · 임용 2차 AI 코치" };

function Section({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <section>
      <AstryxCard elevation="low" padding={0} className="p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <span className="grid size-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
          <Icon className="size-4" aria-hidden />
        </span>
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">{children}</div>
      </AstryxCard>
    </section>
  );
}

const FLOW: { title: string; body: React.ReactNode }[] = [
  {
    title: "문제 준비",
    body: (
      <>
        <Link href="/" className="font-medium text-indigo-700 hover:underline">새 분석</Link>에서 모드(수업실연·심층면접)를 고르고,{" "}
        <b>문제 보관함</b>에서 문제를 불러오세요. 처음 푸는 문제라면 문제 글을 적거나 문제지 사진·PDF를 넣고{" "}
        <b>이 문제 보관하기</b>를 눌러 두면 다음부터 한 번에 불러올 수 있어요. 시간 조건도 함께 넣어요.
      </>
    ),
  },
  {
    title: "영상 넣고 분석",
    body: (
      <>
        따로 찍은 영상을 올리거나 웹캠으로 바로 녹화하고 <b>AI 분석 시작</b>. 같은 문제로 연습한 기록이 있으면{" "}
        <b>지난 연습과 비교</b>가 자동으로 골라져 지난 피드백이 고쳐졌는지도 함께 봐요. 기다리는 동안 <b>자기 채점</b>을 해 두면 AI 점수와
        비교해 줘요. 시험처럼 하려면 머리글의 <Link href="/exam" className="font-medium text-indigo-700 hover:underline">실전 모드</Link>로
        구상 시간 타이머부터 시작하세요. 구상이 끝나면 자동으로 녹화되고, 면접은 즉답형이 녹화 중에 나와요.
      </>
    ),
  },
  {
    title: "리포트 읽기",
    body: (
      <>
        <b>종합</b> 탭의 &lsquo;다음 연습에서 집중할 점&rsquo;부터 보세요. 장면별 자세한 내용은 <b>구간 피드백</b>과{" "}
        <b>대체 발문(답변)</b>에 있어요. 마음에 드는 피드백은 <Star className="inline size-3.5 text-amber-500" aria-hidden />{" "}
        <b>모범 예시로 저장</b>하면 다음 분석부터 AI가 그 문체·깊이를 참고해요. 수업 흐름·말하기·스터디 양식 같은 자세한 점검은 탭 줄 끝{" "}
        <b>자세히</b> 뒤에 있어요.
      </>
    ),
  },
  {
    title: "약한 장면만 다시 연습",
    body: (
      <>
        보완이 필요한 장면의 <b>이 장면 다시 연습</b>을 누르고 그 부분만 1~3분 다시 찍어 확인해요. 전체 분석보다 빠르고 저렴하니{" "}
        <b>개선됨</b>이 나올 때까지 짧게 반복해 보세요.
      </>
    ),
  },
  {
    title: "기록에서 계획 세우기",
    body: (
      <>
        <Link href="/history" className="font-medium text-indigo-700 hover:underline">기록</Link>의 <b>다음 연습 계획</b>에서 집중할 기준 3가지와
        이번 주 체크리스트를 확인하고, <b>세부 기준별 변화</b>로 무엇이 늘고 있는지 보세요. <b>문제별로 보기</b>로 한 문제의 성장만 볼 수도 있어요.
      </>
    ),
  },
  {
    title: "같은 문제로 다시 분석",
    body: <>며칠 뒤 같은 문제를 보관함에서 불러와 다시 찍으면, 지난 피드백이 고쳐졌는지 항목별로 판정해 줘요.</>,
  },
];

const FEATURES: { name: string; where: string; when: string }[] = [
  { name: "문제 보관함", where: "새 분석 › 2단계 맨 위", when: "같은 문제를 반복 연습할 때 (문제지까지 한 번에)" },
  { name: "AI에게 요청할 점", where: "새 분석 › 1단계 › 고급 설정", when: "더 엄격하게, 예시는 짧게 등 원하는 방향이 있을 때" },
  { name: "모범 피드백 예시", where: "리포트에서 저장 › 새 분석 1단계 › 고급 설정에서 관리", when: "피드백의 결을 내 기준에 맞추고 싶을 때" },
  { name: "실전 모드", where: "머리글 › 실전 모드", when: "구상 시간 압박까지 시험처럼 연습할 때 (문제 무작위·즉답형을 갑자기 띄우고 소리로 읽어 줌)" },
  { name: "실연 준비(경기 중등특수)", where: "머리글 › 실연 준비 · 휴대폰 아래 탭", when: "경기 수업실연 형식·말하기 틀을 익히고, 핵심어 카드(안다/모른다·자동 넘김)로 외우고, 연습 문항을 경기형 실전(구상 20 · 설계 5 · 실연 15분)으로 녹화할 때. AI 연결 없이도 돼요" },
  { name: "연결 점검", where: "새 분석 › 1단계 › 고급 설정", when: "처음 켰을 때, 키를 바꿨을 때, 분석이 안 될 때 (몇 초, 1원 남짓)" },
  { name: "점수 안정화", where: "새 분석 › 1단계 › 고급 설정", when: "점수가 흔들려 신경 쓰이는 중요한 연습 — 같은 영상을 두 번 채점해 평균 내요 (비용 약 2배)" },
  { name: "지난 연습과 비교", where: "새 분석 › 2단계 아래", when: "같은 문제를 다시 연습할 때 (자동으로 골라 줌)" },
  { name: "구간 다시 연습", where: "리포트 › 구간 피드백·대체 발문", when: "약한 장면만 빠르게 고칠 때" },
  { name: "다음 연습 계획", where: "기록 맨 위 · 새 분석 맨 위 한 줄", when: "연습을 시작하기 전에" },
  { name: "세부 기준별 변화", where: "기록", when: "어떤 기준이 계속 낮은지·늘었는지 볼 때" },
  { name: "드라이브 폴더 동기화", where: "기록 › 드라이브 폴더 동기화", when: "학교·집 컴퓨터를 함께 쓸 때" },
  { name: "인쇄·PDF", where: "리포트 오른쪽 위", when: "스터디나 상담에 종이로 가져갈 때" },
];

export default function GuidePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <BookOpen className="size-7 text-indigo-600" aria-hidden /> 사용 안내
        </h1>
        <p className="mt-2 text-slate-600">처음 쓰거나 오랜만에 켰을 때, 연습 한 번이 어떻게 흘러가는지와 각 기능이 어디 있는지 정리했어요.</p>
      </div>

      <Section icon={Sparkles} title="연습 한 번의 흐름">
        <ol className="space-y-3">
          {FLOW.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-indigo-600 text-xs font-bold text-white">{i + 1}</span>
              <div>
                <p className="font-semibold text-slate-900">{step.title}</p>
                <p className="mt-0.5">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section icon={ListChecks} title="기능 한눈에 보기">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-slate-500">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">기능</th>
                <th scope="col" className="py-2 pr-3 font-medium">어디에</th>
                <th scope="col" className="py-2 font-medium">언제 쓰면 좋은지</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {FEATURES.map((f) => (
                <tr key={f.name}>
                  <th scope="row" className="whitespace-nowrap py-2 pr-3 font-medium text-slate-900">{f.name}</th>
                  <td className="py-2 pr-3 text-slate-600">{f.where}</td>
                  <td className="py-2 text-slate-600">{f.when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section icon={Smartphone} title="휴대폰으로 찍어서 올리기">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            휴대폰은 <b>가로로</b> 눕혀 거치대나 책에 기대어 세우고, 얼굴과 손동작이 모두 보이게 하세요. 화질은 1080p·30fps면 충분해요.
          </li>
          <li>찍는 동안 <b>방해 금지 모드</b>를 켜고 화면 자동 잠금을 &lsquo;안 함&rsquo;으로 해 두면 전화·알림·화면 꺼짐으로 녹화가 끊기지 않아요.</li>
          <li>
            <b>아이폰</b>은 설정 → 카메라 → 포맷에서 <b>호환성 우선</b>으로 바꿔 두세요. 기본(고효율) 형식은 이 브라우저가 못 읽어서 분석 준비에 3~4분이 걸리지만,
            호환성 우선으로 찍으면 1분 안팎으로 끝나요(15분 영상 기준).
          </li>
          <li>
            컴퓨터로 옮기기: <b>Google Drive 앱</b>에 올리면 컴퓨터의 드라이브 폴더에서 바로 고를 수 있어요(폴더 동기화를 쓰고 있다면 같은 폴더가 편해요).
            USB 케이블이나 아이폰·맥의 AirDrop도 원본 화질 그대로 옮겨져요. 메신저(카톡 등)는 화질이 낮아지고 용량 제한이 있어 권하지 않아요.
          </li>
          <li>이 프로그램은 컴퓨터에서만 열려요(휴대폰 브라우저로는 접속할 수 없어요). 옮긴 영상을 새 분석 화면에서 올려 주세요.</li>
        </ul>
      </Section>

      <Section icon={Cloud} title="학교·집 두 컴퓨터에서 쓰기">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <b>드라이브 폴더 동기화</b>(권장): 두 컴퓨터 모두 Google Drive 데스크톱 앱의 같은 폴더를 연결하면 분석 기록, 문제 보관함(문제지 포함),
            AI 요청 사항·모범 예시가 자동으로 맞춰져요. 영상은 옮기지 않아요.
          </li>
          <li>
            <b>전체 백업 파일</b>: 폴더를 쓰지 않는다면 기록 화면의 <b>전체 백업</b>으로 파일을 만들고, 다른 컴퓨터에서 <b>기록 불러오기</b>로 넣으면 같은
            내용이 들어가요.
          </li>
          <li>API 키는 컴퓨터마다 따로예요. 시작하기.bat을 처음 실행할 때 한 번 넣으면 그 컴퓨터에 기억돼요. 넣은 뒤 <b>연결 점검</b>으로 확인해 보세요.</li>
          <li>
            기록은 브라우저 주소별로 따로 저장돼요. 항상 <code className="rounded bg-slate-100 px-1">http://localhost:3000</code>으로 여세요.
          </li>
        </ul>
      </Section>

      <Section icon={Coins} title="비용 아끼기">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>평소에는 <b>Hydrogen</b>, 시험 직전 점검처럼 중요할 때만 <b>Neon</b>을 쓰세요.</li>
          <li><b>점수 안정화</b>는 두 번 채점이라 비용이 약 2배예요. 필요할 때만 켜세요.</li>
          <li>약한 장면은 전체를 다시 분석하지 말고 <b>구간 다시 연습</b>으로 짧게 확인하세요.</li>
          <li>입력이 그대로면 &lsquo;리포트 보기&rsquo;로 바뀌어 같은 분석을 다시 하지 않아요. 예상 비용은 분석 완료 카드와 기록 화면 아래에 나와요.</li>
        </ul>
      </Section>

      <Section icon={CircleAlert} title="문제가 생기면">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            먼저 새 분석 화면 1단계의 <b>고급 설정</b>을 열고 <b>연결 점검</b>을 눌러 보세요. 키·모델·결제 등급·영상 처리 중 어디가 문제인지 단계별로 알려 줘요.
          </li>
          <li>분석 오류 카드의 <b>오류 정보 복사</b>(연결 점검은 <b>점검 결과 복사</b>)를 눌러 그대로 보내 주세요. 문제 내용·파일 이름·API 키는 들어가지 않아요.</li>
          <li>AI 분석 중에 창이 닫혀도 분석은 계속돼요. 다시 열면 오른쪽 위 알림과 함께 결과가 기록에 저장돼요.</li>
          <li>
            화면 위에 <b>새 버전이 있어요</b>가 보이면 검은 창을 닫고 <b>업데이트.bat</b>을 실행하세요(git으로 받은 폴더는 시작하기.bat이 자동으로 받아요).
          </li>
          <li>검은 창이 바로 닫히면 다른 프로그램이 3000번 포트를 쓰고 있을 수 있어요. 컴퓨터를 다시 시작해 보세요.</li>
        </ul>
      </Section>

      <Section icon={ShieldCheck} title="개인정보·안전">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>학생이나 다른 사람이 나오는 영상은 올리지 마세요.</li>
          <li>무료 등급 API 키로 분석하면 Google이 영상과 응답을 서비스 개선에 쓸 수 있어요(결제를 연결한 유료 등급은 쓰지 않음).</li>
          <li>영상은 브라우저 안에서 압축되고, AI에는 압축된 분석용 영상만 보내요. 프로그램은 이 컴퓨터에서만 접속할 수 있어요.</li>
        </ul>
      </Section>

      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/" className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700">
          <Video className="size-4" aria-hidden /> 새 분석 시작
        </Link>
        <Link href="/history" className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
          <History className="size-4" aria-hidden /> 기록·다음 연습 계획
        </Link>
        <span className="flex items-center gap-1.5 px-2 py-2 text-xs text-slate-500">
          <Archive className="size-3.5" aria-hidden /> <Repeat2 className="size-3.5" aria-hidden /> 문제 보관함과 다시 연습은 리포트·새 분석 화면에 있어요
        </span>
      </div>
    </div>
  );
}
