/**
 * 유튜브 재생목록 크롤링 및 사이드바 아코디언 단독 스크립트
 *
 * 유튜브 사이드바(가이드)는 로그인 데이터 로딩, 페이지 이동, 선택 상태 변경 때마다
 * 항목을 다시 렌더링한다. 그래서
 *  - 열림/닫힘 상태는 DOM(style.display)이 아니라 스크립트 변수 + sessionStorage에 보관하고
 *  - 클릭은 개별 요소가 아니라 document 캡처 단계에서 한 번만 가로채며
 *  - 컨테이너가 사라지거나 엉뚱한 위치에 있으면 다시 만들어 상태를 복원한다.
 */

const PLAYLIST_HREF = "/feed/playlists";
const ACCORDION_ID = "custom-playlist-accordion";
const OPEN_STATE_KEY = "ytuic-playlist-accordion-open";

let accordionOpen = readOpenState();
let savedPlaylists = null; // chrome.storage.local 캐시

// 1. 크롬 익스텐션 연결 컨텍스트 유효성 검사 함수
function isContextValid() {
  return typeof chrome !== "undefined" && chrome.runtime && !!chrome.runtime.id;
}

function readOpenState() {
  try {
    return sessionStorage.getItem(OPEN_STATE_KEY) === "1";
  } catch (e) {
    return false;
  }
}

function writeOpenState(open) {
  accordionOpen = open;
  try {
    sessionStorage.setItem(OPEN_STATE_KEY, open ? "1" : "0");
  } catch (e) {
    /* 저장 불가 환경이면 변수만 사용 */
  }
}

// 2. 재생목록 페이지(/feed/playlists)에서 데이터 크롤링 후 로컬 저장소에 저장
function crawlAndSavePlaylists() {
  if (!isContextValid()) return;

  const playlistCards = document.querySelectorAll("ytd-rich-item-renderer");
  if (playlistCards.length === 0) return;

  const playlistsData = [];

  playlistCards.forEach((card) => {
    const titleEl = card.querySelector(".ytLockupMetadataViewModelTitle span");
    const linkEl = card.querySelector('a[href*="/playlist?list="]');

    if (titleEl && linkEl) {
      playlistsData.push({
        title: titleEl.textContent.trim(),
        url: linkEl.getAttribute("href"),
      });
    }
  });

  if (playlistsData.length === 0) return;

  // 내용이 바뀌었을 때만 저장 (MutationObserver가 자주 불러도 쓰기 폭주 방지)
  const serialized = JSON.stringify(playlistsData);
  if (savedPlaylists && JSON.stringify(savedPlaylists) === serialized) return;

  savedPlaylists = playlistsData;
  chrome.storage.local.set({ savedPlaylists: playlistsData }, () => {
    console.log(
      `[유튜브 아코디언 익스텐션] 재생목록 ${playlistsData.length}개 동기화 완료.`,
    );
  });
  // 목록이 바뀌었으니 다음 주입 때 새로 그리도록 기존 컨테이너 제거
  document.getElementById(ACCORDION_ID)?.remove();
}

// 사이드바(펼친 가이드)의 '재생목록' 항목 찾기. 미니 가이드/숨겨진 사본은 제외
function findPlaylistEntry() {
  const links = document.querySelectorAll(
    `ytd-guide-renderer a[href="${PLAYLIST_HREF}"]`,
  );
  for (const link of links) {
    const entry = link.closest("ytd-guide-entry-renderer");
    if (entry && entry.isConnected) return { link, entry };
  }
  return null;
}

function buildContainer(playlists) {
  const container = document.createElement("div");
  container.id = ACCORDION_ID;
  container.style.paddingLeft = "24px";
  container.style.marginTop = "4px";
  container.style.maxHeight = "350px";
  container.style.overflowY = "auto";

  playlists.forEach((pl) => {
    const link = document.createElement("a");
    link.href = pl.url;
    link.className = "custom-playlist-item";
    link.textContent = pl.title;
    link.title = pl.title;

    link.style.display = "block";
    link.style.padding = "8px 12px";
    link.style.color = "var(--yt-spec-text-primary, #ffffff)";
    link.style.textDecoration = "none";
    link.style.fontSize = "14px";
    link.style.borderRadius = "8px";
    link.style.whiteSpace = "nowrap";
    link.style.overflow = "hidden";
    link.style.textOverflow = "ellipsis";

    link.addEventListener("mouseenter", () => {
      link.style.backgroundColor =
        "var(--yt-spec-badge-chip-background, rgba(255, 255, 255, 0.1))";
    });
    link.addEventListener("mouseleave", () => {
      link.style.backgroundColor = "transparent";
    });

    container.appendChild(link);
  });

  return container;
}

function applyOpenState() {
  const container = document.getElementById(ACCORDION_ID);
  if (container) container.style.display = accordionOpen ? "block" : "none";
}

// 3. 사이드바가 있는 모든 페이지에 아코디언 메뉴 삽입 (여러 번 불려도 안전)
function injectAccordionMenu() {
  if (!isContextValid() || !savedPlaylists || savedPlaylists.length === 0) {
    return;
  }

  const found = findPlaylistEntry();
  if (!found) return;

  found.link.style.cursor = "pointer";

  // 컨테이너는 유튜브가 다시 그리는 항목 내부가 아니라 항목 바로 다음 형제로 둔다
  let container = document.getElementById(ACCORDION_ID);
  if (!container) {
    container = buildContainer(savedPlaylists);
  }
  if (found.entry.nextElementSibling !== container) {
    found.entry.after(container);
  }

  // 다시 그려져도 열림/닫힘 상태 유지
  applyOpenState();
}

// 4. '재생목록' 클릭은 document 캡처 단계에서 한 번만 처리
//    (유튜브 자체 핸들러보다 먼저 실행되고, 요소가 다시 그려져도 리스너가 사라지지 않음)
function handleGuideClick(e) {
  if (!isContextValid()) return;
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;

  const target = e.target;
  if (!(target instanceof Element)) return;
  const link = target.closest(`a[href="${PLAYLIST_HREF}"]`);
  if (!link || !link.closest("ytd-guide-renderer")) return;
  if (!document.getElementById(ACCORDION_ID)) return; // 목록이 없으면 원래대로 이동

  e.preventDefault();
  e.stopImmediatePropagation();

  // 유튜브가 같은 클릭을 합성 이벤트로 한 번 더 보내면 열렸다 바로 닫히므로,
  // 실제 사용자 클릭만, 그리고 짧은 시간 안의 중복은 무시하고 토글한다
  if (e.type !== "click" || !e.isTrusted) return;
  const now = Date.now();
  if (now - lastToggleAt < 300) return;
  lastToggleAt = now;

  writeOpenState(!accordionOpen);
  applyOpenState();
}
let lastToggleAt = 0;

// 유튜브가 pointer/mouse 단계에서 이동을 시작하지 않도록 그 단계도 막는다
["click", "pointerup", "mouseup"].forEach((type) => {
  document.addEventListener(type, handleGuideClick, true);
});

// 5. 저장된 재생목록 불러오기 + 변경 감지
function loadSavedPlaylists() {
  if (!isContextValid()) return;
  chrome.storage.local.get(["savedPlaylists"], (result) => {
    if (!isContextValid()) return;
    savedPlaylists = result.savedPlaylists || null;
    injectAccordionMenu();
  });
}

if (isContextValid()) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.savedPlaylists) return;
    savedPlaylists = changes.savedPlaylists.newValue || null;
    document.getElementById(ACCORDION_ID)?.remove();
    injectAccordionMenu();
  });
}

loadSavedPlaylists();

// 6. 유튜브 SPA(동적 페이지 전환) 구조 대응을 위한 Observer 설정
let scheduled = false;
const observer = new MutationObserver(() => {
  if (!isContextValid()) {
    observer.disconnect();
    ["click", "pointerup", "mouseup"].forEach((type) => {
      document.removeEventListener(type, handleGuideClick, true);
    });
    return;
  }
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    if (window.location.pathname === PLAYLIST_HREF) {
      crawlAndSavePlaylists();
    }
    injectAccordionMenu();
  });
});

try {
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
} catch (e) {
  console.error("[유튜브 아코디언 익스텐션] 초기화 중 오류 발생:", e);
}
