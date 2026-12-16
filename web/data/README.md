# Food data the web app adds

`foods-uk.json` is built from McCance and Widdowson's Composition of Foods Integrated Dataset 2021
(Public Health England), published at
https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid

Contains public sector information licensed under the Open Government Licence v3.0.

To rebuild it, download the spreadsheet from that page and run:

```bash
pip install openpyxl
python3 web/scripts/build-uk-foods.py path/to/the-spreadsheet.xlsx
```

The nutrition figures are the dataset's own, per 100 g. The everyday portion sizes (a rasher, a slice of
toast, a bowl of porridge) are not from the dataset: they are typical weights listed in the script, there
so that nobody has to weigh a slice of bread. Every food can still be entered in grams.

## Branded products

`foods-brands.json` and `foods-brands-more.json` are built from Open Food Facts' full export
(https://world.openfoodfacts.org/data), which is made available under the Open Database Licence
(https://opendatacommons.org/licenses/odbl/1-0/). The app credits Open Food Facts and its contributors on the
Data and sources sheet; that line must stay. The licence also asks that a database made from this one stays
open, so these rows are kept in files of their own and are never merged with USDA, the UK tables or what
people type in.

The export is about 1 GB, so the lists are rebuilt on GitHub, not on a laptop: run the "Food lists" workflow
(about once a month). It puts the new lists on a branch named `food-lists/<date>`; open a pull request from it
so the scorecard and the tests judge them before they ship. `web/scripts/build-brand-foods.mjs` has the rules:

- products are chosen by where Open Food Facts says they are sold. Ireland and the UK make up the lists; of
  products sold only elsewhere, the 10,000 most scanned are kept. A product left out is still found by scanning it;
- a country tag on its own is not believed for a product nobody has scanned whose barcode is from somewhere
  else (tens of thousands of French and American products are marked as sold in Ireland);
- a product must pass the checks a scanned barcode passes (`fromOpenFoodFacts` in the `product` server
  function), and every figure is the label's: nothing is typed in or worked out;
- the first list holds everything sold in Ireland and then the most scanned of the UK's, and loads first;
- the last figure of a row says where it is sold (1 Ireland, 2 the UK, 3 both, 0 elsewhere), which search uses
  to put local products first.

`foods-brands-stats.json` is what the last build counted. After new lists arrive, run `npm run test:unit`:
`test/brand-searches.json` is the scorecard for branded searches, and `test/brandfoods.test.mjs` checks the rows.

## Core ingredients

`core-foods.txt` is the list of everyday ingredients, written by hand, one food to a line:

```
group | name | other words | forms | portions
meat | Chicken breast | chicken fillet | Raw=Chicken, breast, raw ; *Grilled=Chicken, breast, grilled without skin, meat only | 1 breast:150
```

A form is `Label=the exact name of a row` in `foods-uk.json` or the USDA list (`prototype/app/foods-generic.json`);
the UK row is taken when both have the name. `*` marks the form the diary opens with. A form can have portions of
its own in `{ }`.

```bash
node web/scripts/build-core-foods.mjs          # writes foods-core.json
node web/scripts/build-core-foods.mjs --check  # fails if foods-core.json is not what the list would build
```

Every figure in `foods-core.json` is copied from the named row. None is typed in or worked out, so a food or a
form that neither source has is left out. After changing the list, run `npm run test:unit`: the search scorecard
(`test/food-searches.json`) says whether each everyday search still finds the right food first.

`exercise-crosscheck.json` is a check on the exercise library (`src/app/traindata.js`, `exdata.js`), not its
source: for each exercise whose name is also in free-exercise-db (public domain, the Unlicense), that dataset's
name and primary muscle, with the differences that have been looked at and why. `test/exercises.test.mjs` reads
it. No text or picture from that dataset is in the app; its photographs are not used because their origin is not
stated.
