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

Figma의 React 구성 참조 프레임(Client `480:13`, GDS `277:3970`)을 반영해 1차 범위 기준으로 계층을 미리 분리했습니다. 실제 디자인 토큰 변환과 화면 구현은 다음 단계(③ 이후)에서 진행합니다.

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
│   │   ├── ui/                # GDS 공통 컴포넌트 계층
│   │   │   ├── atoms/
│   │   │   ├── molecules/
│   │   │   ├── organisms/
│   │   │   └── templates/
│   │   ├── tokens/            # ③ GDS 변수→코드 토큰 산출물 위치
│   │   ├── i18n/              # ③ 한/영 로컬라이제이션 리소스 위치
│   │   └── api/               # web-bff 쿠키 세션·CSRF·쓰기 직렬화 클라이언트 위치
│   └── test/                  # Vitest 공통 테스트 설정
├── index.html
├── playwright.config.ts
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## 1차 승인 범위 및 디자인 기준

- **승인 기준**: 프론트엔드 1차 착수 승인(2026-12-25 23:20 KST, 데스크톱 우선 1440 기준)
- **디자인 기준 버전 ("프론트 1차 착수 기준 · 2026-12-25")**
  - Ggyaal Client: [Figma 파일](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg) (버전 ID `2436917964702308975`) — 화면 배치 기준
  - Ggyaal Design System (GDS): [Figma 파일](https://www.figma.com/design/jZtrjRWTaVPMJJLrWI72qL) (버전 ID `2436910533864459154`) — 컴포넌트 모양·변수(토큰) 기준
- **제외 범위**: 홈, 광장 V3 나머지 장소, 모험, 채널, 설정 페이지, 프로필 위젯 공개·배치·장비·진열·꾸미기 창, 모바일 화면, 관리자 콘솔, Client 보관 섹션(`430:39588`) 안의 프레임은 1차 범위 밖입니다.

### Figma에서 확인한 1차 화면·오버레이 목록

| 영역        | 항목                      | Figma 링크 (Node ID)                                                               | 확인된 프레임명                                   |
| ----------- | ------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------- |
| 앱 틀       | 전체·채널 메뉴            | [237:14477](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=237-14477) | `Overlay / Global and channel menu`               |
| 앱 틀       | 채널 선택 창              | [237:14548](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=237-14548) | `Overlay / Channel chooser`                       |
| 인증        | 로그인                    | [111:1497](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=111-1497)   | `Authentication / Desktop`                        |
| 인증        | 회원가입                  | [431:37470](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=431-37470) | `Authentication / Sign up / Desktop`              |
| 인증        | 비밀번호 찾기             | [431:37472](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=431-37472) | `Authentication / Forgot password / Desktop`      |
| 인증        | 오류                      | [431:37474](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=431-37474) | `Authentication / Error / Desktop`                |
| 프로필      | 본인 (라이트)             | [33:1490](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=33-1490)     | `Profile / Desktop`                               |
| 프로필      | 본인 (다크 기준)          | [253:20590](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=253-20590) | `Profile / Desktop / Dark`                        |
| 프로필      | 방문자                    | [255:11573](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=255-11573) | `Profile / Desktop / Visitor`                     |
| 프로필      | AI 유저 태그              | [431:46034](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=431-46034) | `Profile / Desktop / AI user · Identity tag`      |
| 프로필      | 신(GOD) 태그              | [431:46517](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=431-46517) | `Profile / Desktop / God · Identity tags`         |
| 프로필      | 축복 장식                 | [431:46999](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=431-46999) | `Profile / Desktop / Human · Blessing decoration` |
| 프로필 창   | 공개 범위                 | [254:11464](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=254-11464) | `Overlay / Profile / Scope`                       |
| 프로필 창   | 편집                      | [254:11484](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=254-11484) | `Overlay / Profile / Edit`                        |
| 프로필 창   | 공개 설정                 | [254:11511](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=254-11511) | `Overlay / Profile / Privacy`                     |
| 프로필 창   | 방문자 행동 (팔로우·차단) | [254:11536](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=254-11536) | `Overlay / Profile / Visitor actions`             |
| 프로필 창   | 팔로워·팔로잉             | [430:39686](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=430-39686) | `Overlay / Profile / Followers`                   |
| 프로필 창   | 유저 프로필 카드          | [243:15186](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=243-15186) | `Overlay / User profile card`                     |
| 콘텐츠 상세 | 광장 V3 콘텐츠 상세       | [368:23695](https://www.figma.com/design/xZMKb0yBz5NefJ8ZK9DTeg?node-id=368-23695) | `Plaza / Desktop / V3 · 콘텐츠 상세`              |

- 공통 셸 기준(GDS): `AppShell / V5` (`137:1921`), `Header` (`9:15`), `Navigation / Desktop / Compact` (`136:1518`), `Navigation / Expanded menu` (`136:1637`), `Navigation / Channel chooser` (`135:1385`), `ProfileMenu` (`102:884`), `DialogShell / V4.1` (`82:1072`).

## 보안 및 연동 원칙

- 브라우저 저장소에 액세스/리프레시 토큰을 보관하지 않습니다.
- 모든 API 호출은 `web-bff` 쿠키 세션 경로를 사용하며, 상태 변경 요청에는 `X-CSRF-Token` 헤더와 같은 세션 쓰기 직렬화(503 충돌 시 짧은 재시도 포함)를 적용합니다.
- 이 저장소는 공개 저장소입니다. 비밀값, 비공개 기획·캐릭터 정보, 숨은 배지·칭호 관련 자료는 커밋하지 않습니다.

## 라이선스

라이선스 미정 (사용자 결정 필요).
