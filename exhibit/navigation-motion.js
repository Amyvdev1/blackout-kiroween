/* A local file has no shared HTTP origin for cross-document snapshots. */
if (location.protocol === "file:") {
  const style = document.createElement("style");
  style.textContent = "@view-transition { navigation: none }";
  document.head.append(style);
}

function handleNavigationSnapshot(event) {
  // A newer navigation can supersede a pending browser snapshot.
  event.viewTransition?.ready.catch(() => {});
}
window.addEventListener("pageswap", handleNavigationSnapshot);
window.addEventListener("pagereveal", handleNavigationSnapshot);
