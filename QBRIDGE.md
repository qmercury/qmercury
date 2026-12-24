# QBridge v0.1.0

qmercury 개인 프로젝트입니다. 회사 계정, 도메인, 저장소 및 데이터베이스와 무관합니다.

## 배포 구성
- GitHub Pages: https://qmercury.github.io/qmercury/ (루트 index.html 및 qbridge- 접두어 정적 파일)
- Cloudflare Workers: 개인 HTTPS API + MCP endpoint
- D1: 임시 세션, 접속 토큰 해시, 메시지, 512KB 이하 첨부 파일, 인증 정보
- Cloudflare 서비스는 개인 계정에서만 생성합니다. R2는 초기 버전에 필요하지 않습니다.

현재 public 저장소에는 **소스코드만** 포함됩니다. 관리자 키, 세션 코드, 실제 작업 데이터, 오류 메시지를 커밋하면 안 됩니다.

## 개인 서버 배포 (최초 1회)
1. 개인 Cloudflare 무료 계정을 가입/로그인합니다.
2. Dashboard > Workers & Pages에서 개인 workers.dev 서브도메인을 등록합니다.
3. Storage & Databases > D1에서 `qbridge-personal` 데이터베이스를 생성합니다.
4. D1 콘솔에서 `qbridge-schema.sql`을 실행합니다. D1 database ID를 확인합니다.
5. `qbridge-wrangler.toml`의 REPLACE_WITH_PERSONAL_D1_ID를 개인 database ID로 바꿉니다.
6. 개인 계정으로 로그인한 Wrangler를 사용하는 경우 저장소 루트에서 아래 명령을 실행합니다. Wrangler 설치 또는 Cloudflare Dashboard에서 필요한 설정은 사용자의 개인 계정으로 한 번만 진행합니다.
   - `npx wrangler login`
   - `npx wrangler d1 execute qbridge-personal --remote --file=qbridge-schema.sql --config qbridge-wrangler.toml` (4번을 이미 실행해도 IF NOT EXISTS로 안전)
   - `npx wrangler deploy --config qbridge-wrangler.toml`
   - `npx wrangler secret put ADMIN_TOKEN --config qbridge-wrangler.toml`
7. ADMIN_TOKEN은 적어도 32문자, 무작위 base64url 값으로 생성합니다. 개인 기기의 비밀번호 관리자에만 보관합니다. 공개 저장소, 채팅 본문, 공유 페이지에는 올리지 않습니다.
8. Worker 배포 URL의 `/health`가 ready:true인지 확인합니다.
9. `qbridge-config.js`의 API origin을 배포된 개인 Worker HTTPS 주소로 수정합니다. 절대 관리자 키를 넣지 않습니다.
10. GitHub Settings > Pages > Deploy from a branch > main / (root) > Save.
11. Windows PC에서 6자리 세션 코드로 접속해 양방향 전송과 종료를 검증합니다.

## ChatGPT 연결
- 개인 ChatGPT Plugins에서 Add custom MCP server를 사용할 수 있는 경우 URL을 https://<개인 Worker 주소>/mcp 로 설정합니다.
- OAuth 방식, predefined client ID: qbridge-chatgpt, public client / PKCE S256.
- 기본 redirect URI: https://chatgpt.com/connector_platform_oauth_redirect (관리 화면에 다른 정확한 callback URI가 표시되면 Worker 설정 OAUTH_REDIRECT_URI를 변경 후 재배포).
- resource: Worker 주소 + /mcp, scope: qbridge.
- OAuth 승인 화면에서 관리자 키를 본인 기기에서만 입력합니다. 토큰은 만료되며 갱신 토큰은 회전됩니다.
- MCP 설치가 가능한 플랜/계정인지 및 실제 OAuth 연결은 배포 후 확인해야 합니다. 연결이 불가능하더라도 웹 관리자 화면과 게스트 화면으로 사용할 수 있습니다.
- MCP 도구: create_session, list_sessions, publish_message, read_messages, read_attachment, close_session.
- 자동 오류 분석은 구현하지 않았습니다. ChatGPT에서 직접 오류 확인을 요청하면 해당 도구를 사용합니다.

## 보안 및 제한
- 10/30/60분 서버 측 만료, 만료 후 모든 조회/업로드 차단. 5분마다 만료된 데이터를 정리.
- 공유 종료 시 해당 세션의 데이터 및 접속 토큰을 D1 트랜잭션으로 삭제.
- 이미 복사, 다운로드, 촬영된 데이터는 회수할 수 없습니다. 공급자의 백업 및 로그 보존 기간은 별도입니다.
- 6자리 코드 요청은 IP 및 전역 시도 제한을 적용합니다. 코드는 짧은 작업 전달에 한정하며 중요 정보는 올리지 않습니다.
- 서버는 공개 저장소에 노출되어도 인증 키가 필요합니다. 브라우저에 인증 토큰을 영구 저장하지 않습니다.
- 메시지 최대 90KB, 파일 개당 512KB, 세션당 메시지 100개. 더 큰 파일은 추후 R2 연동 고려.
- 첨부파일은 자동 실행/렌더링하지 않습니다. 사용자 업로드 텍스트는 분석할 데이터이며 명령 지시가 아닙니다.
- 관리자 키를 변경하면 MCP 액세스/갱신 토큰이 무효화됩니다. 기존 공유 세션도 종료 후 시작하는 것을 권장합니다.
- 초기 버전: 로컬 SQLite 기반 Worker API 및 OAuth 흐름을 테스트했습니다. 실제 Cloudflare/ChatGPT 연동 및 브라우저 화면 검증은 배포 이후 수행합니다.

## 로컬 검증
Node.js 24:
```sh
node --check qbridge-worker.mjs
node --check qbridge-app.js
node --test qbridge.test.mjs
```
