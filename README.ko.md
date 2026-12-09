# Lookon（过目）

<p align="center">
  <img src="docs/readme/cover.png" alt="Lookon" width="880" />
</p>

<p align="center">
  <strong>Chrome / Edge 확장 프로그램</strong> · AI와 함께 읽은 내용을 기억 · 세션 기억 검색 · 사이드 패널 · 선택 도구줄/FAB(선택) · Bilibili / YouTube / TED / Khan 자막 레일
</p>

<p align="center">
  <strong>Languages</strong><br />
  <a href="./README.md">简体中文</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.ko.md">한국어</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.ru.md">Русский</a>
</p>

| | |
|---|---|
| 버전 | `0.11.45` · [Releases](https://github.com/psterman/lookon/releases) |
| 설치 | [Chrome Web Store](https://chromewebstore.google.com/detail/%E8%BF%87%E7%9B%AE/pinbbhdoegcoacbkhghjnfdfjipkhbfh) · [Release ZIP](https://github.com/psterman/lookon/releases/latest) |
| 개인정보 | https://www.onetone.app/lookon-privacy.html |
| 라이선스 | [Apache-2.0](./LICENSE) |

---

**Lookon（过目）** 은 웹·AI 대화·로컬 Agent에서 읽고 물은 내용을 기기에 남겨 검색·회고·이어서 질문할 수 있는 확장 프로그램입니다. 페이지 요약·번역도 그대로 쓸 수 있습니다.

<p align="center">
  <img src="docs/readme/manage-ai.gif" alt="Lookon · manage AI" width="720" />
</p>

<p align="center">
  <img src="docs/readme/ai-support-banner.png" alt="Lookon이 지원하는 17개 AI / Agent" width="880" />
</p>

<p align="center">
  <img src="docs/readme/local-import-banner.png" alt="로컬 클라이언트 가져오기 · 11개 소스" width="880" />
</p>

### 최근 업데이트（0.11.43 → 0.11.45）

- **0.11.45**: 자막 tip을 보기 / 선택 / 도구 메뉴로 정리; 영상 레일 표시를 사이드바 railMark와 통일; FAB 위쪽 열림 시 아래로 반전; Google 정리 JSON을 섹션으로 표시  
- **0.11.43**: FAB 가장자리 드래그; 개요 tip 본문·시스템 흰 바 제거; 입력창 클릭 가능; 스트림 커서 수정; `scripts/release.mjs`  

### 세 단계

1. ZIP / `git clone` → 압축 해제된 확장 프로그램 로드 → `Alt+K`  
2. **Kilo** / **Pollinations** 활성화（또는 로그인 / 「AI 관리」에서 로컬 Agent·DB 연결: Cursor / OpenCode / Marvis / Orca 등 11소스）  
3. 페이지에서 **요약**(`Alt+S`). 세션 기억에서 교차 검색; Bilibili / YouTube / TED / Khan 에서 자막 레일 사용

### 개인정보

자체 추론 서버·통계 없음. 대화와 북마크는 기본적으로 기기에 저장. 클라우드 채널은 사용자가 요청할 때만 본문을 받습니다. https://www.onetone.app/lookon-privacy.html

자세한 내용: [English](./README.en.md) / [简体中文](./README.md)
