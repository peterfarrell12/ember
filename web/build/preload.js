// Vite plugin: the page asks for the account library as soon as it is read.
//
// The library (@supabase/supabase-js) is a file of its own, fetched when the app first needs it (src/app/auth.js).
// Signed in, that is always, and it was only found out once the whole app had been downloaded and run: one more
// trip to the server before the first question about the person could be sent. This names it in the page itself,
// so it arrives beside the app. It changes when the file is fetched, never whether it runs.
export default function preload() {
  return {
    name: 'ember-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { filename, bundle }) {
        if (!filename.endsWith('/index.html') || !bundle) return html;
        const lib = Object.values(bundle).find(
          c => c.type === 'chunk' && c.isDynamicEntry && /@supabase\/supabase-js/.test(c.facadeModuleId || ''),
        );
        if (!lib) throw new Error('preload: the account library is not a file of its own any more');
        return [
          {
            tag: 'link',
            attrs: { rel: 'modulepreload', crossorigin: true, href: './' + lib.fileName },
            injectTo: 'head',
          },
        ];
      },
    },
  };
}
