/* Today with an account: choosing the four quick trackers (the tiles themselves are in 03b-home.js, with the
   rest of Today). What is chosen is kept on the profile as P.tiles; nothing else is stored. */
A.tilesPick = () => {
  const mine = tilesMine();
  openSheet(
    `${sh('Quick trackers')}<div class="sheet-b" id="tilesPick"><p class="small muted">Choose up to four to keep on Today. The rest are still in the app: caffeine and water from the add button, weight under Progress.</p><section class="card" style="padding:4px 14px">${Object.keys(
      TILES,
    )
      .filter(k => k !== 'rec' || tilesBody())
      .map(
        k =>
          `<button class="chk todo-r" data-act="tilesSet" data-k="${k}" aria-pressed="${mine.includes(k)}"><span class="tb"></span><span class="grow">${TILES[k]}</span></button>`,
      )
      .join('')}</section><button class="btn" data-act="close">Done</button></div>`,
  );
};
A.tilesSet = ({ k }) => {
  const mine = tilesMine(),
    on = mine.includes(k);
  if (on && mine.length === 1) return toast('Keep at least one.');
  if (!on && mine.length >= 4) return toast('Four at most. Take one off first.');
  // kept in the order they are listed, so the tiles do not jump about
  P.tiles = Object.keys(TILES).filter(x => (x === k ? !on : mine.includes(x)));
  saveProfile();
  render();
  for (const b of document.querySelectorAll('#tilesPick [data-k]'))
    b.setAttribute('aria-pressed', String(P.tiles.includes(/** @type {HTMLElement} */ (b).dataset.k)));
};
