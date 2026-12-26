# platform-web

Ggyaal 웹 클라이언트 저장소입니다. ADR 006에 따라 **React + TypeScript + Vite**로 구성하며, 현재 저장소는 프론트엔드 1차 착수를 위한 앱 골격과 CI 파이프라인 단계입니다.

## 기술 스택 및 환경

- **런타임**: Node.js 26 LTS (`.nvmrc`, `engines.node`)
- **패키지 매니저**: npm (`package-lock.json` 고정, CI `npm ci`)
- **앱/빌드**: React 19, TypeScript 6, Vite 8
- **품질/테스트**: ESLint(flat config) + Prettier, `tsc --noEmit`, Vitest + Testing Library, Playwright(Chromium 1440×900 기준)

## 실행 방법

```bash
# Node 26 LTS 사용 (nvm 예시)
nvm use

# 의존성 설치 (lockfile 기준)
npm ci

# 개발 서버 실행
npm run dev

# 전체 품질 검사 (로컬)
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build

# Playwright 브라우저 최초 1회 설치 후 스모크 테스트 실행
npx playwright install chromium
npm run test:e2e
```

## 스크립트

| 스크립트               | 설명                                                      |
| ---------------------- | --------------------------------------------------------- |
| `npm run dev`          | Vite 개발 서버 실행                                       |
| `npm run build`        | 프로덕션 번들 빌드 (`dist/`)                              |
| `npm run preview`      | 빌드된 `dist/` 로컬 미리보기                              |
| `npm run lint`         | ESLint 정적 검사                                          |
| `npm run format`       | Prettier 코드 포맷 적용                                   |
| `npm run format:check` | Prettier 포맷 검증                                        |
| `npm run typecheck`    | `tsc --noEmit` 타입 검사                                  |
| `npm test`             | Vitest 단위·컴포넌트 테스트 1회 실행                      |
| `npm run test:watch`   | Vitest 감시 모드                                          |
| `npm run test:e2e`     | Playwright 스모크 테스트 실행 (빌드 후 preview 서버 검증) |

## 디렉터리 구조

공통 UI와 도메인 페이지를 분리한 구조로 1차 범위 계층을 미리 구성했습니다. 실제 디자인 토큰 변환과 화면 구현은 다음 단계(③ 이후)에서 진행합니다.

```text
.
├── .github/workflows/ci.yml   # lint, format, typecheck, Vitest, build, Playwright smoke, Gitleaks
├── e2e/                       # Playwright E2E·스모크 테스트
├── src/
│   ├── app/                   # 앱 진입 컴포넌트 및 루트 설정 (현재 "준비 중" 화면)
│   ├── pages/                 # 1차 범위 페이지 계층 (데이터·권한·상태 관리)
│   │   ├── auth/              # 인증 4화면
│   │   ├── profile/           # 프로필 (본인·방문자·다이얼로그)
│   │   └── content/           # 콘텐츠 상세 (헤더 검색 진입)
│   ├── features/              # 도메인별 기능 UI
│   │   ├── auth/
│   │   ├── profile/
│   │   └── content/
│   ├── shared/
│   │   ├── ui/                # 디자인 시스템 공통 컴포넌트 계층
│   │   │   ├── atoms/
│   │   │   ├── molecules/
│   │   │   ├── organisms/
│   │   │   └── templates/
│   │   ├── tokens/            # ③ 디자인 토큰 산출물 위치
│   │   ├── i18n/              # ③ 한/영 로컬라이제이션 리소스 위치
│   │   └── api/               # web-bff 쿠키 세션·CSRF·세션 요청 직렬화 클라이언트 위치
│   └── test/                  # Vitest 공통 테스트 설정
├── index.html
├── playwright.config.ts
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## 1차 범위 및 디자인 기준

- 1차 화면 목록과 Figma 위치는 팀 내부 문서를 참조합니다.
- 1차 구현 범위(데스크톱 우선, 1440 기준):
  - 앱 틀 (헤더, 내비게이션, 언어·테마 전환)
  - 인증 4화면 (로그인, 회원가입, 비밀번호 찾기, 오류)
  - 프로필 (본인, 방문자, 프로필 관련 다이얼로그)
  - 콘텐츠 상세 (헤더 검색 진입)
- 범위 밖 화면은 구현 대상에서 제외하며, 진입 시 "준비 중" 빈 화면으로 둡니다.

## 보안 및 연동 원칙

- 브라우저 저장소에 액세스/리프레시 토큰을 보관하지 않습니다.
- 모든 API 호출은 같은 출처 배포를 전제로 `web-bff` 쿠키 세션 경로(`credentials: 'same-origin'`)를 사용합니다.
- 상태 변경 요청에는 `X-CSRF-Token` 헤더를 첨부하며, 세션 잠금을 사용하는 `web-bff` 호출은 같은 세션의 읽기·쓰기 요청 전체를 하나의 큐로 직렬화합니다. `503`은 세션 잠금 충돌과 하위 서비스·Redis 장애가 같은 상태 코드를 사용하므로 자동 재시도는 `GET`과 멱등한 쓰기 요청으로만 제한합니다.
- 이 저장소는 공개 저장소입니다. 비밀값, 비공개 기획·캐릭터 정보, 숨은 배지·칭호 관련 자료는 커밋하지 않습니다.

## 라이선스

라이선스 미정 (사용자 결정 필요).
