# 제3자 구성 요소 안내 (Third-party notices)

이 프로젝트의 코드는 [MIT 라이선스](LICENSE)입니다. 설치 파일·앱에는 아래 오픈소스가 함께 들어가며, 각자의 라이선스를 따릅니다.

| 구성 요소 | 버전 | 라이선스 | 비고 |
| --- | --- | --- | --- |
| Next.js | 16.5.0 | MIT | 웹 서버·화면 |
| React · React DOM | 19.3.1 | MIT | |
| Electron | 45.6.2 | MIT | 데스크톱 앱 (Chromium·Node.js 포함 — 각 라이선스는 앱 안 `LICENSES.chromium.html` 참고) |
| @ffmpeg/ffmpeg · @ffmpeg/util | 0.12.x | MIT | 브라우저 안 영상 압축 |
| **@ffmpeg/core (ffmpeg.wasm)** | 0.12.10 | **GPL-2.0-or-later** | 별도 실행 파일(WebAssembly)로 들어 있으며 수정하지 않았습니다. 소스: https://github.com/ffmpegwasm/ffmpeg.wasm · https://ffmpeg.org |
| @google/genai | 3.7.0 | Apache-2.0 | Gemini API |
| better-auth | 1.7.30 | MIT | (서버 모드 로그인) |
| jose | 6.x | MIT | ID 토큰 검증 |
| zod · zustand · clsx | | MIT | |
| qrcode | 1.5.4 | MIT | 휴대폰 연결 QR |
| lucide-react | 1.88.0 | ISC | 아이콘 |
| Pretendard | 1.3.9 | SIL OFL 1.1 | 글꼴 |
| Radix Colors (@radix-ui/colors) | 3.0.0 | MIT | 다크 모드 색 단계 (빌드 때 CSS로 생성) |
| wavesurfer.js | 8.1.1 | BSD-3-Clause | 실전 녹화 중 마이크 소리 물결 |
| Astryx (@astryxdesign/core · theme-neutral) · StyleX | 0.7.21 · 0.19.2 | MIT | 화면 컴포넌트·테마 |
| Motion | 15.0.2 | MIT | 화면 전환·탭 표시 움직임 |
| Recharts | 3.11.3 | MIT | 리포트 레이더·기록 추이 그래프 |

## OpenAI 'Sign in with ChatGPT' DevKit

ChatGPT 플랜 연결은 OpenAI가 공개한 **HTTP 문서**(https://developers.openai.com/siwc)대로 직접 구현했습니다.
`openai/sign-in-with-chatgpt-devkit`의 코드·파일은 **가져오거나 포함하지 않았습니다.** DevKit은 비상업 라이선스(Sign-in with ChatGPT DevKit Noncommercial License v1.0)라서, MIT인 이 프로젝트와 섞지 않기 위해서입니다.
"ChatGPT"·"OpenAI"는 OpenAI의 상표이며, 화면 문구는 OpenAI의 UI 지침을 따릅니다.
