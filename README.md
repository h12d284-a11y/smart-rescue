# 🩸 스마트 레스큐 (Smart Rescue)

> **바늘 없는 초저가 바이오 패치(BT)와 AI 데이터 과학(DS)으로 저혈당 쇼크를 15분 전 예측하고, 일반인의 터치 한 번으로 생명을 구하는 플랫폼 시뮬레이터**

![HTML5](https://img.shields.io/badge/Frontend-HTML5%20%2F%20CSS3%20%2F%20Vanilla%20JS-orange)
![Python](https://img.shields.io/badge/Optional%20Demo-Streamlit%20(Python)-blue)
![License](https://img.shields.io/badge/License-MIT-green)

> ⚠️ **주의사항 (Disclaimer)**  
> 본 저장소의 코드는 **연구·교육 및 사업 기획 시연용 프로토타입**입니다. 임상적으로 검증된 의료기기가 아니므로 실제 혈당 진단, 저혈당 예측 또는 응급 의료 판단·처치에 절대 사용할 수 없습니다.

---

## 📌 프로젝트 개요

소아 1형 당뇨 환아와 보호자가 겪는 **바늘 통증·고비용 소모품·응급 시 일반인 대처 불가** 문제를 해결하기 위해 생명공학(BT)과 데이터 과학(DS)을 결합한 플랫폼 기획 및 웹 시뮬레이터입니다.

```mermaid
flowchart LR
    A["🩹 BT: 스마트 하이드로겔 무침 패치"] --> B["🧠 DS: 개인 맞춤형 동적 오차 보정"]
    B --> C["📈 DS: 시계열 +15분 저혈당 쇼크 예측"]
    C --> D["📱 보호자 긴급 푸시 알람"]
    C --> E["🆘 BT: 터치 1회 글루카곤 오토-레스큐"]
```

---

## ✨ 주요 기능

1. **실시간 모니터링 & +15분 쇼크 예측 (`DS` 대시보드)**
   - **시나리오 시뮬레이션**: `정상 안정`, `완만 하강`, `15분 뒤 쇼크 위험` 프리셋 제공
   - **CSV 업로드 & 다운로드**: `timestamp`, `glucose_mg_dl` 필수 열 및 `heart_rate_bpm`, `skin_conductance` 선택 열 분석 (`data/sample_data.csv` 제공)
   - **동적 오차 보정(Dynamic Calibration)**: 표피 두께·피부 온도·수분/땀 가중치에 따른 미보정 vs 보정 혈당 비교
   - **시계열 차트**: 외부 CDN 의존성 없는 자체 Canvas 차트 및 마우스 오버 툴팁

2. **무침 패치 & 오토-레스큐 체험 (`BT` 시뮬레이터)**
   - 혈당 농도에 따른 하이드로겔 물리적 팽창 및 색상 변화 시각화
   - 3초 건조 분말 글루카곤 마이크로니들 투여 시뮬레이션 및 보호자 알림 미리보기

3. **사업 기획서 & IR 브리핑**
   - 핵심 타겟 페르소나, BT×DS 기술 아키텍처, 데이터 플라이휠(B2C/B2B), 2단계 규제 허가 로드맵 정리

---

## 📂 저장소 구조 (Repository Structure)

```text
smart-rescue/
├── index.html            # 메인 웹 애플리케이션 (GitHub Pages 진입점)
├── style.css             # UI 스타일시트
├── app.js                # 대시보드·차트·보정·오토레스큐 로직
├── app.py                # Streamlit 기반 Python 데모 (선택 실행)
├── requirements.txt      # Streamlit 데모 의존성 패키지
├── data/
│   └── sample_data.csv   # 테스트용 생체 시계열 샘플 CSV
├── .gitignore            # Git 추적 제외 설정
├── LICENSE               # MIT 라이선스
└── README.md             # 프로젝트 문서
```

---

## 🚀 실행 및 GitHub 배포 방법

### 1. 웹 브라우저에서 바로 실행 (설치 불필요)
`index.html` 파일을 더블클릭하거나 웹 브라우저로 열면 즉시 실행됩니다.

### 2. GitHub Pages로 웹사이트 배포하기
1. GitHub에서 새 저장소(Repository)를 생성합니다.
2. `smart-rescue/` 폴더 안의 모든 파일(`index.html`, `style.css`, `app.js`, `README.md` 등)을 저장소 루트에 업로드(Push)합니다.
3. GitHub 저장소의 **Settings → Pages** 메뉴로 이동합니다.
4. **Source**를 `Deploy from a branch`, **Branch**를 `main` / `/ (root)`로 선택하고 **Save**를 누릅니다.
5. 잠시 후 생성되는 `https://<username>.github.io/<repository-name>/` 주소로 접속합니다.

### 3. Streamlit(Python) 버전 로컬 실행 (선택 사항)
```bash
pip install -r requirements.txt
streamlit run app.py
```
