// A coach's page on embertrain.com: the only script on it. It keeps the first tracked link of this visit
// (?s=code) in sessionStorage, so the form says where the person first came from even if they reload or come
// back through another link in the same tab. No cookie, nothing sent anywhere, gone when the tab closes.
(function () {
  try {
    var slug = location.pathname.split("/")[1] || "";
    var k = "ember:s:" + slug;
    var f = document.querySelector('form input[name="s"]');
    var kept = sessionStorage.getItem(k);
    if (f) {
      if (kept) f.value = kept;
      else if (f.value) sessionStorage.setItem(k, (kept = f.value));
    }
    // Ember's own booking page is told the same first link, so a call booked from here keeps its source
    var b = document.querySelectorAll("a[data-book]");
    for (var i = 0; kept && /^[a-z0-9-]{1,24}$/.test(kept) && i < b.length; i++) {
      var u = new URL(b[i].href);
      u.searchParams.set("from", kept);
      b[i].href = u.toString();
    }
    // the open times are written in the coach's time zone; a visitor somewhere else reads them in their own
    var ts = document.querySelectorAll(".times time[datetime]");
    var here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    var z = document.querySelector("[data-zone]");
    if (ts.length && here && z && z.textContent.indexOf(here.split("/").pop().replace(/_/g, " ")) < 0 &&
      !(here === "Europe/Dublin" && /Irish/.test(z.textContent)) && !(here === "Europe/London" && /UK/.test(z.textContent))) {
      var f = function (o, d) {
        return new Intl.DateTimeFormat("en-IE", o).format(d);
      };
      for (var j = 0; j < ts.length; j++) {
        var d = new Date(ts[j].getAttribute("datetime"));
        if (isNaN(d.getTime())) continue;
        ts[j].textContent =
          f({ weekday: "short" }, d) + " " + f({ day: "numeric" }, d) + " " + f({ month: "short" }, d) + " · " +
          f({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, d);
      }
      z.textContent = "Times shown where you are.";
    }
  } catch (e) {}
})();
