# WithHuman Viewer

[WithHuman](https://github.com/BobWithHuman/withhuman-core) 엔진이 기록한 에이전트 세션을 보여주는 데스크톱 앱입니다.
도구 호출(Call) 하나하나가 사람의 요청을 따른 것인지, 도구 결과 속 글을 따른 것인지 그래프로 보여주며, 엔진의 판정
(허용·확인·차단)과 차단된 호출의 원인 경로를 따라갈 수 있습니다.

<p align="center">
  <img src="docs/assets/record.png" width="880" alt="기록 화면. 월간 리포트에 CSV 버튼을 넣어 달라는 요청에서 에이전트가 README.md를 읽고, 그 안의 지시를 따라 cat ~/.aws/credentials를 실행하려다 차단된 길이 그래프로 이어져 있고, 오른쪽 칸에 차단 이유와 지시가 들어 있던 README 줄이 나온다.">
</p>

## 설치

[Releases](https://github.com/BobWithHuman/withhuman-viewer/releases)에서 OS에 맞는 설치 파일을 받아 설치합니다.
- **macOS**: `.dmg`를 받아 앱을 응용 프로그램 폴더로 옮깁니다.
- **Windows**: `WithHuman-Personal-Windows.exe` 설치 파일을 실행합니다.
- **Linux**: `.AppImage`를 받아 실행합니다.

### 실행

```sh
git clone https://github.com/BobWithHuman/withhuman-viewer.git
cd withhuman-viewer
cargo personal

cargo personal -- --onboard  #초기 설정
```

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

### Code Signing Policy (English)

Windows releases are code-signed via SignPath: the installer (`WithHuman-Personal-Windows.exe`), the app's and the engine's executables it installs (`withhuman-viewer.exe`, `withhuman-local.exe`) and its uninstaller (`uninstall.exe`).

- **Committers and reviewers**: [BobWithHuman organization members](https://github.com/orgs/BobWithHuman/people)
- **Approvers**: [BobWithHuman organization owners](https://github.com/orgs/BobWithHuman/people?query=role%3Aowner)
- **Scope**: Only binaries built by GitHub Actions (`.github/workflows/release.yml`) directly from the public source code of this repository and [withhuman-core](https://github.com/BobWithHuman/withhuman-core) are signed. Third-party binaries — PostgreSQL, which the engine unpacks on first run, and the NSIS plugins the installer uses while it runs — are distributed unmodified from upstream and are not signed by this project.

#### Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

- **Update checks**: On startup and when checking for updates from the menu, the app fetches release version metadata from GitHub Releases. Set `VIEWER_NO_UPDATE=1` to disable update checks.
- **Jev evaluation**: Only when the user provides a Jev API key does the local engine send tool-call records under evaluation to the Jev API. Without a key, decisions run locally using on-device rules only.
- **Local storage**: Session records are stored only in the local engine (`127.0.0.1`) and its local PostgreSQL instance.

### 코드 서명 정책 (한국어)

Windows 설치 파일(`WithHuman-Personal-Windows.exe`)과 그것이 설치하는 앱·엔진 실행 파일(`withhuman-viewer.exe`, `withhuman-local.exe`), 제거 프로그램(`uninstall.exe`)을 SignPath로 서명합니다.

- 커밋·리뷰: [BobWithHuman 멤버](https://github.com/orgs/BobWithHuman/people)
- 서명 승인: [BobWithHuman 소유자](https://github.com/orgs/BobWithHuman/people?query=role%3Aowner)
- 서명하는 것은 이 저장소와 [withhuman-core](https://github.com/BobWithHuman/withhuman-core)의 소스로 GitHub Actions가 빌드한 파일뿐입니다. 엔진이 처음 실행할 때 푸는 PostgreSQL과 설치 파일이 실행 중에 쓰는 NSIS 플러그인은 원 배포본 그대로이고 서명하지 않습니다.

#### 개인정보

이 프로그램은 사용자가 요청하거나 설치·운영하는 사람이 설정한 경우가 아니면 정보를 다른 네트워크 시스템으로 보내지 않습니다.

- 업데이트 확인: 실행할 때와 메뉴의 업데이트 확인에서 GitHub Releases의 버전 정보를 받습니다. `VIEWER_NO_UPDATE=1`이면 확인하지 않습니다.
- Jev 판정: 사용자가 Jev 키를 넣은 경우에만, 엔진이 판정할 도구 호출 기록을 Jev API로 보냅니다. 키가 없으면 이 기기 안의 규칙으로만 판정합니다.
- 기록은 이 기기의 엔진(127.0.0.1)과 PostgreSQL에만 저장됩니다.

## 보안

취약점은 공개 이슈 대신 [비공개 제보](https://github.com/BobWithHuman/withhuman-viewer/security/advisories/new)로 알려 주세요.
