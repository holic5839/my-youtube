function applyColumns(columns) {
  const selectors = [
    "ytd-rich-grid-renderer",
    "ytd-two-column-browse-results-renderer",
  ];

  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((el) => {
      el.style.setProperty("--ytd-rich-grid-items-per-row", columns);

      el.style.setProperty("--ytd-rich-grid-posts-per-row", columns);

      el.style.setProperty("--ytd-rich-grid-slim-items-per-row", columns);
    });
  });
}

function loadSettings() {
  chrome.storage.sync.get(["columns"], (result) => {
    applyColumns(result.columns || "6");
  });
}

loadSettings();

new MutationObserver(loadSettings).observe(document.documentElement, {
  childList: true,
  subtree: true,
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "UPDATE_COLUMNS") {
    applyColumns(message.value);
  }
});
