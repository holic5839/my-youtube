/**
 * 유튜브 재생목록 크롤링 및 사이드바 아코디언 단독 스크립트
 */

// 1. 크롬 익스텐션 연결 컨텍스트 유효성 검사 함수
function isContextValid() {
  return typeof chrome !== "undefined" && chrome.runtime && !!chrome.runtime.id;
}

// 2. 재생목록 페이지(/feed/playlists)에서 데이터 크롤링 후 로컬 저장소에 저장
function crawlAndSavePlaylists() {
  if (!isContextValid()) return;

  // 유튜브 재생목록 카드 요소 검색
  const playlistCards = document.querySelectorAll("ytd-rich-item-renderer");
  if (playlistCards.length === 0) return;

  const playlistsData = [];

  playlistCards.forEach((card) => {
    // 재생목록 제목 요소 찾기
    const titleEl = card.querySelector(".ytLockupMetadataViewModelTitle span");
    // 전체 재생목록 보기 링크 요소 찾기 (/playlist?list=...)
    const linkEl = card.querySelector('a[href*="/playlist?list="]');

    if (titleEl && linkEl) {
      playlistsData.push({
        title: titleEl.textContent.trim(),
        url: linkEl.getAttribute("href"),
      });
    }
  });

  // 데이터가 성공적으로 추출되었을 때만 저장 (중복 방지 및 최신화)
  if (playlistsData.length > 0) {
    chrome.storage.local.set({ savedPlaylists: playlistsData }, () => {
      console.log(
        `[유튜브 아코디언 익스텐션] 재생목록 ${playlistsData.length}개 동기화 완료.`,
      );
    });
  }
}

// 3. 메인 화면 및 사이드바가 존재하는 모든 페이지에 아코디언 메뉴 삽입
function injectAccordionMenu() {
  if (!isContextValid()) return;

  // 좌측 사이드바의 '재생목록' 대분류 버튼(링크) 탐색
  const sidebarPlaylistHeader = document.querySelector(
    'a[href="/feed/playlists"]',
  );
  if (!sidebarPlaylistHeader) return;

  // 중복 삽입 방지 플래그 체크
  if (sidebarPlaylistHeader.classList.contains("accordion-processed")) return;
  sidebarPlaylistHeader.classList.add("accordion-processed");

  // 클릭 이벤트를 바인딩할 부모 공통 엘리먼트(#endpoint) 탐색
  const headerWrapper = sidebarPlaylistHeader.closest("#endpoint");
  if (!headerWrapper) return;

  // 마우스 커서를 포인터로 변경하여 클릭 가능한 영역임을 시각화
  headerWrapper.style.cursor = "pointer";

  // 로컬 저장소에서 크롤링해 둔 재생목록 데이터 불러오기
  chrome.storage.local.get(["savedPlaylists"], (result) => {
    if (
      !isContextValid() ||
      !result.savedPlaylists ||
      result.savedPlaylists.length === 0
    ) {
      return;
    }

    // 아코디언 내부 아이템들을 감싸줄 서브 컨테이너 생성
    const container = document.createElement("div");
    container.id = "custom-playlist-accordion";
    container.style.display = "none"; // 초기 상태는 닫힘(숨김)
    container.style.paddingLeft = "24px";
    container.style.marginTop = "4px";
    container.style.maxHeight = "350px"; // 재생목록이 너무 많을 경우를 대비해 최대 높이 지정
    container.style.overflowY = "auto"; // 넘치면 자체 스크롤바 생성

    // 크롤링된 재생목록 배열을 돌며 HTML 앵커(a) 태그 생성
    result.savedPlaylists.forEach((pl) => {
      const link = document.createElement("a");
      link.href = pl.url;
      link.className = "custom-playlist-item";
      link.textContent = pl.title;

      // 유튜브 다크모드/라이트모드 사이드바 디자인과 이질감 없도록 내부 스타일링
      link.style.display = "block";
      link.style.padding = "8px 12px";
      link.style.color = "var(--yt-spec-text-primary, #ffffff)";
      link.style.textDecoration = "none";
      link.style.fontSize = "14px";
      link.style.borderRadius = "8px";
      link.style.whiteSpace = "nowrap";
      link.style.overflow = "hidden";
      link.style.textOverflow = "ellipsis"; // 글자가 너무 길면 ... 처리

      // 마우스 호버(Hover) 시 배경색 피드백 효과
      link.addEventListener("mouseenter", () => {
        link.style.backgroundColor =
          "var(--yt-spec-badge-chip-background, rgba(255, 255, 255, 0.1))";
      });
      link.addEventListener("mouseleave", () => {
        link.style.backgroundColor = "transparent";
      });

      container.appendChild(link);
    });

    // 기존 유튜브 '재생목록' 버튼 바로 아래에 아코디언 컨테이너 주입
    headerWrapper.parentElement.appendChild(container);

    // '재생목록' 버튼 클릭 시, 페이지 이동을 막고 아코디언 접고 펼치기 토글
    headerWrapper.addEventListener("click", (e) => {
      // 사용자가 새 탭으로 열기 위해 Ctrl이나 Meta(Cmd) 키를 누르고 클릭한 게 아니라면
      if (!e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        e.stopPropagation();

        // 접고 펼치기 토글
        const isHidden = container.style.display === "none";
        container.style.display = isHidden ? "block" : "none";
      }
    });
  });
}

// 4. 유튜브 SPA(동적 페이지 전환) 구조 대응을 위한 Observer 설정
const observer = new MutationObserver(() => {
  if (!isContextValid()) {
    observer.disconnect(); // 컨텍스트가 만료되면 감시를 즉시 종료하여 메모리 누수 방지
    return;
  }

  // 현재 주소가 재생목록 관리 페이지인 경우 실시간 크롤링 수행
  if (window.location.pathname === "/feed/playlists") {
    crawlAndSavePlaylists();
  }

  // 페이지 주소와 무관하게 사이드바 렌더링이 감지되면 아코디언 생성 시도
  injectAccordionMenu();
});

// 5. 스크립트 실행 및 감시 시작
try {
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
} catch (e) {
  console.error("[유튜브 아코디언 익스텐션] 초기화 중 오류 발생:", e);
}
