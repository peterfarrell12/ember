// A MyFitnessPal printable report as its site lays it out, with invented food: used by the unit and browser tests.
// The layout is from published copies of the report; nothing here is anyone's diary.
const HEAD = ['Foods', 'Calories', 'Carbs', 'Fat', 'Protein', 'Cholest', 'Sodium', 'Sugars', 'Fiber'];
const row = (tag, cells) => `<tr>${cells.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
const meal = n => `<tr class="title"><td colspan="9">${n}</td></tr>`;
export const reportHtml = ({
  total = 1184,
  first = 'November 2, 2026',
  second = 'November 3, 2026',
} = {}) => `<!DOCTYPE html>
<html><head><title>Printable Diary</title><style>body{font:11px Arial}table{width:100%;border-collapse:collapse}td:not(:first-child),th:not(:first-child){text-align:right;width:52px}</style></head><body>
<h1>sam's Food and Exercise Diary</h1>
<h2 class="date">${first}</h2>
<table class="table0" id="food"><thead>${row('th', HEAD)}</thead><tbody>
${meal('Breakfast')}
${row('td', ['Flahavans - Porridge Oats, 40 g', '148', '24g', '3g', '4g', '0mg', '5mg', '0g', '4g'])}
${row('td', ['Tesco - Semi Skimmed Milk, 200 ml', '100', '10g', '4g', '7g', '12mg', '88mg', '10g', '0g'])}
${meal('Lunch')}
${row('td', ['Centra - Chicken And Stuffing Sandwich On Malted Brown Bread With Mayonnaise And Leaves, 1 pack', '436', '45g', '16g', '27g', '60mg', '980mg', '4g', '5g'])}
${meal('Dinner')}
${row('td', ['Lamb Stew, 1.5 cup(s)', '410', '30g', '18g', '32g', '90mg', '640mg', '6g', '5g'])}
${meal('Snacks')}
${row('td', ['Apple &amp; Peanut Butter, 1 serving', '90', '12g', '4g', '2g', '--', '--', '9g', '3g'])}
</tbody><tfoot>${row('td', ['TOTAL:', total.toLocaleString('en-US'), '121g', '45g', '72g', '162mg', '1,713mg', '29g', '17g'])}</tfoot></table>
<table class="table0" id="excercise"><thead>${row('th', ['Exercises', 'Calories', 'Minutes', 'Sets', 'Reps', 'Weight'])}</thead><tbody>
<tr class="title"><td colspan="6">Cardiovascular</td></tr>
${row('td', ['Running (jogging), 8 kph', '310', '30', '', '', ''])}
<tr class="title"><td colspan="6">Strength Training</td></tr>
${row('td', ['Bench Press, Barbell', '', '', '3', '8', '60'])}
</tbody><tfoot>${row('td', ['TOTALS:', '310', '30', '3', '8', '60'])}</tfoot></table>
<h2 class="date">${second}</h2>
<table class="table0" id="food"><thead>${row('th', HEAD)}</thead><tbody>
${meal('Breakfast')}
${row('td', ['Egg - Boiled, 2 large', '156', '1g', '11g', '13g', '373mg', '124mg', '1g', '0g'])}
</tbody><tfoot>${row('td', ['TOTAL:', '156', '1g', '11g', '13g', '373mg', '124mg', '1g', '0g'])}</tfoot></table>
</body></html>`;
