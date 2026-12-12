# imyong-coach 유지보수·확장 계획 (2026-12-09)

브랜치: `refactor/scale-feedback-oauth` · 작성 기준 커밋 `f62b183`
이 문서는 "무엇을, 왜, 어떤 순서로, 무엇을 일부러 안 하는지"를 정하는 결정 문서입니다.

---

## 0. 현재 상태 진단 (Phase 0)

### 누구를 위한 앱인가
- **사용자**: 초등 특수교사 임용 2차를 준비하는 수험생(그리고 스터디·지도 교사). 채점표가 『끈기 임용 2차 초등특수』·『2025 유·초등 특수교사 임용시험의 모든 것』을 융합해 만들어져 있고, 프롬프트도 "한국 초등 특수교사 임용시험 2차 평가위원"으로 설정돼 있음.
- **핵심 루프**: 문제(문제지 글·사진·PDF·시간 조건) 입력 → 웹캠 녹화 또는 영상 업로드(실전 모드는 구상 타이머 → 자동 녹화) → 브라우저에서 ffmpeg.wasm 압축(480p·1fps·16kHz 모노) → 서버가 Gemini Files API 업로드 → Gemini 멀티모달 **한 번의 호출**로 발화 기록 + 구간 피드백 + 채점표 점수 + 대체 발문/답변 + 점검표 + 총평(Structured Output) → 코드가 검증·보정(`normalize.ts`) → 리포트 → 기록(IndexedDB) → 지난 피드백 반영 확인·구간 다시 연습·다음 연습 계획.
- **모드**: 수업실연(도입·전개·정리, 수업 조건 충족, 수업 흐름 22항목), 심층면접(구상형·즉답형, 문항별 4요소 점수·유형 type 1~10, 자기점검표, 스터디 양식). 지도안·수업나눔 전용 모드는 **없음**.

### AI 호출과 키
- 키는 서버 `.env.local`의 `GEMINI_API_KEY` 하나. 브라우저로 나가지 않음(이미 "키는 서버에만" 원칙이 지켜지고 있음).
- 서버는 `127.0.0.1`에만 열리고, 모든 API 라우트가 `foreignRequestReason()`으로 localhost·same-origin만 받음(DNS 리바인딩 방어 포함).
- 재시도(5xx·429·연결 끊김, 최대 2회), 스키마 거부 시 지시문 폴백, mediaResolution 거부 시 폴백, 분석 작업 복구(`.data/analysis-jobs/`)까지 이미 견고함.

### 상태는 어디에
- 분석 기록·문제 보관함·설정: **브라우저 IndexedDB/localStorage**. 학교·집 사이는 드라이브 폴더 동기화·JSON 백업.
- 서버 쪽 상태: 진행 중 작업(메모리 + `.data/analysis-jobs/*.json`, 24시간)뿐. DB 없음.

### 약한 곳 (이번 작업이 겨냥하는 것)
| 문제 | 영향 |
| --- | --- |
| **한 사람·한 PC 전제**: localhost 전용, 로그인 없음, 키 하나 | 여러 사람에게 열 수 없음. 열면 누구나 운영자 키로 분석 가능 |
| 요청 제한·할당량·비용 상한 없음 | 공개 배포 시 비용 폭주 위험 |
| 분석 작업 번호만 알면 결과 조회·취소 가능 | 다중 사용자에서 남의 결과 열람(작업 번호는 UUID라 추측은 어렵지만 소유자 확인이 없음) |
| 설정이 `process.env`를 곳곳에서 직접 읽음, 검증 없음 | 배포 설정 실수를 늦게 발견 |
| 로그가 `console.*` 자유 형식 | 다중 사용자 운영 시 추적 불가 |
| AI 호출 전체 제한 시간 없음(재시도만 있음) | 걸린 요청이 서버 자원을 붙잡음 |
| AI 제공자가 Gemini에 하드코딩 | 사용자가 이미 낸 구독(ChatGPT)이나 다른 키를 쓸 수 없음 |
| **프롬프트 버전 없음, 피드백 품질 회귀 점검 없음** | 지시문을 고쳐도 좋아졌는지/나빠졌는지 알 수 없음 |
| 심층면접 꼬리질문이 "만능틀 답변의 ifStuck 한 줄"에만 있음, 두괄식 판단이 영역 점수에 묻힘 | 실제 면접(추가 질문·두괄식 요구)에 비해 연습 포인트가 약함 |
| 단위 테스트가 Playwright e2e 실행기 안에만 있음 | CI에서 빠른 회귀 점검이 어려움 |

---

## 1. 사례 조사 요약 (Phase 1)

| 서비스 | 피드백이 실제로 하는 일 | 임용 면접에 맞는 점 | 안 맞는 점 |
| --- | --- | --- | --- |
| [Google Interview Warmup](https://blog.google/outreach-initiatives/grow-with-google/interview-warmup/) | 답변 받아쓰기 + "직무 관련 용어·자주 쓴 말" 하이라이트, **점수를 매기지 않음** ([SEJ](https://www.searchenginejournal.com/google-launches-tool-for-practicing-job-interviews/450959/)) | 키워드 커버리지 시각화 → 이미 있는 `keywordsCovered/Missed`와 같은 방향 | 채점·평가 기준이 없음. 임용은 채점표가 핵심 |
| [Yoodli](https://yoodli.ai/blog/ai-speech-coaching-explained) | 군말·말 속도·음량·시선 지표, 군말 비율 목표 제시, 타임스탬프 코칭 공유 ([Toastmasters 제휴](https://www.toastmasters.org/about/partnerships/yoodli)) | 전달력 지표는 이미 `speech.ts`에 있음(음절/분·군말·멈춤). 코치 공유는 스터디에 유용 | 영어 중심, 내용 채점 약함 |
| [Huru](https://www.g2.com/products/huru-huru/reviews) | 모바일 모의면접, 전달(속도·군말·바디랭귀지) 중심. "군말만 채점하고 답 내용은 안 본다"는 사용자 지적([포럼](https://www.finalroundai.com/community/t/huru-scored-my-filler-words-but-never-my-actual-answer/236), 경쟁사 커뮤니티라 감안) | 반면교사: **내용 채점(근거 인용)** 이 우리 차별점 | 한국어 미지원 |
| [Big Interview](https://mspoweruser.com/final-round-ai-alternative/) | 질문 은행 + 녹화 답변 AI 피드백 + 커리큘럼 | 문제 은행·커리큘럼 → 우리 "문제 보관함·다음 연습 계획"과 대응 | 일반 취업 면접 |
| [Final Round AI](https://techpoint.africa/guide/final-round-ai-review-2/) | 모의면접 + 실시간 보조(Stealth) + 사후 디브리프 | 사후 디브리프 구조(강점·개선·다음 할 일)는 이미 summary 형식과 같음 | **실시간 몰래 보조는 시험 윤리상 배제** |
| [뷰인터(제네시스랩)](https://apps.apple.com/mt/app/viewinter/id1434802044) | 표정·시선·호감도 등 소프트스킬 지표, 기업용은 지표별 점수·총평([설명](https://wikidocs.net/128261)) | 비언어 관찰(시선 분배·자세)은 자기점검표에 이미 있음 | "호감도" 같은 불투명 점수는 근거 중심 원칙과 충돌 → 채택 안 함 |
| 임용 전용 AI 앱 | 검색에서 **검증 가능한 임용 2차 AI 피드백 앱은 찾지 못함**. 사람 코칭(지도안 첨삭·실연 영상 피드백, [크몽 예](https://kmong.com/gig/618232))이 주류 | 사람 코치가 주는 것(근거·대안 대사·꼬리질문 대비)을 AI가 대체하는 것이 이 앱의 자리 | — |

오픈소스 참고(코디네이터 제공, 구조만 참고·코드 복사 안 함): [Tameyer41/liftoff](https://github.com/Tameyer41/liftoff)(녹음→전사→피드백), [dwain-barnes/interview-room](https://github.com/dwain-barnes/interview-room)(셋업→브리핑→면접→점수 디브리프), [ninadnaik10/speaksure](https://github.com/ninadnaik10/speaksure)(WPM 등 지표+LLM), [amar-chheda/InterviewWarmupLocal](https://github.com/amar-chheda/InterviewWarmupLocal), [adrianhajdin/ai_mock_interviews](https://github.com/adrianhajdin/ai_mock_interviews). GitHub에 임용 2차 전용 오픈소스는 없음(코디네이터 확인).

### 공식 평가 요소 (채점표 근거)
- 법령: 제2차 시험 방법은 시·도교육감이 정함 — [교육공무원 임용후보자 선정경쟁시험규칙](https://ko.wikisource.org/wiki/%EA%B5%90%EC%9C%A1%EA%B3%B5%EB%AC%B4%EC%9B%90_%EC%9E%84%EC%9A%A9%ED%9B%84%EB%B3%B4%EC%9E%90_%EC%84%A0%EC%A0%95%EA%B2%BD%EC%9F%81%EC%8B%9C%ED%97%98%EA%B7%9C%EC%B9%99)(현행은 [국가법령정보센터](https://www.law.go.kr)에서 확인). 2013년 개편으로 2차가 수업실연·심층면접 중심이 됨.
- 경기도교육청 2026학년도 유·초·특수(유·초) 공고(제2025-603호·618호): **교직적성 심층면접 = 교사로서의 적성·교직관·인격 및 소양**, 구상형·즉답형 문항 구성, 수업실연은 평가원 위탁 출제·구상형 — [공고 PDF](https://www.goe.go.kr/resource/goe/na/bbs_2583/2025/12/1c6240f0-5a33-40dd-aaad-85cfd485a885.pdf), [변경사항 안내](https://www.goe.go.kr/resource/goe/na/bbs_2583/2025/09/a4535687-19d6-4951-a6ec-8cdc6a0ccc2c.pdf).
- 서울 2025학년도 공고: 교직적성 심층면접 40점, 수업실연 40~45점, 수업실연 구상 20분·평가 20분 — [공고 PDF](http://att.pmg.co.kr/gosiplan/Files/202412/20241226-sen.pdf).
- 지역·연도마다 문항 수·시간이 다르므로 **시간 조건은 계속 사용자가 입력**(기존 설계 유지). 이번에 채점표 `source`에 공식 평가 요소 근거 줄을 추가.

### "구독 계정으로 AI 쓰기" 조사 (코디네이터 변경 요청 반영)
1차 문서로 확인한 사실과 결정:

| 구독 | 공식 경로 | 결론 |
| --- | --- | --- |
| **ChatGPT Plus/Pro** | **Sign in with ChatGPT(SIWC) — 플랜 사용**. 오픈소스·로컬 실행 앱은 셀프서비스(`client_id=dynamic_agent_client`로 동적 등록), 유료·원격 호스팅 앱은 [관심 신청서](https://openai.com/form/sign-in-with-chatgpt-interest/) 후 승인 — [개요](https://developers.openai.com/siwc/token-sharing-open-source), [등록·로그인](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) | **로컬 모드에 구현**. 호스팅 모드는 OpenAI 승인 전까지 꺼 둠(화면에도 명시) |
| xAI SuperGrok | 공개 제3자 OAuth 등록 경로 없음. 커뮤니티 구현은 Grok CLI의 client ID를 재사용([예](https://github.com/gm2211/skim/pull/210)) | **구현 안 함**(남의 client ID 재사용 금지). xAI는 API 키로만 지원. 공식 등록이 생기면 `responses` 엔진에 토큰 공급자만 추가하면 됨 |
| Claude Pro/Max | 제3자 앱에서 구독 OAuth 금지 — [Claude Code 법적 고지](https://code.claude.com/docs/en/legal-and-compliance.md), [The Register](https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access) | **API 키만** |
| Google AI Pro/Ultra | Gemini CLI OAuth를 제3자 앱이 쓰는 것은 약관 위반, API 키가 지원 경로 — [Gemini CLI FAQ](https://geminicli.com/docs/resources/faq/) | **API 키만**(기존 방식) |

SIWC 플랜 사용의 제약(1차 문서, [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)):
- `POST https://api.openai.com/v1/responses`만, `store:false`·`stream:true` 필수, `max_output_tokens`·`temperature` 등 금지.
- **입력: 텍스트·이미지·파일만. 오디오·비디오 입력과 전사(transcription) API는 지원 안 함.**
- 리다이렉트는 `http://127.0.0.1:<port>/<고정 경로>`만(‘localhost’ 금지). 토큰: 액세스 1시간, 리프레시 30일(회전), 동시 갱신 직렬화 필요([계정·세션](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)).
- 한도 초과는 `429 subscription_sharing_usage_limit_exceeded` — 다른 결제 경로로 **몰래 바꾸지 말 것**, "Manage usage"(https://chatgpt.com/settings/usage)를 1순위 행동으로([오류·복구](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery), [UI 지침](https://developers.openai.com/siwc/ui-ux-guidelines)).
- 공식 DevKit([openai/sign-in-with-chatgpt-devkit](https://github.com/openai/sign-in-with-chatgpt-devkit))은 **비상업 라이선스**이고 npm에도 없음 → **코드를 가져오지 않고 문서화된 HTTP API에 직접 구현**(`fetch` + `jose`로 ID 토큰 검증). 이 앱이 나중에 유료화돼도 라이선스 문제가 없음.

**핵심 설계 귀결**: 영상·음성은 ChatGPT 구독으로 보낼 수 없으므로, 구독(및 Gemini 외 키)으로 분석할 때는 **2단계**로 나눔.
1. **인식(Perception)** — Gemini가 영상을 보고 *발화 기록 + 비언어 관찰 로그(시각·자세·시선·자료·판서)* 만 짧게 출력(저렴, 무료 등급 Hydrogen 가능).
2. **채점(Judgment)** — 선택한 엔진(ChatGPT 구독·OpenAI·Claude·Grok 키)이 같은 채점표·같은 지시문으로 발화 기록·관찰 로그·문제지(이미지/PDF)를 읽고 리포트 JSON을 작성 → 기존 검증(`toReport`) 그대로.
- Gemini 엔진(기본)은 지금처럼 **한 번에** 영상을 직접 봄(품질 최고). 2단계 엔진은 영상을 직접 보지 못하므로 비언어 기준 판단이 관찰 로그에 의존한다는 점을 화면·리포트에 표시.

---

## 2. 목표 구조 (Phase 2 결정)

### 배포 모드 두 가지 — 같은 코드
| | `APP_MODE=local` (기본, `시작하기.bat`) | `APP_MODE=hosted` |
| --- | --- | --- |
| 접속 | `127.0.0.1`만, localhost·same-origin 검사(지금과 동일) | 공개 URL(`APP_URL`), Origin/`Sec-Fetch-Site` 검사 |
| 로그인 | 없음(지금과 동일) | **Google·카카오·네이버 OAuth**(better-auth) |
| AI 비용 | 내 `.env.local` 키 또는 **내 ChatGPT 구독** | 운영자 서버 키(할당량·월 예산 상한) |
| 상태 | 브라우저(IndexedDB) | 브라우저 + 서버 SQLite(사용자·세션·사용량) |
| 요구 Node | 20+ (지금과 동일, SQLite 안 씀) | 22.13+ (`node:sqlite`) |

### 모듈 경계 (파일 이동 최소화)
```
src/lib/server/     플랫폼(서버 전용): env.ts(zod 설정) · log.ts(구조화 로그) · guard.ts(요청 검사: 모드별 인증·출처)
                    quota.ts(분당 제한·일일 할당량·월 예산) · db.ts(hosted: node:sqlite) · auth.ts(better-auth)
                    secretBox.ts(자격 증명 암호화 저장)
src/lib/ai/         AI 제공자 계층(서버 전용): engines.ts(엔진 목록·결제 주체) · perception.ts(Gemini 인식 단계)
                    responses.ts(OpenAI Responses SSE: ChatGPT 구독·OpenAI·xAI) · anthropic.ts · judge.ts
                    chatgpt/ (SIWC: oauth.ts·store.ts)
src/lib/gemini/     기존 Gemini 제공자(그대로) — 한 번 분석·업로드·연습·점검
src/lib/quality/    피드백 품질: reportLint.ts(결정적 점검) — 서버·평가셋·테스트 공용
src/lib/…           도메인(채점표·스키마·기록·계획 등, 그대로)
src/components/…    UI(그대로 + 엔진 선택·ChatGPT 연결·로그인)
evals/              피드백 평가셋(샘플 리포트 → 기대 점검 결과)
test/               node:test 단위 테스트(Playwright 없이 몇 초)
```
- **추상화 원칙**: 구현이 둘 이상인 곳에만 seam을 둠. "Judge 엔진"은 Gemini(직접)·Responses(구독/OpenAI/xAI)·Anthropic 3가지 → seam 필요. **STT 추상화는 만들지 않음**: 전사는 Gemini가 분석과 같이 하고(인식 단계 포함), 구독 경로는 오디오를 받지 못하므로 두 번째 구현이 없음.

### 저장소 선택: `node:sqlite` (hosted 모드만)
- 왜: Node 22.13+에 내장 → 새 네이티브 의존성 없음(better-sqlite3 빌드 문제 없음), better-auth가 `DatabaseSync`를 직접 지원, 단일 서버 배포(VM·컨테이너 1대)에 충분.
- 한계(`ponytail:` 주석으로 표시): 단일 인스턴스 전제. 서버리스(Vercel 등)·수평 확장이 필요해지면 Postgres(better-auth Kysely 어댑터 교체) + 분당 제한을 Redis로. 분석 기록은 여전히 브라우저에 있으므로 DB가 커지지 않음.
- local 모드는 DB를 아예 열지 않음(Node 20 사용자·`.bat` 흐름 보호). ChatGPT 자격 증명은 `.data/chatgpt-credentials.json`(권한 0600, AES-256-GCM 암호화)에 저장 — 1차 문서가 권하는 "로컬 파일" 방식.

### 요청 보호·비용
- 모든 API 라우트 입구를 `guardRequest()` 하나로: local=기존 검사, hosted=세션 필수 + 출처 검사 + (AI 요청이면) 분당 제한 + 일일 할당량 + 월 예산.
- 할당량 기본값: 분석 5회/일·연습 확인 20회/일·분당 6회(환경변수로 조정). 월 예산(`BUDGET_USD_PER_MONTH`)을 넘으면 서버 키 분석을 멈춤(사용량 표 `usage`에 토큰·예상 비용 기록).
- 분석 작업 복구에 **소유자** 기록 → 다른 사용자는 조회·취소 불가.
- AI 호출 전체 시간 제한(`AI_TIMEOUT_MS`, 기본 15분) — 기존 재시도와 결합.

### 피드백 품질 (임용 의도에 맞춘 개선)
1. **프롬프트 버전**(`PROMPT_VERSION`)을 meta·기록에 남김 → 기록 화면·평가셋에서 버전별 비교 가능.
2. **결정적 품질 점검 `reportLint`**(AI 비용 없음): 인용이 발화 기록에 실제로 있는가, 타임스탬프가 영상 길이 안인가, critical 장면의 기준 점수 ≤2·strength 기준 ≥3(지시문의 일관성 규칙을 코드로), 막연한 근거("전반적으로 좋습니다")·근거 없는 점수, 심층면접 문항별 꼬리질문 유무. 결과를 meta에 남기고 리포트에 "자동 점검" 줄로 보여 줌.
3. **평가셋 `evals/`** + `npm run eval`: 좋은 리포트·일부러 망친 리포트 → 기대 점검 결과. 실제 모델 응답을 `evals/cases/`에 넣으면 같은 기준으로 회귀 확인.
4. **심층면접 꼬리질문**: 문항마다 평가위원이 이어 물을 질문 1~2개 + 의도 + 답변 방향(두괄식 한 문장 → 근거 → 실천). 실전 면접의 추가 질문 대비.
5. **두괄식 구조 판정**: 문항마다 첫 문장 인용과 "결론 먼저인가" 판정(코드가 인용 존재 여부 확인). 스터디 양식의 '논리성'과 연결.
6. 채점표 `source`에 공식 평가 요소(교사로서의 적성·교직관·인격 및 소양) 근거 추가.
- 이미 있는 것은 유지·재사용: 근거 인용·점수 앵커·대체 답변·시간 조건·말하기 지표·기록 추이·다시 연습.

### OAuth 정리
- **(a) 앱 로그인(hosted)**: better-auth 1.7(활발히 유지, Auth.js 후속, Google·카카오·네이버 내장, `node:sqlite` 직접 지원). Arctic은 2026-07 npm에서 지원 중단 표시 → 제외. next-auth v4는 유지보수 모드 → 제외.
- **(b) 구독으로 AI 쓰기**: ChatGPT 플랜(SIWC, 로컬 모드). 화면에 "ChatGPT 플랜 사용 중 · 사용량 관리", 처음 연결 시 "You're using your ChatGPT plan" 안내, 한도 초과 시 "사용량 관리"(1순위) + "Gemini로 다시 분석"(2순위, 사용자가 눌러야만).
- **(c) 서버 키 대체**: Gemini(기본)·OpenAI·Anthropic·xAI 키(있는 것만 엔진 목록에 보임).
- **금지**: 소비자 구독 토큰(Claude·Gemini 앱 로그인) 사용, 역공학·비공개 엔드포인트(`backend-api` 등), 남의 client ID 재사용.

---

## 3. 실행 순서 (작은 커밋 단위)

1. 이 계획서 커밋.
2. 플랫폼: `env.ts`·`log.ts`·`guard.ts`(local은 동작 동일) → 모든 라우트가 guard 사용 → 작업 소유자 확인 → AI 호출 시간 제한. `node:test` 단위 테스트 + `npm test`.
3. 피드백: 프롬프트 버전 → `reportLint` + 평가셋 + `npm run eval` → 꼬리질문·두괄식(스키마·지시문·보정·샘플·화면) → 공식 평가 요소 근거.
4. hosted: `db.ts`·`quota.ts`(분당·일일·예산) → better-auth(Google·카카오·네이버) + 로그인 화면·머리글 → guard에 세션 연결.
5. AI 계층: 엔진 목록·결제 주체 표시 → 인식 단계 → Responses/Anthropic 채점 → SIWC(로컬) 연결·갱신·해제 → 입력 화면 엔진 선택·ChatGPT 카드·한도 초과 처리.
6. CI: `npm test`·`npm run eval` 추가. README·`.env.example` 갱신.

### 이전(마이그레이션)
- 기존 사용자: 아무것도 안 해도 됨. `APP_MODE` 기본값이 `local`, `.env.local` 형식 그대로, `.bat` 그대로, 기록 형식 그대로(새 필드는 모두 optional).
- 예전 기록: 꼬리질문·두괄식·품질 점검 필드가 없으면 화면에서 그 줄을 숨김.
- hosted로 올리기: `.env`에 `APP_MODE=hosted`, `APP_URL`, `APP_SECRET`, OAuth 키 → `npm run build && npm start -- -H 0.0.0.0` (앞단에 HTTPS 리버스 프록시). DB 표는 첫 실행 때 자동 생성.

## 4. 위험과 대응
| 위험 | 대응 |
| --- | --- |
| 2단계(구독) 분석은 영상을 직접 못 봐 비언어 평가가 약함 | 리포트에 "영상 인식은 Gemini 관찰 로그 기준" 표시, Gemini 직접 분석을 기본값으로 유지 |
| SIWC는 프리뷰 — 요청 형식 변경 가능 | 요청 생성은 `responses.ts` 한 곳, 오류 코드 표를 그대로 매핑, 지원 안 하는 필드는 보내지 않음 |
| 구조화 출력(`json_schema`)이 SIWC에서 되는지 문서에 없음 | 스키마를 지시문에 넣는 기존 폴백 방식으로 보내고 응답은 같은 zod 검증 |
| `node:sqlite` 실험 경고(Node 22) | hosted 전용, Node 24 LTS 권장 문서화 |
| 다중 사용자 같은 브라우저에서 IndexedDB 공유 | hosted 안내문에 "개인 기기 사용" 명시. 서버 기록 동기화는 다음 단계 |
| better-auth 의존성 추가(크기) | hosted 경로에서만 동적 import, local 번들·시작에는 영향 없음 |

## 5. 일부러 하지 않는 것 (그리고 언제 할지)
- **서버 쪽 분석 기록 저장/동기화**: 기록 합치기 로직(`history/merge.ts`)이 있으므로 hosted 사용자가 늘면 `/api/history/sync`로 추가. 지금은 브라우저 저장 유지.
- **xAI 구독 로그인**: 공식 등록 경로가 생기면.
- **hosted 모드 ChatGPT 플랜**: OpenAI 파트너 승인(관심 신청서) 후. 승인되면 등록한 콜백 URL·client ID로 `chatgpt/oauth.ts`의 리다이렉트만 바꾸면 됨.
- **별도 STT 엔진**(Whisper 등): 구독 경로가 오디오를 못 받는 한 인식은 Gemini가 맡음. 브라우저 Whisper는 한국어 정확도·용량 대비 이득이 작아 보류.
- **실시간 면접 보조**(Final Round식 Stealth): 시험 윤리상 하지 않음.
- **"호감도" 같은 불투명 점수**(뷰인터식): 근거 중심 원칙과 충돌.
- **지도안 모드·수업나눔 질문**: 의도에는 맞지만 별도 채점표가 필요 — 다음 단계 후보 1순위.
- **Postgres·Redis·큐**: 단일 서버 한계에 닿을 때.

---

## 6. 진행 결과 (2026-12-09, 이 브랜치)

| 계획 | 상태 | 어디 |
| --- | --- | --- |
| 설정 검증·구조화 로그·요청 검사 일원화 | 완료 | `src/lib/server/{env,log,guard}.ts`, 모든 `src/app/api/**` |
| hosted: Google·카카오·네이버 로그인 | 완료 | `src/lib/server/auth.ts`, `/api/auth/*`, `/api/session`, `AuthGate` |
| hosted: 분당 제한·일일 할당량·월 예산·사용량 기록 | 완료 | `src/lib/server/{quota,db}.ts` (취소·응답 잘림 등 AI가 일한 실패도 할당량에 셈) |
| 분석 작업 소유자 확인, AI 호출 제한 시간 | 완료 | `jobs.ts`, `withTimeout` |
| 프롬프트 버전·자동 품질 점검·평가셋 | 완료 | `PROMPT_VERSION`, `src/lib/quality/reportLint.ts`, `evals/` |
| 심층면접 두괄식 판정·꼬리 질문 | 완료 | 스키마·지시문·보정·샘플·문항별 화면(인쇄 포함) |
| 공식 평가 요소 근거 표기 | 완료 | `rubrics/interview.ts` source |
| AI 엔진 계층 + 2단계 분석 | 완료 | `src/lib/ai/*` |
| ChatGPT 플랜(SIWC, local) | 완료 | `src/lib/ai/chatgpt.ts`, `/api/ai/chatgpt`, `EnginePicker` |
| 단위 테스트·CI | 완료 | `test/*.test.mjs`(`npm test`), CI에 `npm test`·`npm run eval` 추가, e2e `29-engines` |

### 남은 일 (우선순위 순)
1. **실제 키로 한 번씩 확인**: ChatGPT 플랜 연결(실제 OpenAI 계정), OpenAI·Claude·Grok 채점, hosted 로그인 3종(각 콘솔에 앱 등록 필요). 이 브랜치의 검증은 가짜 서버·서명한 테스트 토큰으로 했음.
2. **실제 AI 응답을 `evals/recorded/`에 모으기** — 같은 영상을 지시문 버전별로 넣고 `npm run eval -- --max-issues N`을 CI 기준으로.
3. **서버 기록 동기화(hosted)** — `history/merge.ts` 재사용, 사용자별 JSON 한 덩어리.
4. **꼬리 질문 연습** — 리포트의 꼬리 질문을 실전 모드(소리로 읽기)로 바로 연습.
5. **지도안·수업나눔 모드** — 별도 채점표 필요.
6. ChatGPT 플랜 여러 계정 고르기(지금은 한 계정), hosted ChatGPT 플랜(OpenAI 승인 후).
7. 2단계 채점 엔진의 가격표(`models.ts`) — 서버 키로 OpenAI·Claude·Grok을 쓸 때 월 예산에 반영.

---

## 7. 2라운드 결정 (2026-12-09, v1.0.0 PC판)

소유자 요청: "바로 쉽게 쓰게 · 설치 링크까지 · Claude 등 다른 연결도 · 휴대폰에서도". 소유자가 "모두 허용하고 끝까지"라고 해서 아래 결정은 직접 내리고 이유를 남깁니다. 원칙: **소유자 비용 0, 비개발자 교사가 가장 덜 헤매는 쪽.**

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 배포 형태 | **Electron 데스크톱 앱**(Windows .exe·macOS .dmg), Next standalone 서버를 앱 안에 | 기존 스택(Next·Node 서버·ffmpeg.wasm·카메라)을 그대로 씀. Tauri는 Node 서버를 따로 묶어야 하고(sidecar) 맥·윈도 웹뷰 차이(카메라·File System Access)가 커서 제외. `.bat` 사용자는 영향 없음(별도 `desktop/package.json`) | [Next standalone](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) · [electron-builder](https://www.electron.build) |
| 앱 내부 이름 | 영문 `Imyong Coach`, 화면 이름은 한글(CFBundleDisplayName·바로가기) | **한글 productName이면 Electron 45가 맥에서 시작 즉시 SIGTRAP으로 멈춤**(직접 재현·확인), CFBundleName을 바꾸면 'Unable to find helper app' | 이 브랜치 커밋 db30394 이후 |
| 코드 서명 | 하지 않음(유료). 처음 열 때 안내(SmartScreen '추가 정보 → 실행', Gatekeeper 'Control+클릭 → 열기') | 소유자 비용 0 | — |
| 라이선스 | 이 프로젝트 코드 **MIT**. SIWC DevKit 코드는 넣지 않음(비상업 라이선스) → 충돌 없음. ffmpeg.wasm 코어(GPL-2.0+)는 수정 없이 별도 실행 파일로 포함, `THIRD_PARTY_NOTICES.md`에 명시 | 소유자 기본값 지시 | [DevKit](https://github.com/openai/sign-in-with-chatgpt-devkit) |
| 키 보관 | 화면에서 저장 → `settings.json`(AES-256-GCM), 데스크톱은 암호화 키를 **OS 보안 저장소**(Electron `safeStorage` 비동기 API: macOS 키체인·Windows DPAPI)로 보호 | `.env` 편집 없이 쓰기 | [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) |
| SIWC 실행 위치 | 앱이 띄운 **로컬 서버 프로세스**(렌더러 밖)에서. 토큰은 화면으로 가지 않음 | DevKit이 권하는 '로컬 앱 메인 쪽' 취지와 같고, `.bat`·데스크톱이 같은 코드를 씀 | [SIWC 계정·세션](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions) |
| Claude 연결 | 구독 로그인 대신 **OpenRouter OAuth PKCE 로그인**(키 복사 없음) + Claude API 키 | Anthropic 약관상 구독 OAuth 제3자 사용 금지 | [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth) · [키 정보](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key) |
| Gemini 키 없는 사용자 | OpenRouter의 **영상 받는 Gemini 모델**로 영상 인식(분석용 압축본을 이 PC에 24시간 보관 후 전송) | OpenRouter 로그인 하나로 분석 끝까지 | [OpenRouter 영상 입력](https://openrouter.ai/docs/guides/overview/multimodal/videos) |
| 무료 로컬 모델 | Ollama(11434)·LM Studio(1234) 자동 찾기, 2단계 채점, **30B 미만 품질 경고**, 문제지는 글만 | 비용 0 선택지. 영상 인식은 여전히 Gemini 키/OpenRouter 필요(브라우저 Whisper는 v1.1 검토) | [Ollama OpenAI 호환](https://docs.ollama.com/api/openai-compatibility) |
| 휴대폰 | **같은 Wi-Fi QR 연결**(호스팅 없음): PC가 사설망 주소에만 업로드 전용 서버, 1회용 코드(10분)·세션은 연결한 주소에 묶고 2시간, 4MB 조각 업로드·재시도 | 소유자가 호스팅 비용 원치 않음 | — |
| 휴대폰 카메라 | **https 대신 `<input capture>`(휴대폰 기본 카메라·녹음 앱)** | 사설 인증서 설치는 비개발자에게 너무 어려움. 대신 평문 Wi-Fi라 '공용 Wi-Fi에서는 쓰지 마세요' 안내 | [HTML capture](https://developer.mozilla.org/docs/Web/HTML/Attributes/capture) |
| 음성만 녹음한 답변 | 브라우저에서 고정 화면 + 소리 영상으로 변환(ffmpeg.wasm) → 같은 분석 | 파이프라인 재사용 | — |
| 디자인(v1.0) | 다크 모드: Tailwind 색 변수를 **Radix Colors** 다크 단계로 교체(화면 코드 무수정), 휴대폰 아래 탭, 흐름 안내 | 빠르고 안전한 개선. 라이트 모드는 기존 e2e 접근성 점검(대비 4.5:1)을 그대로 통과 | [Radix Colors](https://www.radix-ui.com/colors) |
| 디자인(v1.1) | **Meta Astryx**(React 19 + StyleX)로 기본 컴포넌트를 옮김 — 소유자 지정. shadcn/ui는 쓰지 않음(두 키트 경쟁 방지) | v1.0.0 설치 파일을 먼저 내고 화면별로 옮기기 | [Astryx](https://astryx.atmeta.com) |
| 호스팅 | **v1.0에서는 보류**(PC판만). v1.1에서 Vercel Hobby 웹판: 키·기록은 사용자 브라우저에, AI는 OpenRouter 로그인·본인 키, 서버 DB·운영자 키 없음 | 소유자 비용 0 | — |

### 보안 검토 반영 (v1.0.0에 포함)
읽기 전용 검토(f62b183..ad2dbc9)에서 critical·high 없음. medium 1건(가져간 휴대폰 파일 용량 회계·정리)과 low(켜기 동시 호출, `??`→`||`, hosted 운영자 정보 노출, 인증 요청 시간 제한, 키 가림 패턴, ChatGPT 저장 경합, 응답 확인, 프롬프트 주입 구분자, 공용 Wi-Fi 경고)를 모두 고침. 데스크톱: 외부 링크는 http/https만 열기, 창은 확인한 주소(127.0.0.1)만, 실행마다 새 표로 서버가 이 앱의 것인지 확인.

## 8. v1.1.0 결정 (2026-12-10, Astryx 개편 + 웹·모바일판)

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| Astryx 쓰는 방식 | **미리 빌드된 `astryx.css` + 컴포넌트** + 우리 테마 `imyong`(neutral 확장, `src/themes/imyong/`). 공통 조각을 Astryx로 바꿔 모든 화면에 한 번에 적용: 카드(`ui/Card` → Astryx Card·Heading·Text), 탭(`ui/Tabs` → TabList: 리포트·기록·영상 입력), 휴대폰 아래 탭(TabList 내비게이션), AI 연결 화면 PC·웹(SelectableCardGroup·TextInput·SegmentedControl·Selector·RadioList·Banner·Button), 분석 시작 버튼 | StyleX 컴파일러를 Next 16 Turbopack에 붙이지 않아도 됨. 템플릿(StyleX 소스 복사)은 컴파일러가 필요해 쓰지 않음 | [Astryx](https://astryx.atmeta.com) |
| CSS 겹 순서 | `globals.css` 맨 앞에서 `@layer theme, base, reset, astryx-base, astryx-theme, components, utilities;`를 선언하고, layout에서 globals.css를 가장 먼저 불러옴 | Astryx 겹이 Tailwind보다 먼저 선언되면 가장 약해져 preflight가 Astryx 제목 크기·카드 테두리를 지움(v1.1 첫 판의 '개편이 거의 안 보임' 원인) | [MDN @layer](https://developer.mozilla.org/docs/Web/CSS/@layer) |
| 남색 테마 | Tailwind `indigo-*` 값을 `@theme`에서 남색 단계로 바꿈(화면 코드 63개 파일의 이름은 그대로), Astryx 강조·바탕·글자·선 토큰도 같은 값. 어두운 화면은 Radix indigo 다크 단계(이미 남색 계열) | 한 곳만 고쳐 앱 전체 색이 바뀜. 600 이상은 흰 글자 대비 7:1 이상 | — |
| 리포트 첫 카드 | 점수 원이 차오르며 숫자가 올라감(Motion, '동작 줄이기'면 바로 표시) · 등급 · **가장 보완할 영역 + 다음 연습 1순위 + '집중할 점 3가지 보기' 버튼** · 총평 · 영역별 막대(Astryx ProgressBar) · 균형 레이더(Recharts, 반지름 축 0–5 고정) | "한눈에 어디부터 고칠지". 배지 대신 칸으로 바꿔 Astryx Badge 잘림(1줄 고정 높이·말줄임) 해결 | [Motion](https://motion.dev) · [Recharts](https://recharts.org) |
| 휴대폰 리포트 순서 | 리포트(점수·다음 할 일)가 먼저, 영상·문항은 그 아래, 끝난 분석의 진행 카드는 맨 아래 | 첫 화면 안에 점수와 다음 행동 | — |
| 탭 전환 | 탭 패널이 살짝 떠오르며 바뀜(Motion 0.2초, '동작 줄이기'면 없음). 화살표로 옮기면 바로 선택(자동 선택 방식 유지) | — | — |
| 대체 답변 | **내 답변(기존 표현) ↔ 고친 답변** 나란히(휴대폰은 위아래) | 무엇이 바뀌었는지 바로 보이게 | — |
| 아직 옮기지 않은 것 | (v1.2.0에서 모두 옮김 — 9절) | — | — |
| 웹판 | Vercel Hobby, `NEXT_PUBLIC_APP_MODE=web` 빌드. 로그인은 **OpenRouter PKCE를 브라우저에서**, 키는 IndexedDB(추출 불가 WebCrypto 키로 암호화), AI 요청은 브라우저 → OpenRouter/Gemini 등으로 바로. 서버 DB·운영자 키 없음, CSP로 연결 대상 제한, PWA | 소유자 비용 0, 키가 사용자 기기 밖으로 안 나감 | [OpenRouter OAuth](https://openrouter.ai/docs/guides/overview/auth/oauth) |
| 웹판에서 빠지는 것 | ChatGPT 구독 로그인·내 PC 모델·휴대폰 QR(모두 PC 앱 전용이라 화면에 'PC 앱에서' 표시) | 루프백 로그인·로컬 서버가 필요 | — |
| Vercel 요금제 | Hobby(무료)는 **비상업 용도만** 허용. 유료화·광고를 붙이면 Pro로 옮겨야 함 | 약관 | [Vercel Hobby](https://vercel.com/docs/plans/hobby) |
| 배포 주체 | 코디네이터 계정의 Vercel 프로젝트(`imyong-coach`, 루트 `imyong-coach/`). Git 자동 배포 연결은 실패해서 수동 배포 | 이 작업자는 배포하지 않음 | — |

### 남은 일 (v1.2 이후)
1. 발화 기록 하이라이트(근거 인용 → 영상 시각 이동), 기록 화면에 '가장 약한 영역' 추이
2. ~~남은 고르기 컨트롤(평가 모드·분석 모델·채점 엔진)과 실전·기록 화면 안쪽 버튼을 Astryx로 (e2e 선택자 함께 정리)~~ → v1.2.0에서 완료(9절)
3. 브라우저 Whisper(transformers.js)로 무료 전사 → 내 PC 모델만으로도 분석
4. 서명·자동 업데이트(비용이 생기면), Vercel Git 자동 배포 연결

## 9. v1.2.0 결정 (2026-12-10, Astryx 마무리 + 설치본 실행 점검)

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 남은 고르기 칸 | 평가 모드·분석 모델·채점 엔진을 **SelectableCardGroup**(AI 연결 화면과 같은 카드), 쓸 수 없는 엔진은 `isDisabled`(초점은 받고 aria-disabled) | 한 화면 안에서 고르기 모양이 하나 | [Astryx](https://astryx.atmeta.com) |
| 실전 화면 | 시험 유형은 고르기 카드(SegmentedControl은 칸 높이 24~28px라 휴대폰 32px 터치 점검에 못 미침), 시간 빠른 고르기는 **ToggleButtonGroup**(32px), 동작 버튼은 Button | 25-mobile-a11y 기준 유지 | — |
| 기록 화면 | 동작 버튼은 모두 Button(아이콘만 있는 버튼은 `isIconOnly` + 이름은 `label`). **세부 기준 변화표의 칸 버튼은 그대로**(점수 색이 칸 배경인 표 칸이라 버튼 모양이 아님) | — | — |
| e2e 선택자 | 옛 `label:has-text()`·`input[name=…]` 대신 **역할과 이름**(`radiogroup "평가 모드 선택"` → `radio`). 도우미 `chooseCard`(숨은 라디오를 감싼 카드를 누름)·`chosenValue` (`e2e/lib/app.mjs`) | 화면 구조가 바뀌어도 사람에게 보이는 이름으로 찾음 | — |
| 설치본 실행 점검 | `launch-check.yml`(직접 실행 또는 릴리스에서 호출): **Windows** 조용히 설치(`/S`) → 제거 목록(레지스트리)에서 설치 폴더 찾기 → `--user-data-dir` 임시 폴더로 실행 → `server.log`에서 포트 읽기(3210~3214) → `GET /`가 200 + `<title>임용 2차 AI 코치</title>` → 화면 사진 → 종료(프로세스 트리) → 조용히 제거·흔적 확인. **macOS**는 dmg 열기 → 복사 → 같은 확인. 스크립트 `desktop/scripts/launch-check.{ps1,sh}` | 설치 파일이 '만들어지는지'가 아니라 '설치해서 켜지는지'를 확인. electron-builder NSIS는 `InstallLocation`을 비워 두므로 제거 프로그램 위치로 찾음 | [NSIS 조용히 설치](https://www.electron.build/nsis) |
| 점검 결과(v1.2.0) | 릴리스 실행 48362379460에서 Windows 설치·실행·제거 통과(1분), 그때 찍힌 설치본 창: `docs/screenshots/windows-installed-v1.2.0.png`. 맥 빌드는 실행기 용량 부족으로 배정 실패 → 아래 대체 경로로 로컬 빌드·실행 점검 후 올림 | — | — |
| 릴리스 문 | 릴리스 작업은 **실행 점검 통과 후에만**. 맥 실행기를 못 받아 맥 빌드가 실패하면 Windows만 점검하고 **초안(draft)** 으로 만듦 | 맥 파일 없는 '최신 릴리스'가 잠깐이라도 공개되지 않게 | — |
| 맥 실행기 부족 대비 | GitHub macOS arm64 실행기가 용량 부족으로 배정되지 않을 때(v1.1.0에서 실제로 겪음): 맥에서 `cd imyong-coach/desktop && npm ci && npm run dist:mac` → `bash scripts/launch-check.sh dist/imyong-coach-<버전>-mac-arm64.dmg` → `gh release upload v<버전> dist/*.dmg` → `gh release edit v<버전> --draft=false` | 비용 0인 대체 경로 | — |

### 남은 일 (v1.3 이후)
1. 발화 기록 하이라이트(근거 인용 → 영상 시각 이동), 기록 화면에 '가장 약한 영역' 추이
2. 새 분석 화면의 시간 조건 빠른 고르기(10분·15분…)·고급 설정 안쪽 입력칸도 Astryx로
3. 브라우저 Whisper(transformers.js)로 무료 전사 → 내 PC 모델만으로도 분석
4. 서명·자동 업데이트(비용이 생기면), Vercel Git 자동 배포 연결

## 10. v1.3.0 결정 (2026-12-10, 휴대폰 다듬기 + Astryx 남은 칸)

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 시간 빠른 고르기(새 분석) | **ToggleButtonGroup**(하나만 · 다시 누르면 비움) + 평가원 10분형은 ToggleButton. 고른 칸은 남색 바탕·흰 글자(`globals.css`의 `.astryx-toggle-button-group`) | Astryx 기본 '고름' 표시(옅은 회색)가 휴대폰 햇빛 아래에서 구분이 어려움 | [Astryx](https://astryx.atmeta.com) |
| 연습 달력 | 기록 화면 맨 위 **한 달 7칸 달력**(GitHub식 몇 주 줄 대신) — 360px에서 칸 44px. 칸 = `<td role=gridcell>` 안 버튼, 이름 '12월 8일 (화) 연습 2회 (오늘)', 키보드 ←/→·↑/↓·Home/End·PageUp/Down(한 칸만 Tab 정지점), 진하기 0·1·2·3+ 네 단계에 숫자도 함께. 색은 밝게·어둡게 따로(`--heat-*`, 모두 6:1 이상). 연속 연습일·이번 달 횟수 | 몇 주 줄 히트맵은 휴대폰에서 칸이 18px 안팎으로 작아짐. 오늘 아직 안 했으면 어제까지 이어진 날을 연속으로 셈(`src/lib/history/calendar.ts`, `test/calendar.test.mjs`) | [WAI-ARIA Grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) |
| 아래 시트 | **Astryx BottomSheet**를 감싼 `ui/Sheet`(보이는 제목 + 휴대폰 '뒤로'로 닫기: 열 때 같은 주소 기록 하나를 쌓고 popstate로 닫음). 확인 창은 `useConfirm`(휴대폰 시트 · 큰 화면 AlertDialog). 기록·리포트의 ⋯ 메뉴는 MoreMenu `presentation="adaptive"` | 초점 가둠·Esc·끌어 내리기는 Astryx가 함. 닫힌 시트 안은 그리지 않아 같은 고르기가 두 벌 생기지 않음 | — |
| 휴대폰에서 시트로 옮긴 것 | 분석 모델·채점 엔진(한 줄 요약 → 시트), 영상 가져오기(카메라 `capture` · 사진 보관함 `accept=video/*` · 파일), 기록 삭제·영상만 지우기 확인 | 첫 화면 스크롤 길이를 줄이고 한 손으로 고르게 | — |
| 아래 동작 막대 | `ui/ActionBar`: 휴대폰은 탭 막대 바로 위(`bottom: 4.5rem + safe-area`), 큰 화면은 아래 16px. 화면마다 하나 — 분석 시작 · 실전 시작 · 구상 끝 → 바로 시작 | 엄지 영역에 다음 할 일 하나 | — |
| 구상 타이머 | 큰 **시간 고리**(`exam/TimerRing`, 남은 몫만큼 고리, 1분/25% 남으면 주황, 30초/10% 남으면 빨강, 색은 0.5초에 걸쳐 바뀜). **문제는 고리 아래 `<details>`(처음 펼침)**. 고리가 위로 사라지면 머리글 아래 44px 불투명 시계(IntersectionObserver, 화면 읽기에서는 숨김 — 고리 쪽 `role=timer`만) | 예전 sticky 타이머 상자(약 300px, 반투명)가 스크롤할 때 문제 글을 덮음 | — |
| 녹화 화면 | 휴대폰은 **화면 전체**(`fixed inset-0`, 같은 요소를 큰 화면에서는 2단으로 배치 — 한 벌만 있어 점검 선택자가 그대로), Astryx는 그 안에서만 어두운 테마. **wavesurfer.js 녹음 플러그인 `renderMicStream`**으로 녹화 스트림의 소리 물결만 그림(녹음·트랙은 건드리지 않음), 정지 버튼 80px | 시험장처럼 화면 하나에 집중 | [wavesurfer.js](https://wavesurfer.xyz) |
| 리포트 | 패널을 옆으로 밀면 이전·다음 탭(Motion drag, 손가락 화면에서만, 가로 스크롤 표·입력칸·영상에서 시작하면 밀지 않음). 채점 근거는 `EvidenceChip`(누르면 그 시각으로 영상 이동, 44px), 대체 답변은 위아래로 겹친 카드(내 답변 위에 고친 답변) | 탭 줄만 옆으로 미는 것보다 한 손으로 넘기기 쉬움. 탭 줄 자체도 옆으로 밀림(Astryx) | [Motion drag](https://motion.dev/docs/react-drag) |
| 가장 약한 영역 추이 | Recharts 꺾은선(계열 하나라 범례 없음, 제목이 이름, 2px 선·8px 점·목표 4점 점선, 휴대폰 높이 176px). 색 `--chart-accent` 밝게 #3a5cae · 어둡게 #7c93e6(어두운 바탕 명도 범위·대비 검사 통과) | PLAN 9절 남은 일 1 | [Recharts](https://recharts.org) |
| 움직임 | `MotionConfig reducedMotion="user"`, 화면 전환은 `app/template.tsx`(처음 연 화면은 움직이지 않음 — 서버 그림 그대로), 아래 탭의 알약은 `layoutId`, 누름은 `.press`(scale .96). '동작 줄이기'면 globals.css의 규칙이 CSS 움직임도 끔 | — | — |
| 휴대폰 글자·여백 | 본문 16px 바탕·keep-all·줄 간격 1.6 유지, 휴대폰 h1 26px, 제목 `text-wrap: balance`, 숫자 입력칸 16px(아이폰 확대 방지), `overflow-x: clip`(sticky 유지), 머리글 safe-area | — | — |
| 점검 결과(v1.3.0) | 브랜치 CI 48426367571(전체 e2e 32개 · 웹판 점검) 통과 후 main으로. 릴리스 실행 48428240021: Windows 설치·실행·제거와 macOS(Apple 실리콘) 실행 모두 통과, 맥 실행기가 배정되어 맥 대체 경로는 쓰지 않음. 설치본 창: `docs/screenshots/windows-installed-v1.3.0.png`. 맥 로컬 e2e는 헤드리스 가짜 카메라가 멈춰서 하네스가 캔버스·사인파 카메라로 대신(`E2E_REAL_CAMERA=1`이면 장치 사용) | — | — |
| 아직 손대지 않은 손수 만든 버튼 | ~~문제 보관함(ProblemBar)·웹캠 녹화·진행 카드·다시 연습 화면·휴대폰 쪽 화면 등 약 70개. 저장 공간 일괄 정리 확인은 아직 `window.confirm`~~ → v1.4.0에서 옮김(11절) | 점검 선택자가 많이 걸려 있어 다음 판에서 화면별로 | — |

### 남은 일 (v1.4 이후)
1. ~~위 '아직 손대지 않은 손수 만든 버튼'을 Astryx Button으로 (e2e 선택자 함께)~~ → v1.4.0(11절)
2. 리포트 영상: 휴대폰에서 근거 칩을 누르면 아래로 스크롤하는 대신 떠 있는 작은 플레이어
3. 브라우저 Whisper(transformers.js)로 무료 전사 → 내 PC 모델만으로도 분석
4. 서명·자동 업데이트(비용이 생기면)

## 11. v1.4.0 결정 (2026-12-10, Astryx 남은 버튼 마무리)

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 문제 보관함 | 모든 동작을 Astryx **Button**(아이콘만 있는 이름 바꾸기·삭제는 `isIconOnly` + `label`), 문제 이름·찾기는 **TextInput**, 지난 기록 묶기는 **CheckboxInput**. **휴대폰은 목록과 '이 문제 보관하기' 폼을 아래 시트**로, 큰 화면은 지금처럼 바로 아래 펼침. 첫 줄 두 버튼은 휴대폰에서 위아래로 꽉 차게(한 줄이면 두 번째 버튼이 카드 밖으로 잘려 눌리지 않았음 — 이번 점검에서 찾음) | 한 손으로 고르고, 첫 화면 길이가 늘지 않게 | [Astryx](https://astryx.atmeta.com) |
| 확인 창 | 보관함 불러오기('입력한 문제를 바꿀까요?')·보관함 삭제·**저장 공간 일괄 정리**의 `window.confirm` → `useConfirm`(휴대폰 아래 시트 · 큰 화면 AlertDialog). 이제 앱에 `window.confirm/alert/prompt`가 없음 | 휴대폰 브라우저의 회색 시스템 창 대신 같은 디자인, 위험한 동작은 빨간 버튼 | — |
| 시트 위 시트 | `ui/Sheet`의 '뒤로'로 닫기가 기록마다 번호를 달아, **보관함 목록 시트 위에 삭제 확인 시트**가 떠도 위 시트만 닫힘(예전 방식은 위 시트를 닫을 때 되돌린 기록 때문에 아래 시트까지 닫혔음) | — | [MDN popstate](https://developer.mozilla.org/docs/Web/API/Window/popstate_event) |
| 웹캠 녹화 | 카메라가 켜진 동안은 **녹화 시작 · 카메라 끄기 / 카운트다운 취소 / 녹화 종료가 아래 동작 막대**(`ui/ActionBar`, 그동안 '분석 시작' 막대는 숨김 — 세션 상태 `cameraLive`, 화면당 막대 하나). 녹화 시작은 남색 Button + 빨간 점(Astryx `destructive`는 옅은 분홍이라 '못 누르는 버튼'처럼 보였음). 준비 시간 3초/10초는 **ToggleButtonGroup**, 미리보기는 화면 높이 55%까지(세로 영상에서 막대가 마이크 표시를 덮지 않게) | 다음 할 일이 엄지 아래에 | — |
| 진행 카드 | 분석 중·완료·오류 카드를 Astryx **Card**(오류는 `variant="red"`), 단계 진행은 **ProgressBar**, 동작은 Button(ChatGPT 사용량 관리 링크도 Button `href`). **휴대폰은 완료 카드의 JSON 내보내기·다시 분석을 ⋯ 메뉴(MoreMenu adaptive → 아래 시트)** 로, 녹화 영상 저장은 그대로 보임 | 자주 쓰지 않는 동작으로 첫 화면을 채우지 않게 | — |
| 다시 연습 | 영상 넣는 방법은 **TabList**(`ui/Tabs`), 확인할 모델은 **RadioList**(세로 — 가로면 360~390px에서 'Neon'이 두 줄로 쪼개졌음, 카드 맨 위로 옮겨 아래 막대가 가리지 않게), 진행은 ProgressBar, 영상을 넣으면 **'AI로 확인하기'가 아래 동작 막대**, 녹화·파일 고르기·한 번 더 찍기·말한 시각은 Button | — | — |
| 앱 전체 정리 | 연결 점검·복구 알림·문제지 빼기·모범 예시 빼기·로그아웃·테마 바꾸기·업데이트 알림·휴대폰 연결·지난 기록 열기·자기 채점·구간 필터(ToggleButton)·영상 시각 버튼·폴더 동기화 배지·OpenRouter 복귀를 Button으로. 인쇄 메뉴는 **Popover `presentation="adaptive"`**(휴대폰 아래 시트). 흰 카드 틀(사용 안내·영상 패널·실전 타이머·문제·메모·실전 결과·입력 요약·휴대폰 연결)을 Astryx **Card**로 | — | — |
| 글자 줄바꿈 | 전역 `p, li { text-wrap: pretty }` → **`text-wrap-style: pretty`**(h1~h3은 `balance`). `text-wrap`은 묶음 속성이라 줄바꿈 방식까지 되돌려 Tailwind `truncate`가 앱 전체에서 안 먹고 있었음(웹캠 파일 이름이 세 줄로 쌓인 원인). 말줄임이 살아나자 격자 칸이 긴 이름만큼 넓어져 화면 밖으로 밀려서, **`.grid > * { min-width: 0 }`**(`@layer base`)도 함께 | — | [MDN text-wrap](https://developer.mozilla.org/docs/Web/CSS/text-wrap) |
| 점검 결과(v1.4.0) | 브랜치 CI 48438882792(린트·빌드·타입·전체 e2e 32개) 통과 후 main으로. 릴리스 실행 48440523565: 설치 파일(Windows·macOS) 만들기, **Windows 설치·실행·제거**, **macOS(Apple 실리콘) 실행** 모두 통과 → 초안 아님(맥 실행기 배정됨, 대체 경로 안 씀). 설치본 창: `docs/screenshots/windows-installed-v1.4.0.png`. 머리글 이동 점검은 `role=link[name=…]`로(폴더 동기화 배지의 Astryx 툴팁 설명이 머리글 안 숨은 글자라 `text=기록`이 두 개를 찾았음) | — | — |
| e2e 선택자 | 바뀐 화면의 점검을 `getByRole("button", { name, exact: true })`·`getByRole("textbox", { name })`·`pressed: true`로. 도우미 `loadProblem`(보관함에서 불러오기 + '바꿀까요?' 확인), `confirmAction`은 네이티브 `<dialog open>`(Astryx 시트)도 찾음. 휴대폰 사진 `e2e/phone-shots.mjs`에 `problems`·`webcam`·`progress`·`practice` 화면 추가 | 화면 구조가 바뀌어도 사람에게 보이는 이름으로 | — |

### 일부러 Astryx Button으로 바꾸지 않은 것 (전수 grep 결과, v1.4.0)
`grep -rn "<button" src`에 남은 것과 손수 만든 카드 틀, 그 까닭. `window.confirm/alert/prompt`는 0개.

| 위치 | 무엇 | 까닭 |
| --- | --- | --- |
| `input/PromptInput.tsx` · `input/VideoDropzone.tsx`(첫 번째) | 문제지·영상 끌어 놓기 칸 | 파일을 끌어다 놓는 넓은 칸(drag 이벤트를 받는 표면) — 버튼 모양이 아님 |
| `input/VideoDropzone.tsx`(SourceOption) | 휴대폰 '영상 가져오기' 시트의 카메라·사진 보관함·파일 줄 | v1.3 결정: 아이콘·두 줄 설명이 있는 큰 선택 줄, ClickableCard는 카드 표면만 반응해 키보드로 안 눌림 |
| `input/AnalysisInputForm.tsx`(AiSummary) | 휴대폰 'AI 분석 설정' 한 줄 요약 → 시트 | 지금 고른 값을 두 줄로 보여 주는 요약 줄(시트 열기), 버튼 라벨 하나로 줄이면 정보가 사라짐 |
| `input/AdvancedSettings.tsx` | '고급 설정' 펼치기 머리줄 | 설정 상태 칩(연결 점검 전 등)이 함께 있는 펼침 머리(`aria-expanded`/`aria-controls`) |
| `layout/AuthGate.tsx`(로그인) | Google·카카오·네이버로 계속하기 | 각 회사 로그인 버튼 디자인 규칙(카카오 노랑 #FEE500, 네이버 초록 #03C75A)을 따라야 함 |
| `history/CriterionTrendCard.tsx` | 세부 기준 변화표의 회차 머리칸·점수 칸 | v1.2 결정: 점수 색이 칸 배경인 표 칸 |
| `history/PracticeCalendar.tsx` | 연습 달력 칸 | v1.3 결정: `role=gridcell` 안 버튼, 진하기 네 단계 배경 + 화살표 키 이동 |
| `report/FollowUpCard.tsx`(FollowUpBanner) | 종합 탭 위 '지난 피드백 반영' 요약 줄 | 개선·일부·그대로 숫자가 들어간 한 줄 요약 전체가 누르는 곳(탭 이동) |
| `report/TimestampButton.tsx`(EvidenceChip) | 채점 근거 인용 칩 | v1.3 결정: 여러 줄 인용문 전체를 누르면 그 장면으로 — Button 라벨은 한 줄 |
| `exam/ExamRunner.tsx` | 휴대폰 전체 화면 녹화의 80px 둥근 정지 버튼 | v1.3 결정: 시험장 녹화 버튼 모양(큰 화면에서는 보통 버튼 모양) |
| `lib/server/companionPage.ts` | 휴대폰 연결(QR) 화면 | PC 앱이 휴대폰 브라우저에 보내는 React 없는 HTML 한 장(같은 Wi-Fi 안, 가볍게) |
| 색 있는 안내 상자 | 빠른 시작(QuickStart)·휴대폰 받은 파일 알림·채점 일관성·품질 안내·사용 안내 흐름 | 카드가 아니라 강조 안내(남색·초록·노랑 옅은 바탕). Astryx Card 색 변형은 임용 남색과 맞지 않음 |
| 떠 있는 작은 창 | 점수 그래프·변화표 툴팁, 복구 알림(오른쪽 위 토스트), 실전 머리글 아래 얇은 시계 | 차트 툴팁·토스트·고정 막대라 카드 틀이 아님 |
| 반응형 틀 | 실전 준비·녹화 화면의 `sm:` 카드 틀 | 휴대폰은 화면 전체(카드 없음), 큰 화면만 카드 — Card 하나로 두 모양을 못 냄 |

### 휴대폰 화면 점검 (360·390·430px, 밝게·어둡게)
`node e2e/phone-shots.mjs --widths 360,390,430 --screens problems,webcam,progress,practice`로 찍고 → 고치고 → 다시 찍음. 찾아서 고친 것: ① 보관함 두 버튼이 카드 밖으로 넘침(두 번째 버튼이 잘려 눌리지 않음) ② 녹화 시작이 옅은 분홍(destructive)이라 못 누르는 것처럼 보임 ③ 세로 미리보기에서 아래 막대가 마이크 표시를 덮음 ④ 웹캠 파일 이름이 세 줄로 쌓임(전역 `text-wrap` → truncate 무효) ⑤ 다시 연습 모델 고르기에서 'Neon'이 두 줄로 쪼개짐·아래 막대가 고르기 칸을 덮음 ⑥ ④를 고치자 새 분석 화면 격자 칸이 파일 이름만큼 넓어져 화면 밖으로 넘침(격자 칸 min-width 0) ⑦ 360px 완료 카드에서 ⋯ 버튼이 혼자 다음 줄로. 같은 너비에서 첫 화면·기록·리포트도 다시 찍어 회귀 없음 확인. 최종 사진: `docs/screenshots/phone/`의 `problems-*`·`webcam-*`·`progress-*`·`practice-*`.

### 남은 일 (v1.5 이후)
1. 리포트 영상: 휴대폰에서 근거 칩을 누르면 아래로 스크롤하는 대신 떠 있는 작은 플레이어
2. 브라우저 Whisper(transformers.js)로 무료 전사 → 내 PC 모델만으로도 분석
3. 서명·자동 업데이트(비용이 생기면)

## 12. v1.5.0 결정 (2026-12-12, 휴대폰 개편 + 경기 중등특수 수업실연)

요청: "모바일 사용가능하게 대규모 리팩토링하고 경기도 중특 수업실연에 도움이 되도록 도움자료들 활용해서 만들어봐"(드라이브의 중특 수업 자료, 작년 것 포함). 경기 형식은 공고 원문으로 확인하고, 강의자료·수험서는 핵심어와 요약만 옮김(문장을 그대로 싣지 않음).

| 결정 | 고른 것 | 이유 | 출처 |
| --- | --- | --- | --- |
| 경기 형식 | 2027 경기 중등(특수 포함) 2차: **구상 20분 → 수업설계역량 5분(답변석에 앉아서) → 수업실연 15분(칠판 앞, 수업도구 없이 분필 판서만, 지도안 없음)**, 수업실연(설계 포함) 60점 + 심층면접 40점. 설계는 경기도교육청, 실연은 평가원 출제. 2026에 수업나눔이 없어지고 설계 5분이 생김 | 공고에 적힌 대로 연습해야 시간 감각이 맞음 | [공고 제2026-434호](https://www.goe.go.kr/resource/goe/na/bbs_2583/2026/09/4001dad5-8a82-4073-a393-2375c1bacfbc.pdf) · [공고 제2025-626호](https://www.goe.go.kr/resource/goe/na/bbs_2583/2025/12/e619ab7d-f888-4754-9d36-1bda7bd9a68a.pdf) |
| 경기형 시간 | 시간 조건에 **`designMin`(수업설계역량)** 추가. 실전 모드 '경기 중등형' 한 번에 켜기(구상 20 · 설계 5 · 실연 15), 녹화는 설계+실연을 **한 영상**으로, 설계 시간이 끝나면 '삐' 두 번 + "수업실연 · 칠판 앞에서"로 바뀜. 최대 녹화 15분 → **20분** | 시험장 흐름(설계 답변 뒤 바로 실연)을 끊지 않음 | — |
| AI 채점 | 지시문 `2026-12-12.1`: 페르소나를 유·초·중등 특수로 넓히고 학교급은 문제지를 따름(없으면 초등). 설계 시간이 있으면 **앞 N분은 설계 답변**으로 보고 조건 반영·목표·평가 판단에 쓰되, 수업 운영 점수는 실연 부분에서만, 설계에서 말한 전략이 실연에 보이는지 확인. 실제 길이는 설계+실연 합계와 비교. 설계 시간이 없으면 예전 문장 그대로(평가셋·e2e 23 그대로 통과) | 채점표를 새로 만들지 않고 근거 원칙은 그대로 | — |
| 실연 준비 화면 `/prep` | **한눈에**(형식·평가 요소·알아 둘 것·근거 원문 링크) · **말하기 틀**(설계 5분 9단계 + 실연 15분 12장면, '말할 거리 가리기') · **카드** 14주제 95장(핵심어를 가린 문장 → 눌러서 보기 → **안다/모른다만**, 모르는 것만, 섞기, **자동 넘김** 3·5·8초 + 이 기기 한국어 음성으로 읽기, 화면 안 꺼짐) · **이해**(외울 것이 아닌 '왜') · **연습 문항** 11개(복기 3: 수험서 요약이라 빠진 조건 표시 · 연습용 8) → '경기형 실전으로 녹화' / '찍어 둔 영상 분석에 쓰기' | 성은쌤 앱들의 규칙: 자동재생이 핵심, 카드는 답변에 쓸 키워드만, 채점은 안다/모른다만, 의미 없는 숫자 암기 금지 | 자료 근거는 카드마다 '근거' 한 줄 |
| AI 없이 | 실연 준비는 AI 연결·로그인 없이 동작, 기록은 이 기기 `localStorage`(`imyong-coach:prep:v1`, 다른 탭과 맞춰짐). 웹판 오프라인 틀에 `/prep` 추가(서비스 워커 캐시 v2) | 이동 중 휴대폰으로 외우기 | — |
| 휴대폰 탭 | 아래 탭: 연습 · 실전 · **실연 준비** · 리포트 · 기록. 'AI 연결'은 처음 한 번 쓰는 화면이라 **머리글 아이콘**으로(휴대폰), 큰 화면 머리글에도 '실연 준비' | 매일 쓰는 화면을 엄지 아래에 | — |
| 리포트 영상 | 한 단 화면(1024px 미만)에서 영상이 화면 밖일 때 재생하면 **오른쪽 아래에 작게 떠서 재생**(같은 `<video>`라 끊기지 않음, 영상 자리로 가기·닫기). 근거 칩을 눌러도 읽던 자리에서 스크롤하지 않음 | §11 남은 일 1 | — |
| 녹화 용량 | 휴대폰(640px 미만) 녹화 비트레이트 2Mbps → **1Mbps**(20분 약 150MB) — 실전·웹캠 녹화 | 휴대폰에서 올리는 시간·저장 공간 | — |
| 점검 | 단위 `test/prep.test.mjs`(자료 형식·중괄호 짝·숫자만 가리는 칸 없음·카드 id·경기형 시간·지시문), e2e `32-prep`(아래 탭 → 카드 기록 유지 → 자동 넘김 읽기 → 문항 → 경기형 실전), 휴대폰 사진 `prep` 화면. `feat/**` 브랜치에도 점검(check.yml)과 휴대폰 사진(phone-shots.yml, 바뀐 사진을 같은 브랜치에 커밋) | main에 합치기 전에 화면을 사진으로 확인 | — |

### 점검 결과와 전·후 사진
브랜치 `feat/mobile-gg-prep` CI: 린트·단위 50개·평가셋·빌드·타입·전체 e2e 33개(새 `32-prep`, `03`에 작은 영상 단계) 통과. 휴대폰 사진은 `phone-shots.yml`이 브랜치에서 찍어 커밋. 전·후 묶음: `docs/screenshots/phone/before-after/v1.5-tab-bar-before-after.png`(아래 탭), `v1.5-exam-gg-before-after.png`(실연 녹화 → 경기형 준비·녹화), `v1.5-prep-new.png`(실연 준비 새 화면). 사진을 보고 고친 것: 카드 화면에서 막대가 카드를 가림(머리 글·필터 줄이고 막대를 한 줄로), 360~390px에서 '모른다'가 잘림(휴대폰은 글자만), 실전 시작 막대에서 경기형 요약이 잘림(요약 한 줄 위, 시작 버튼 아래 꽉 차게).

### 자료에서 읽지 못한 것
스캔 PDF(정컴 수업실연 스터디 매뉴얼, 글자 인식 도구 없음), hwp 파일(지도안·시나리오 틀), 10MB가 넘는 1차 이론서, 평가원·경기 중등특수 수업실연 문항 원문(공개되지 않음), 2022 개정 기본교육과정 고시 원문(선택 교과 생활영어·보건은 검증 필요). 세부 채점 기준은 공개되지 않아 '비공식' 표시.

### 남은 일 (v1.6 이후)
1. 실제 2027 경기 중등특수 문항이 나오면 복기로 연습 문항 보강
2. 브라우저 Whisper(transformers.js)로 무료 전사 → 내 PC 모델만으로도 분석
3. 서명·자동 업데이트(비용이 생기면)
