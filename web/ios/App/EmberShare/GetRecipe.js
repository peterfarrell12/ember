// Runs inside the page when someone shares it to Ember from Safari. It hands over the page's address, its
// title and the page's own recipe data (schema.org Recipe, the blocks search engines read), so Ember can
// read the recipe without fetching the page again, and can read pages that turn its server away.
// Only blocks that mention a recipe are taken, and nothing else from the page.
var GetRecipe = function () {};
GetRecipe.prototype = {
  run: function (args) {
    var ld = [];
    try {
      var blocks = document.querySelectorAll('script[type="application/ld+json"]');
      var size = 0;
      for (var i = 0; i < blocks.length && ld.length < 20; i++) {
        var t = blocks[i].textContent || '';
        if (t.length > 150000 || size + t.length > 180000 || !/Recipe/.test(t)) continue;
        size += t.length;
        ld.push(t);
      }
    } catch (e) {}
    args.completionFunction({ url: document.URL, title: document.title, ld: JSON.stringify(ld) });
  },
};
var ExtensionPreprocessingJS = new GetRecipe();
