const select = document.getElementById("columns");

chrome.storage.sync.get(["columns"], (result) => {
  select.value = result.columns || "4";
});

select.addEventListener("change", async () => {
  const value = select.value;

  await chrome.storage.sync.set({
    columns: value,
  });

  const tabs = await chrome.tabs.query({
    url: "*://www.youtube.com/*",
  });

  tabs.forEach((tab) => {
    chrome.tabs.sendMessage(tab.id, {
      type: "UPDATE_COLUMNS",
      value,
    });
  });
});
