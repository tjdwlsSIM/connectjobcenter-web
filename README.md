# 커넥트직무교구 (웹 버전)

원본 Unity 프로그램(ConnectJobcenter 1.0.0)의 장면 데이터, 그림, 폰트, 소리를 그대로 사용해 브라우저에서 동작하도록 옮긴 버전입니다.

- `index.html` – 시작 페이지
- `app.js` – Unity UI 배치 규칙과 원본 게임 스크립트를 옮긴 코드
- `scenes.json` – 원본 장면 데이터(위치, 크기, 텍스트, 버튼 연결)
- `img/`, `font/`, `snd/` – 원본에서 추출한 그림, 폰트, 소리

## Vercel 배포
빌드 과정이 없는 정적 사이트입니다. Vercel에서 이 저장소를 Import할 때 Framework Preset은 **Other**로 두고 Build Command와 Output Directory는 비워 두면 됩니다(빌드 없이 루트 폴더를 그대로 배포).

## 로컬 실행
`scenes.json`을 불러오기 때문에 파일을 더블클릭하면 동작하지 않습니다. 이 폴더에서 로컬 서버를 실행하세요.

```
python -m http.server 8000
```

그 다음 브라우저에서 http://localhost:8000 을 엽니다.

※ 원본 프로그램의 저작권은 커넥트직무센터에 있습니다. 허락된 범위 밖으로 배포하지 마세요.
