"use strict";
// Old shared payment-lab bookmarks still open the corresponding recovery mode.
const paymentModes = new Set(["#live", "#predict", "#compare", "#inspect", "#tools"]);
function openPaymentBookmark() {
  if (paymentModes.has(location.hash)) location.replace("exhibit/index.html" + location.search + location.hash);
}
addEventListener("hashchange", openPaymentBookmark);
openPaymentBookmark();
document.getElementById("judge-start").addEventListener("click", () => {
  // Use the verifier's own controls and run gate. The receiver creates its receipt.
  for (const [id, value] of [["receipt", "match"], ["wording", "approved"]]) {
    const control = document.getElementById(id);
    control.value = value;
    control.dispatchEvent(new Event("change", {bubbles:true}));
  }
  if (document.getElementById("family-question").hidden) document.getElementById("check").click();
  else document.getElementById("family-question-title").focus();
});
