// A coach's page on embertrain.com: the only script on it. It keeps the first tracked link of this visit
// (?s=code) in sessionStorage, so the form says where the person first came from even if they reload or come
// back through another link in the same tab. No cookie, nothing sent anywhere, gone when the tab closes.
(function () {
  try {
    var slug = location.pathname.split("/")[1] || "";
    var k = "ember:s:" + slug;
    var f = document.querySelector('form input[name="s"]');
    if (!f) return;
    var kept = sessionStorage.getItem(k);
    if (kept) f.value = kept;
    else if (f.value) sessionStorage.setItem(k, f.value);
  } catch (e) {}
})();
