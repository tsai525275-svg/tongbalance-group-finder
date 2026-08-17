const statusElement = document.getElementById("status");

chrome.storage.local.get(["mapsSearchCheckpoint", "mapsLastResults", "mapsLastStatus"]).then((data) => {
  const count = data.mapsSearchCheckpoint?.results?.length || data.mapsLastResults?.length || 0;
  statusElement.textContent = data.mapsSearchCheckpoint
    ? `有尚未完成的搜尋進度，目前已取得 ${count} 家。`
    : (data.mapsLastStatus || `擴充功能已啟用，上次結果 ${count} 家。`);
});

document.getElementById("open-system").addEventListener("click", () => {
  chrome.tabs.create({ url: "https://tsai525275-svg.github.io/tongbalance-group-finder/maps-system.html" });
});
