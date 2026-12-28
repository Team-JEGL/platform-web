# platform-web

Ggyaal 웹 클라이언트 저장소입니다. ADR 006에 따라 **React + TypeScript + Vite**로 구성하며, `web-bff`와 같은 출처에서 동작하는 1차 화면(랜딩·홈, 탐색, 콘텐츠 상세, 로그인·가입·이메일 인증, 내 프로필)을 제공합니다.

## 기술 스택 및 환경

- **런타임**: Node.js 26 LTS (`.nvmrc`, `engines.node`)
- **패키지 매니저**: npm (`package-lock.json` 고정, CI `npm ci`)
- **앱/빌드**: React 19, TypeScript 6, Vite 8, React Router, TanStack Query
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

| 스크립트                 | 설명                                                                        |
| ------------------------ | --------------------------------------------------------------------------- |
| `npm run dev`            | Vite 개발 서버 실행                                                         |
| `npm run build`          | 프로덕션 번들 빌드 (`dist/`)                                                |
| `npm run preview`        | 빌드된 `dist/` 로컬 미리보기                                                |
| `npm run lint`           | ESLint 정적 검사                                                            |
| `npm run format`         | Prettier 코드 포맷 적용                                                     |
| `npm run format:check`   | Prettier 포맷 검증                                                          |
| `npm run typecheck`      | `tsc --noEmit` 타입 검사                                                    |
| `npm test`               | Vitest 단위·컴포넌트 테스트 1회 실행                                        |
| `npm run test:watch`     | Vitest 감시 모드                                                            |
| `npm run test:e2e`       | 모의 응답으로 화면 상태를 검증하는 Playwright 테스트 (빌드 후 preview 서버) |
| `npm run test:e2e:nginx` | nginx 템플릿의 헤더와 접근 로그 Playwright 테스트                           |
| `npm run test:e2e:bff`   | 실제 `web-bff` JAR과 연동하는 Playwright 테스트                             |

## 디렉터리 구조

```text
.
├── deploy/nginx/              # 정적 파일과 web-bff를 한 출처로 묶는 nginx 템플릿
├── e2e/                       # 모의 응답 기반 화면 테스트 (데이터는 e2e/support에만 있음)
├── e2e-nginx/                 # nginx 템플릿의 헤더·접근 로그 테스트
├── e2e-bff/                   # 실제 web-bff 연동 테스트와 일회용 스택
└── src/
    ├── app/                   # 라우트, 공통 레이아웃, 전역 스타일
    ├── pages/                 # 화면 (home, auth, content, profile)
    ├── features/              # 도메인별 조회·변경과 UI (session, account, content, profile, preferences)
    └── shared/                # api(BFF 클라이언트), i18n, tokens, ui
```

## 화면과 API

| 경로                       | 화면                   | web-bff API                                               |
| -------------------------- | ---------------------- | --------------------------------------------------------- |
| `/`                        | 비회원 랜딩 / 회원 홈  | `GET /session`, 회원은 `GET /contents`, `GET /categories` |
| `/explore`                 | 검색·분류·태그·정렬    | `GET /contents`, `GET /categories`                        |
| `/contents/:contentId`     | 콘텐츠 상세            | `GET /contents/{id}`와 `/children`, `/like`, `/reviews`   |
| `/me`                      | 내 프로필, 언어·테마   | `GET`·`PATCH /me/profile`                                 |
| `/login`                   | 로그인 진입, 실패 안내 | `GET /auth/login` (전체 페이지 이동)                      |
| `/signup`                  | 회원가입               | `POST /registrations`                                     |
| `/verify`, `/verify-email` | 메일 링크 인증         | `POST /email-verifications`                               |

- 비회원 화면은 `GET /api/v1/session`만 호출합니다. 콘텐츠와 프로필 API는 로그인한 뒤에만 호출합니다.
- 가입·인증 경로는 `src/features/account/accountApi.ts` 한 파일에만 있습니다. `web-bff`가 중계하지 않으면 접수되지 않았다고 안내하며 성공으로 표시하지 않습니다.
- `web-bff`가 지원하지 않는 기능(다른 사용자 프로필, 후기·좋아요 쓰기 등)과 Community는 화면에 두지 않습니다.
- 브랜드 색 외의 토큰은 임시값입니다. 디자인 기준은 팀 내부 문서를 참조합니다.

## 보안 및 연동 원칙

- 브라우저에 액세스·리프레시 토큰을 두지 않습니다. CSRF 토큰은 메모리에만 두고, 저장소에는 언어와 테마만 저장합니다.
- 모든 API는 같은 출처의 `web-bff` 쿠키 세션(`credentials: 'same-origin'`)으로 호출합니다.
- 읽기는 병렬로 보냅니다. `503`을 받은 읽기만 `Retry-After`를 지켜 최대 3회까지 시도합니다.
- 쓰기는 한 번에 하나씩 보내고 `X-CSRF-Token`을 붙입니다. 5xx나 응답 유실 뒤에는 자동으로 다시 보내지 않습니다. CSRF 토큰이 오래됐을 때만 같은 사용자인지 확인하고 한 번 다시 보냅니다.
- 로그아웃은 `web-bff`가 `200`으로 응답하고 다시 조회한 세션도 익명일 때만 완료로 표시합니다. 세션은 끝났지만 `503 BFF_LOGOUT_INCOMPLETE` 등으로 `200`을 받지 못했다면 캐시를 지우고 인증 서버의 로그인 상태가 남을 수 있다고 안내합니다. 세션이 살아 있으면 실패로 표시합니다. 응답의 `redirectTo`로는 이동하지 않습니다.
- 주소에 실린 일회용 값(`token`, `code`, `state`)은 라우터를 만들기 전에 `src/shared/url/secrets.ts`에서 경로와 무관하게 주소와 history에서 지웁니다. 지울지는 파라미터 이름으로 정하므로 `code=404` 같은 검색어·태그·필터 값은 그대로 남습니다. 값 안까지 보는 것은 주소를 담는 `returnTo`(와 관례상 같은 용도인 `next`)뿐이며, 그 안에 일회용 값이 있으면 파라미터를 통째로 지웁니다. 해시는 본문 바로가기(`#main`)만 남깁니다. 라우터가 인증 화면으로 여는 경로일 때만 토큰을 메모리로 넘기며, 화면을 벗어나거나 새로고침하면 사라집니다.
- 로그인 링크의 `returnTo`는 `src/shared/api/loginUrl.ts`에서만 만듭니다. 위의 일회용 값은 어느 경로에서도 싣지 않으며, 로그인·인증 페이지에서는 항상 `/`입니다.
- nginx 접근 로그는 모든 요청을 남기되, 요청 경로와 Referer를 `A-Z a-z 0-9 / . _ ~ -` 밖의 첫 문자(`?`, `#`, `;`, `%` 등)에서 자릅니다. 따라서 어떤 경로든 쿼리와 해시는 남지 않습니다. 남는 항목은 클라이언트 주소, 시각, 메서드, 경로, 프로토콜, 상태, 응답 크기, Referer의 출처와 경로, User-Agent, `X-Forwarded-For`의 IP 주소, 업스트림 상태, 전체 처리 시간, 업스트림 응답 시간입니다. 해석하지 못한 요청(400·414 등)은 요청 줄 대신 `- - -`로 남습니다. Basic 인증의 사용자 이름은 이 서비스가 쓰지 않고 비밀값이 섞일 수 있어 남기지 않습니다.
- `X-Forwarded-For`는 클라이언트가 아무 문자열이나 넣을 수 있으므로 원문 대신 맨 끝에 이어진 유효한 IP 주소만 접근 로그에 남기고, 없으면 `-`로 남깁니다. IPv4는 각 자리가 0~255여야 하고, IPv6는 압축 표기와 IPv4 혼합 표기(`::ffff:192.0.2.7`)까지 받습니다. 포트, 대괄호, 영역(`%eth0`)이 붙은 값은 주소로 보지 않으므로, 앞단 프록시는 주소만 덧붙여야 합니다. 아예 빼지 않은 이유는 앞단 프록시가 끝에 덧붙인 실제 접속 주소가 장애와 남용을 추적하는 데 필요하기 때문입니다. `web-bff`에는 원문을 그대로 전달합니다.
- nginx 오류 로그는 요청 줄과 Referer 전체를 남기고 줄일 수 없으므로 기본으로 끕니다. 이 앱이 쓰는 일반 API 경로에서만 켜고, 그때도 요청 주소나 Referer에 쿼리 등이 있으면 파라미터 이름과 무관하게 켜지 않습니다. 본문이 너무 커서 거부한 요청(413)도 접근 로그에만 남습니다. 앱이 새 API 경로를 쓰면 템플릿의 목록에 추가합니다. 빠뜨리면 `src/shared/api/nginxRoutes.test.ts`가 실패합니다. 오류 로그가 없는 장애는 접근 로그의 상태와 업스트림 상태로 확인합니다.
- `/API/`처럼 대소문자가 다른 API 경로는 `web-bff`에 없는 경로이므로 앱 화면 대신 `404`로 거부합니다.
- `/verify`, `/verify-email`, `/api/v1/auth/callback`은 `Referrer-Policy: no-referrer`, 나머지는 `same-origin`입니다.
- 이 저장소는 공개 저장소입니다. 비밀값, 비공개 기획·캐릭터 정보, 숨은 배지·칭호 관련 자료는 커밋하지 않습니다.

## 배포 산출물

`npm run build`가 만드는 `dist/`가 배포 산출물입니다. 환경 변수나 비밀값은 넣지 않습니다. 공식 nginx 이미지에 다음과 같이 연결합니다.

- `deploy/nginx/platform-web.conf.template` → `/etc/nginx/templates/default.conf.template`
- `dist/` → `/usr/share/nginx/html/`
- `BFF_UPSTREAM` → `web-bff` origin (예: `http://web-bff:8080`)

사용자가 접속하는 HTTPS 주소가 `BFF_BROWSER_ORIGIN`과 정확히 같아야 로그인과 쓰기가 동작합니다. `auth-service`의 `verification-page`는 `<BFF_BROWSER_ORIGIN>/verify`로 설정합니다.

이 nginx 앞에서 TLS를 끝내는 프록시나 CDN도 모든 요청의 쿼리 문자열과 Referer의 쿼리를 로그에 남기지 않도록 따로 설정해야 합니다. 특정 경로만 골라 가리면 인코딩이나 이중 슬래시로 경로를 바꾼 요청이 빠집니다.

## nginx 템플릿 테스트

`npm run build` 뒤에 `npm run test:e2e:nginx`를 실행합니다. Docker로 nginx를 띄워 보안 헤더와, 인증 토큰과 로그인 콜백의 `code`·`state`가 링크, Referer, 로그에 남지 않는지 확인합니다. 경로 변형 표(`e2e/support/pathVariants.ts`)는 화면 테스트와 함께 씁니다. CI에서도 실행합니다.

## 실제 web-bff 연동 테스트

Docker와 openssl이 필요합니다. 실제 `web-bff`, Redis, nginx 템플릿을 쓰고, 인증 서버와 하위 서비스는 테스트용으로 대신합니다. 키는 실행할 때마다 새로 만들고 종료할 때 지웁니다.

```bash
npm run build
BFF_JAR=/path/to/web-bff.jar npm run test:e2e:bff
# 가입 중계가 있는 web-bff라면
BFF_JAR=/path/to/web-bff.jar BFF_RELAYS_REGISTRATION=true npm run test:e2e:bff
# 로그아웃할 때 인증 서버 세션도 끝내는 web-bff라면 BFF_ENDS_AUTH_SESSION=true도 추가
```

## 라이선스

라이선스 미정 (사용자 결정 필요).
