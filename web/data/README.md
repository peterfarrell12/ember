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
