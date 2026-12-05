/* The exercise library's fuller data (December 2026, owner's approval of "Exercise library, rebuilt: the plan").
   traindata.js still holds the first 230 exercises as they were, so every id already saved in a programme, a session
   or a record keeps working. This file adds two things:
     EX_TAGS_RAW  what the 230 gained: the muscles, the movement, the level and the names people use
     EX_MORE_RAW  the exercises added after, each a whole line
   Steps and common mistakes are in exsteps.js, loaded only when an exercise is opened.
   New exercises go at the END of EX_MORE_RAW: the builder ranks the exercises of a body part in the order listed.
   A field left empty takes its default: level 2, both sides at once, and logged as weight and reps (bodyweight reps
   when the kit is bodyweight). test/exercises.test.mjs checks every line. */

/* id|main muscle|other muscles|movement|level|one side|logged as|other names|easier|harder|kit (only where it changed) */
export const EX_TAGS_RAW = `squat|quads|glutes,adductors,lowback|squat|2|||barbell squat,high bar squat,low bar squat|goblet|fsquat
fsquat|quads|glutes,upback,abs|squat|3||||goblet|
goblet|quads|glutes,abs|squat|1||||bwsquat|fsquat
legpress|quads|glutes,adductors|squat|1|||||hacksq
split|quads|glutes,adductors|lunge|2|1||rear foot elevated split squat,rfess|splitsq|
lunge|quads|glutes,hams|lunge|2|1|||revlunge|
revlunge|quads|glutes,hams|lunge|1|1|||splitsq|lunge
stepup|quads|glutes|lunge|1|1||||
legext|quads||iso|1|||quad extension||
legcurl|hams|calves|iso|1|||hamstring curl,lying leg curl||
rdl|hams|glutes,lowback|hinge|2|||stiff-leg deadlift|dbrdl|slrdl
dbrdl|hams|glutes,lowback|hinge|1|||||rdl
trapdl|glutes|quads,hams,traps|hinge|1|||hex bar deadlift||deadlift|trap
nordic|hams||iso|3||br|nordic curl|hamslide|
calf|calves||iso|1|||calf raise||slcalf
seatcalf|calves||iso|1|||||
bwsquat|quads|glutes|squat|1|||air squat||goblet
wallsit|quads|glutes|hold|1||t|||
hipthrust|glutes|hams|hinge|2|||barbell hip thrust|glutebr|
glutebr|glutes|hams|hinge|1|||hip bridge||hipthrust
slbridge|glutes|hams|hinge|2|1|||glutebr|
deadlift|glutes|hams,lowback,traps|hinge|2|||conventional deadlift|trapdl|
pullup|lats|biceps,upback|pullv|2||br|pull up,pullups|assistpull|wpullup
chinup|lats|biceps|pullv|2||br|chin up|assistpull|
latpull|lats|biceps,upback|pullv|1|||pulldown,lat pull down||pullup
row|upback|lats,biceps,lowback|pullh|2|||bent-over row,bent over row|chestrow|
dbrow|lats|upback,biceps|pullh|1|1||single-arm row,one arm row||
cablerow|upback|lats,biceps|pullh|1|||seated row,low row||
chestrow|upback|lats,biceps|pullh|1|||||row
invrow|upback|lats,biceps|pullh|1||br|bodyweight row,australian pull-up||pullup
pullover|lats|triceps|iso|2|||straight-arm pulldown||
shrug|traps||iso|1|||dumbbell shrug||
superman|lowback|glutes|hold|1||t|||
bandrow|upback|lats,biceps|pullh|1|||||
bench|chest|triceps,fdelt|pushh|2|||barbell bench press,flat bench|dbbench|
dbbench|chest|triceps,fdelt|pushh|1|||dumbbell press|pushup|bench
incline|chest|fdelt,triceps|pushh|1|||incline db press||inclinebb
inclinebb|chest|fdelt,triceps|pushh|2|||incline barbell press|incline|
pushup|chest|triceps,fdelt,abs|pushh|1||br|press-up,press up|inclpush|declpush
plyopush|chest|triceps,fdelt|pushh|3||br|clap push-up|pushup|
dips|chest|triceps,fdelt|pushh|2||br|parallel bar dip,chest dip|benchdip|
fly|chest|fdelt|iso|1|||cable crossover||
bandpress|chest|triceps,fdelt|pushh|1|||||
ohp|fdelt|triceps,sdelt,traps|pushv|2|||military press,barbell shoulder press,strict press|dbohp|pushpress
dbohp|fdelt|triceps,sdelt|pushv|1|||dumbbell overhead press||ohp
latraise|sdelt|traps|iso|1|||side raise,lateral raises||
reardelt|rdelt|upback|iso|1|||reverse fly,bent-over fly||
facepull|rdelt|upback,cuff|pullh|1|||||
landmine|fdelt|chest,triceps|pushv|1|1|||||landmine
pike|fdelt|triceps|pushv|2||br|||hspu
bandpa|rdelt|upback|iso|1|||||
curl|biceps|forearms|iso|1|||bicep curl,biceps curl||
dbcurl|biceps|forearms|iso|1|||dumbbell bicep curl||
hammer|biceps|forearms|iso|1|||||
tricep|triceps||iso|1|||tricep pushdown,pressdown||
skull|triceps||iso|2|||lying triceps extension,skullcrusher||
ohtri|triceps||iso|1|||french press||
plank|abs|obliques,fdelt|hold|1||t|front plank||longplank
sideplank|obliques|abs,glutes|hold|1|1|t|||
copen|adductors|obliques|hold|3|1|t|||
deadbug|abs|hipflex|hold|1||br|||
birddog|lowback|glutes,abs|hold|1|1|br|||
pallof|obliques|abs|hold|1|1||anti-rotation press||
hangraise|abs|hipflex|iso|2||br|knee raise||toetouch
abwheel|abs|lats|hold|3||br|ab roller,rollout||
woodchop|obliques|abs|rotate|1|1||wood chop||
russian|obliques|abs|rotate|1|||||
farmer|forearms|traps,abs|carry|1||d|farmer's walk,farmers walk||
suitcase|obliques|forearms,traps|carry|1|1|d|||
mclimb|abs|hipflex,fdelt|cardio|1||t|||
kbswing|glutes|hams,lowback|hinge|2|||russian swing||
boxjump|quads|glutes,calves|jump|2||br|||
jumpsq|quads|glutes,calves|jump|1||br|squat jump||
trapjump|quads|glutes,calves|jump|3|||||
bandjump|quads|glutes,calves|jump|2||br|||
hurdle|calves|quads|jump|2||br|||
latbound|glutes|quads|jump|2|1|br|||
pogo|calves||jump|1||br|||
medslam|abs|lats,fdelt|throw|1|||ball slam|||medball
medrot|obliques|abs,glutes|throw|2|1|||||medball
burpee|full||cardio|2||br|||bbj
run|full|quads,calves,hams|cardio|1||d|running,sprint,jog||
skierg|full|lats,triceps,abs|cardio|1||d|ski erg||
rowerg|full|upback,quads,hams|cardio|1||d|rower,erg,row machine||
bike|full|quads|cardio|1||t|cycling,spin bike,exercise bike||
sledpush|quads|glutes,calves|carry|2||d|prowler push|||sled
sledpull|hams|glutes,upback|carry|2||d||||sled
bbj|full||cardio|3||br||burpee|
sandlunge|quads|glutes,abs|lunge|2|1|d|||
wallball|quads|fdelt,glutes|throw|2||||||medball
walk|full||cardio|1||d|walking||
cod|full|adductors,quads|cardio|2||t|lateral shuffle||
extrot|cuff|rdelt|iso|1|1||||
introt|cuff|chest|iso|1|1||||
isoext|cuff||hold|1|1|t|||
scapush|upback|chest|iso|1||br|push-up plus||
wallslide|upback|cuff,traps|iso|1||br|||
ytw|upback|rdelt,traps|iso|1||br|||
pendulum|cuff||mob|1|1|t|||
isowrist|forearms||hold|1|1|t|||
wristext|forearms||iso|1|1||||
supin|forearms||iso|1|1||||
grip|forearms||hold|1||t|||
wristflexs|forearms||mob|1|1|t|||
quadset|quads||hold|1|1|t|||
slr|quads|hipflex|iso|1|1|br|||
tke|quads||iso|1|1||||
spanish|quads||hold|2||t|||
stepdown|quads|glutes|lunge|1|1|br|||
clam|glutes||iso|1|1||||
sideleg|glutes||iso|1|1|br|||
monster|glutes||iso|1|||||
adsqueeze|adductors||hold|1||t|||
hipfiso|hipflex||hold|1|1|t|||
psoas|hipflex|abs|iso|1|1||||
hipair|glutes|obliques|hold|3|1|br|||
calfiso|calves||hold|1||t|||
heelraise|calves||iso|1||br|||slheel
slheel|calves||iso|2|1|br||heelraise|
ecccalf|calves||iso|2|1|br|||
ankleabc|shins|calves|mob|1|1|br|||
bandankle|shins|calves|iso|1|1||||
balance|calves|glutes,shins|hold|1|1|t|||
hop|quads|glutes,calves|jump|2|1|br|||
hamiso|hams|glutes|hold|1||t|||
hamslide|hams|glutes|iso|2||br|slider leg curl||nordic
pelvic|abs|lowback|iso|1||br|||
mckenzie|lowback||mob|1||br|cobra||
catcow|lowback|abs|mob|1||br|||
kneehug|lowback|glutes|mob|1|1|t|||
hipflex|hipflex|quads|mob|1|1|t|||couch
couch|quads|hipflex|mob|2|1|t||hipflex|
hamstr|hams||mob|1|1|t|||
pigeon|glutes||mob|1|1|t||fig4|
fig4|glutes||mob|1|1|t|||pigeon
ninety|glutes|adductors|mob|1||br|||
adductor|adductors||mob|1|1|br|||
cossack|adductors|quads,glutes|mob|2|1|br|||
worlds|hipflex|upback,hams|mob|1|1|br|||
tspine|upback||mob|1|1|br|book opener||
thread|upback||mob|1|1|br|||
childs|lowback|lats|mob|1||t|||
downdog|calves|hams,fdelt|mob|1||t|||
ankledf|calves|shins|mob|1|1|br|||
calfstr|calves||mob|1|1|t|||
doorpec|chest|fdelt|mob|1||t|||
xbody|rdelt||mob|1|1|t|||
hang|forearms|lats|hold|1||t|||
neck|neck|traps|mob|1|1|t|||
foamquad|quads||mob|1||t|||
foamcalf|calves||mob|1||t|||
hacksq|quads|glutes|squat|2||||legpress|
smithsq|quads|glutes|squat|1||||||smith
sumodl|glutes|adductors,hams,quads|hinge|2|||||
kbgoblet|quads|glutes,abs|squat|1|||||
latlunge|quads|adductors,glutes|lunge|2|1||side lunge||
slrdl|hams|glutes|hinge|2|1||single leg rdl|dbrdl|
slcalf|calves||iso|2|1|br||calf|
bandsq|quads|glutes|squat|1|||||
goodmorn|hams|lowback,glutes|hinge|2|||||
cableabd|glutes||iso|1|1||||
kickback|glutes|hams|iso|1|1||||
dbhipthr|glutes|hams|hinge|1||||glutebr|hipthrust
frogpump|glutes||hinge|1||br|||
bandwalk|glutes||iso|1|||crab walk,monster walk||
clamshell|glutes||iso|1|1||||
bgbridge|glutes|hams|hinge|2||br||glutebr|
tbarrow|upback|lats,biceps|pullh|2|||||
latpullca|lats|biceps|pullv|1|||||
sacable|lats|upback,biceps|pullh|1|1||||
meadows|upback|lats,biceps|pullh|2|||||
rackpull|lowback|glutes,traps,hams|hinge|2|||||
assistpull|lats|biceps|pullv|1|||||pullup
bandpulld|lats|biceps|pullv|1|||||
backext|lowback|glutes,hams|hinge|1||br|hyperextension||
kbrow|lats|upback,biceps|pullh|1|1||||
machpress|chest|triceps,fdelt|pushh|1|||chest press machine||
pecdeck|chest||iso|1|||machine fly||
dbfly|chest|fdelt|iso|2|||||
declpush|chest|fdelt,triceps|pushh|2||br|feet-elevated push-up|pushup|
inclpush|chest|triceps|pushh|1||br|hands-elevated push-up||pushup
cgbench|triceps|chest,fdelt|pushh|2|||||
lowfly|chest|fdelt|iso|1|||||
kbfloor|chest|triceps|pushh|1|||||
arnold|fdelt|sdelt,triceps|pushv|2|||||
machshould|fdelt|triceps,sdelt|pushv|1|||shoulder press machine||
cablelat|sdelt||iso|1|1||||
frontraise|fdelt||iso|1|||||
upright|sdelt|traps,biceps|pullv|2|||||
revpec|rdelt|upback|iso|1|||reverse fly machine||
kbpress|fdelt|triceps|pushv|1|1||||
bandraise|sdelt||iso|1|||||
handwalk|fdelt|abs,triceps|pushv|3||br|||
ezcurl|biceps|forearms|iso|1|||ez curl|||ez
preacher|biceps||iso|1|||||
inccurl|biceps||iso|2|||||
cablecurl|biceps||iso|1|||||
conccurl|biceps||iso|1|1||||
bandcurl|biceps||iso|1|||||
ropepush|triceps||iso|1|||rope pressdown||
kickbk|triceps||iso|1|||||
benchdip|triceps|chest,fdelt|pushh|1||br|tricep dip||dips
dia|triceps|chest|pushh|2||br|close-grip push-up||
cableoh|triceps||iso|1|||||
wristcurl|forearms||iso|1|||||
crunch|abs||iso|1||br|ab crunch||
revcrunch|abs|hipflex|iso|1||br|||
legraise|abs|hipflex|iso|2||br|||
hollow|abs|hipflex|hold|2||t|||
vup|abs|hipflex|iso|3||br|||
cablecr|abs||iso|1|||||
bicycle|obliques|abs|rotate|1||br|||
bearcrawl|abs|fdelt,quads|carry|2||d|||
kbhalo|fdelt|abs,upback|iso|1|||||
toetouch|abs|hipflex,forearms|iso|3||br||hangraise|
kbclean|glutes|hams,traps,forearms|hinge|2|1||||
kbsnatch|glutes|fdelt,hams,traps|hinge|3|1||||
powerclean|glutes|quads,traps,hams|hinge|3|||||
pushpress|fdelt|triceps,quads|pushv|2||||ohp|
broadjump|glutes|quads,hams|jump|2||br|standing long jump||
skater|glutes|quads|jump|1|1|br|||
battlerope|full|fdelt,abs|cardio|1||t|||
jumprope|calves|fdelt|cardio|1||t|skipping rope,jump rope||
assault|full||cardio|1||t|assault bike||
stair|full|quads,glutes,calves|cardio|1||t|stairmaster||
shuttle|full||cardio|2||d|||
incwalk|full|glutes,calves|cardio|1||t|treadmill walk||
swim|full|lats|cardio|1||d|swimming||
ellip|full||cardio|1||t|elliptical||
foamback|upback||mob|1||t|||`;

/* id|name|group|kit|cue|main muscle|other muscles|movement|level|one side|logged as|other names|easier|harder */
export const EX_MORE_RAW = `splitsq|Split squat|legs|db|Feet split, drop straight down, front foot flat.|quads|glutes|lunge|1|1||static lunge||split
pausesq|Pause squat|legs|bb|Sit into the bottom, hold two seconds, drive up.|quads|glutes,adductors|squat|3|||paused squat|squat|
boxsq|Box squat|legs|bb|Sit back to the box, stay tight, stand without rocking.|quads|glutes,hams|squat|2|||||
safetysq|Safety bar squat|legs|bb|Hold the handles, chest tall, sit between your hips.|quads|glutes,upback|squat|2|||ssb squat||
zerchersq|Zercher squat|legs|bb|Bar in the crook of your elbows, ribs down, sit deep.|quads|glutes,abs,upback|squat|3|||||
heelsq|Heel-elevated goblet squat|legs|db|Heels on a wedge, knees forward, stay upright.|quads|glutes|squat|1|||cyclist squat||
dbsquat|Dumbbell squat|legs|db|Weights by your sides, sit down and back, stand tall.|quads|glutes|squat|1|||||
dbfsquat|Dumbbell front squat|legs|db|Dumbbells on your shoulders, elbows up, sit straight down.|quads|glutes,abs|squat|2|||||
kbfsquat|Double kettlebell front squat|legs|kb|Bells racked at your chest, elbows in, sit deep.|quads|glutes,abs|squat|2|||||
sissy|Sissy squat|legs|bw|Hold a support, knees travel forward, hips stay open.|quads||squat|3|||||
pistol|Pistol squat|legs|bw|One leg out in front, sit down on the other, stand up.|quads|glutes,abs|squat|3|1||single-leg squat|boxpistol|
boxpistol|Single-leg squat to box|legs|bw|Sit to the box on one leg, stand without pushing off.|quads|glutes|squat|2|1|||stepdown|pistol
smithsplit|Smith machine split squat|legs|smith|Feet split under the bar, drop straight down.|quads|glutes|lunge|1|1||||
smithlunge|Smith machine reverse lunge|legs|smith|Step back under the bar, front heel down, drive up.|quads|glutes|lunge|1|1||||
fflunge|Front-foot-elevated split squat|legs|db|Front foot on a plate, sink deep, stay tall.|quads|glutes,adductors|lunge|2|1||||
bblunge|Barbell lunge|legs|bb|Bar on your back, step forward, push back to standing.|quads|glutes,hams|lunge|2|1||||
bbrevlunge|Barbell reverse lunge|legs|bb|Bar on your back, step back, drive through the front heel.|quads|glutes,hams|lunge|2|1||||
curtsy|Curtsy lunge|legs|db|Step back and across, hips square, push through the front foot.|glutes|quads,adductors|lunge|2|1||||
bwlunge|Bodyweight lunge|legs|bw|Step forward, both knees to 90 degrees, push back.|quads|glutes|lunge|1|1||||lunge
bwrevlunge|Bodyweight reverse lunge|legs|bw|Step back, back knee to the floor, stand tall.|quads|glutes|lunge|1|1||||revlunge
jumplunge|Jumping lunge|power|bw|Drop into a lunge, jump and switch legs, land soft.|quads|glutes,calves|jump|2||br|split jump|bwlunge|
latstep|Lateral step-up|legs|db|Stand side-on to the box, drive up through the top foot.|quads|glutes|lunge|1|1||||
highstep|High step-up|legs|db|Box at knee height, lean in, drive up without the back leg.|glutes|quads|lunge|2|1|||stepup|
legpress1|Single-leg leg press|legs|machine|One foot on the plate, lower under control, press out.|quads|glutes|squat|2|1||||
legpresshi|High-foot leg press|legs|machine|Feet high and wide on the plate, lower deep, push through heels.|glutes|hams,quads|squat|1|||||
pendulumsq|Pendulum squat|legs|machine|Shoulders under the pads, sit deep, knees forward.|quads|glutes|squat|2|||||
beltsq|Belt squat|legs|machine|Weight hangs from your hips, sit straight down, stand tall.|quads|glutes|squat|1|||||
vsquat|V-squat machine|legs|machine|Back on the pad, sit down between your feet, drive up.|quads|glutes|squat|1|||||
legext1|Single-leg leg extension|legs|machine|One leg at a time, pause at the top, lower slowly.|quads||iso|1|1||||
seatcurl|Seated leg curl|legs|machine|Thigh pad snug, curl under the seat, slow return.|hams|calves|iso|1|||seated hamstring curl||
legcurl1|Single-leg leg curl|legs|machine|One leg at a time, hips still, curl fully.|hams||iso|1|1||||
swisscurl|Swiss ball leg curl|legs|other|Hips up, roll the ball in with your heels, roll out slowly.|hams|glutes|iso|2||br|stability ball curl|hamslide|
cablecurlham|Standing cable leg curl|legs|cable|Cuff at the ankle, curl the heel to your glutes.|hams||iso|1|1||||
stiffdl|Stiff-leg deadlift|legs|bb|Legs almost straight, hinge until the stretch, stand tall.|hams|glutes,lowback|hinge|2|||straight-leg deadlift||
kbrdl|Kettlebell Romanian deadlift|legs|kb|Bell close to your legs, hips back, flat back.|hams|glutes,lowback|hinge|1|||||
kbdl|Kettlebell deadlift|legs|kb|Bell between your feet, hinge, grip and stand tall.|glutes|hams,lowback|hinge|1|||||
cablept|Cable pull-through|glutes|cable|Rope between your legs, hips back, snap them forward.|glutes|hams|hinge|1|||||
smithrdl|Smith machine Romanian deadlift|legs|smith|Bar slides down your thighs, hips back, soft knees.|hams|glutes|hinge|1|||||
bandgm|Band good morning|legs|band|Band under your feet and over your neck, hinge and stand.|hams|glutes,lowback|hinge|1|||||
deficitdl|Deficit deadlift|back|bb|Stand on a plate, hips a little lower, push the floor away.|glutes|hams,lowback,quads|hinge|3||||deadlift|
pausedl|Pause deadlift|back|bb|Stop the bar just off the floor for a second, then finish.|glutes|hams,lowback|hinge|3||||deadlift|
dbdl|Dumbbell deadlift|legs|db|Weights beside your shins, chest up, stand tall.|glutes|hams,lowback|hinge|1|||||deadlift
slbackext|Single-leg back extension|legs|bw|One leg hooked, hinge over the pad, squeeze up.|hams|glutes,lowback|hinge|2|1|||backext|
ghr|Glute-ham raise|legs|machine|Knees on the pad, lower your body straight, curl back up.|hams|glutes,calves|iso|3||br|ghd raise||
revhyper|Reverse hyperextension|glutes|machine|Chest on the pad, swing your legs up to level, lower slowly.|glutes|hams,lowback|hinge|2|||reverse hyper||
legpresscalf|Leg press calf raise|legs|machine|Balls of your feet on the plate edge, press and pause.|calves||iso|1|||||
smithcalf|Smith machine calf raise|legs|smith|Toes on a plate, bar on your back, full stretch and rise.|calves||iso|1|||||
dbcalf|Dumbbell calf raise|legs|db|Dumbbells by your sides, rise high, lower slowly.|calves||iso|1|||||
donkeycalf|Donkey calf raise|legs|machine|Hips bent, pad on your lower back, stretch deep and rise.|calves||iso|2|||||
tibraise|Tibialis raise|legs|bw|Back against a wall, heels out, pull your toes up.|shins||iso|1||br|tib raise||
adductm|Hip adduction machine|legs|machine|Squeeze the pads together, pause, open slowly.|adductors||iso|1|||adductor machine,inner thigh machine||
abductm|Hip abduction machine|glutes|machine|Push the pads apart, pause, return slowly.|glutes||iso|1|||abductor machine,outer thigh machine||
cableadd|Cable hip adduction|legs|cable|Cuff on the inside ankle, sweep the leg across.|adductors||iso|1|1||||
copenshort|Short-lever Copenhagen plank|core|bw|Knee on the bench, lift your hips, hold a straight line.|adductors|obliques|hold|2|1|t|||copen
sumosq|Sumo squat|legs|db|Wide stance, toes out, one dumbbell hanging, sit straight down.|adductors|glutes,quads|squat|1|||plie squat||
kbsumo|Kettlebell sumo deadlift|legs|kb|Wide stance, bell between your feet, stand tall.|glutes|adductors,hams|hinge|1|||||
smithhip|Smith machine hip thrust|glutes|smith|Shoulders on a bench, bar over your hips, pause at the top.|glutes|hams|hinge|1|||||
machhip|Hip thrust machine|glutes|machine|Belt over your hips, drive up, pause at lockout.|glutes|hams|hinge|1|||glute drive||
slhipthr|Single-leg hip thrust|glutes|bw|Shoulders on a bench, one foot down, drive the hips level.|glutes|hams|hinge|2|1|||slbridge|
bandhip|Band hip thrust|glutes|band|Band across your hips, drive up against it, pause.|glutes|hams|hinge|1|||||
kaship|KAS glute bridge|glutes|bb|Shoulders on a bench, short range at the top, constant tension.|glutes||hinge|2|||||
bbbridge|Barbell glute bridge|glutes|bb|Back on the floor, bar over your hips, squeeze up.|glutes|hams|hinge|1|||||hipthrust
quadkick|Donkey kick|glutes|bw|On all fours, drive one heel to the ceiling, back flat.|glutes||iso|1|1|br|quadruped kickback||
firehyd|Fire hydrant|glutes|bw|On all fours, lift the knee out to the side, hips still.|glutes||iso|1|1|br|||
bandkick|Band kickback|glutes|band|Band round your feet, press one leg straight back.|glutes|hams|iso|1|1||||
machkick|Glute kickback machine|glutes|machine|Foot on the plate, press back, squeeze, return slowly.|glutes|hams|iso|1|1||||
bandabd|Seated band abduction|glutes|band|Band above the knees, lean forward, push the knees apart.|glutes||iso|1|||||
sidelyhip|Side-lying hip raise|glutes|bw|On your side, knees bent, lift the hips and top knee.|glutes|obliques|iso|2|1|br|||
glute45|45-degree glute extension|glutes|bw|Round your upper back, toes out, squeeze the glutes up.|glutes|hams|hinge|1||br|glute hyperextension||
stepback|Deficit reverse lunge|glutes|db|Stand on a plate, step well back, drive up through the heel.|glutes|quads,hams|lunge|2|1|||revlunge|
bstancerdl|B-stance Romanian deadlift|glutes|db|Back toe as a kickstand, hinge over the front leg.|hams|glutes|hinge|1|1||kickstand rdl|dbrdl|slrdl
bstancehip|B-stance hip thrust|glutes|bb|One foot forward as a kickstand, drive through the other.|glutes|hams|hinge|2|1||||
weightpull|Weighted pull-up|back|bw|Belt or dumbbell on, dead hang, chest to the bar.|lats|biceps,upback|pullv|3||wr|||
wpullup|Wide-grip pull-up|back|bw|Hands wider than shoulders, pull elbows down to your sides.|lats|upback,biceps|pullv|3||br||pullup|
neutpull|Neutral-grip pull-up|back|bw|Palms facing, pull your chest to the handles.|lats|biceps,upback|pullv|2||br||assistpull|
bandpull|Band-assisted pull-up|back|band|Knee or foot in the band, full hang, pull to the bar.|lats|biceps|pullv|1||br|||pullup
negpull|Negative pull-up|back|bw|Jump to the top, lower as slowly as you can.|lats|biceps|pullv|1||br|eccentric pull-up||pullup
scappull|Scapular pull-up|back|bw|Hang, pull your shoulder blades down without bending elbows.|lats|upback,traps|pullv|1||br|||
widelat|Wide-grip lat pulldown|back|cable|Wide grip, lean back a little, bar to the collarbone.|lats|upback,biceps|pullv|1|||||
neutlat|Neutral-grip lat pulldown|back|cable|Palms facing, elbows down to your ribs.|lats|biceps|pullv|1|||||
revlat|Reverse-grip lat pulldown|back|cable|Palms towards you, pull to the upper chest.|lats|biceps|pullv|1|||underhand pulldown||
salat|Single-arm lat pulldown|back|cable|One handle, pull the elbow to your hip, slow return.|lats|biceps|pullv|1|1||||
machlat|Machine lat pulldown|back|machine|Chest up, drive the elbows down, control back.|lats|biceps|pullv|1|||||
straightarm|Straight-arm rope pulldown|back|cable|Arms long, sweep the rope to your thighs, ribs down.|lats|triceps|iso|1|||lat prayer||
dbpullover|Dumbbell pullover|back|db|Across a bench, arms long, lower behind your head and pull over.|lats|chest,triceps|iso|2|||||
pendlay|Pendlay row|back|bb|Bar starts dead on the floor each rep, flat back, pull hard.|upback|lats,biceps,lowback|pullh|3||||row|
undrow|Underhand barbell row|back|bb|Palms up, hinge, pull to your belly button.|lats|upback,biceps|pullh|2|||yates row||
smithrow|Smith machine row|back|smith|Hinge to 45 degrees, pull the bar to your lower ribs.|upback|lats,biceps|pullh|1|||||
dbbentrow|Dumbbell bent-over row|back|db|Both dumbbells, hinge, pull elbows past your ribs.|upback|lats,biceps|pullh|1|||||
inclinedbrow|Incline dumbbell row|back|db|Chest on an incline bench, pull both elbows back.|upback|lats,rdelt|pullh|1|||chest-supported dumbbell row||
machrow|Seated machine row|back|machine|Chest on the pad, pull the handles, squeeze, slow return.|upback|lats,biceps|pullh|1|||hammer strength row||
hirow|High row machine|back|machine|Pull from overhead down to your ribs, elbows wide.|lats|upback,biceps|pullv|1|||||
widerow|Wide-grip cable row|back|cable|Wide bar, pull to the chest, elbows out.|upback|rdelt,biceps|pullh|1|||||
ropeface|Rope cable row to face|back|cable|Rope at chest height, pull to your forehead, elbows high.|rdelt|upback,cuff|pullh|1|||||
landrow|Landmine row|back|landmine|Straddle the bar, hinge, pull the plates to your chest.|upback|lats,biceps|pullh|2|||||
sarow|Single-arm landmine row|back|landmine|Side-on to the bar, hinge, pull the elbow to your hip.|lats|upback,biceps|pullh|2|1||meadows row||
trxrow|Suspension row|back|trx|Lean back on the straps, body straight, pull your chest up.|upback|lats,biceps|pullh|1||br|trx row,ring row||
ringrow|Feet-elevated inverted row|back|bw|Feet on a bench, body straight, chest to the bar.|upback|lats,biceps|pullh|2||br||invrow|
renegade|Renegade row|back|db|Plank on dumbbells, row one side, hips square.|upback|abs,lats|pullh|3|1||||
kbgorilla|Gorilla row|back|kb|Two bells on the floor, hinge, row one while the other stays down.|lats|upback,biceps|pullh|2|1||||
bandlatrow|Band single-arm row|back|band|Step back to tension, pull the elbow to your hip.|lats|upback|pullh|1|1||||
bbshrug|Barbell shrug|back|bb|Straight up to your ears, pause, lower slowly.|traps||iso|1|||||
trapshrug|Trap bar shrug|back|trap|Stand tall in the bar, shrug straight up.|traps||iso|1|||||
cableshrug|Cable shrug|back|cable|Low pulley, arms long, shrug up and pause.|traps||iso|1|||||
snatchgrip|Snatch-grip deadlift|back|bb|Very wide grip, chest up, push the floor away.|upback|glutes,hams,traps|hinge|3|||||
backext45|Weighted back extension|back|plate|Hold a plate to your chest, hinge over the pad, lift to level.|lowback|glutes,hams|hinge|2||||backext|
jefferson|Jefferson curl|back|bb|Light bar, roll down one vertebra at a time, roll up.|lowback|hams|hinge|3|||||
seatedgm|Seated good morning|back|bb|Sit on a bench, bar on your back, fold forward and return.|lowback|hams,adductors|hinge|2|||||
birddogrow|Bird dog row|back|db|One hand and opposite knee on a bench, row without twisting.|lats|abs,lowback|pullh|2|1||||
sealrow|Barbell seal row|back|bb|Lie face down on a high bench, pull the bar to the bench.|upback|lats,biceps|pullh|2|||||
facepullband|Band face pull|shoulders|band|Band at face height, pull apart to your ears, elbows high.|rdelt|upback,cuff|pullh|1|||||
floorpress|Barbell floor press|chest|bb|Lie on the floor, lower until your arms touch, press up.|chest|triceps|pushh|2|||||
dbfloor|Dumbbell floor press|chest|db|Elbows touch the floor softly, press up and in.|chest|triceps|pushh|1|||||
pausebench|Pause bench press|chest|bb|Hold the bar on your chest for a second, then press.|chest|triceps,fdelt|pushh|3||||bench|
declbench|Decline bench press|chest|bb|Feet hooked, bar to the lower chest, press up.|chest|triceps|pushh|2|||||
decldb|Decline dumbbell press|chest|db|Feet hooked, lower to the sides of your chest, press.|chest|triceps|pushh|2|||||
smithbench|Smith machine bench press|chest|smith|Bar to mid-chest, shoulder blades back, press.|chest|triceps,fdelt|pushh|1|||||
smithincl|Smith machine incline press|chest|smith|Bench at 30 degrees, bar to the upper chest.|chest|fdelt,triceps|pushh|1|||||
machincl|Incline machine press|chest|machine|Seat low, press up and in, slow return.|chest|fdelt,triceps|pushh|1|||incline chest press machine||
sabench|Single-arm dumbbell bench press|chest|db|One dumbbell, brace so you do not roll, press up.|chest|triceps,abs|pushh|2|1||||
neutpress|Neutral-grip dumbbell press|chest|db|Palms facing, elbows close, press straight up.|chest|triceps|pushh|1|||||
squeezep|Squeeze press|chest|db|Press the dumbbells together the whole way up and down.|chest|triceps|pushh|1|||hex press||
cablepress|Cable chest press|chest|cable|Split stance, handles at chest height, press and bring together.|chest|triceps,fdelt|pushh|1|||||
hifly|High-to-low cable fly|chest|cable|Pulleys high, sweep down and in to your hips.|chest||iso|1|||||
inclfly|Incline dumbbell fly|chest|db|Bench at 30 degrees, arms wide, hug back up.|chest|fdelt|iso|2|||||
sacfly|Single-arm cable fly|chest|cable|One handle, sweep across your body, pause.|chest||iso|1|1||||
bandfly|Band fly|chest|band|Band behind you, arms wide, bring hands together.|chest||iso|1|||||
platepress|Plate squeeze press|chest|plate|Squeeze a plate between your palms, press out and back.|chest|fdelt|iso|1|||svend press||
widepush|Wide push-up|chest|bw|Hands wide, chest to the floor, body in a line.|chest|fdelt|pushh|1||br|||
kneepush|Knee push-up|chest|bw|Knees down, hips forward, chest to the floor.|chest|triceps|pushh|1||br|||pushup
archerpush|Archer push-up|chest|bw|Hands wide, lower to one side, other arm long.|chest|triceps,fdelt|pushh|3|1|br||pushup|
ringpush|Suspension push-up|chest|trx|Hands in the straps, body straight, chest between your hands.|chest|triceps,abs|pushh|2||br|trx push-up||
weightpush|Weighted push-up|chest|plate|Plate on your upper back, chest to the floor.|chest|triceps,fdelt|pushh|2|||||
bandpush|Banded push-up|chest|band|Band across your back and under your hands, press hard.|chest|triceps|pushh|2||br|||
deficitpush|Deficit push-up|chest|bw|Hands on handles or plates, chest below your hands.|chest|fdelt,triceps|pushh|2||br|||
tempopush|Slow push-up|chest|bw|Three seconds down, pause, press up.|chest|triceps|pushh|2||br|tempo push-up||
wdips|Weighted dips|chest|bw|Belt or dumbbell on, lean forward, full depth you own.|chest|triceps,fdelt|pushh|3||wr||dips|
assistdip|Assisted dip|chest|machine|Knees on the pad, shoulders down, press to lockout.|chest|triceps|pushh|1|||||dips
machdip|Seated dip machine|arms|machine|Elbows close, press down to straight, slow return.|triceps|chest|pushh|1|||||
ringdip|Ring dip|chest|trx|Rings close, turn out at the top, lower under control.|chest|triceps,fdelt|pushh|3||br||dips|
seatdbpress|Seated dumbbell press|shoulders|db|Back supported, press overhead, lower to ear height.|fdelt|triceps,sdelt|pushv|1|||||
seatbbpress|Seated barbell press|shoulders|bb|Back supported, bar from the collarbone to overhead.|fdelt|triceps,sdelt|pushv|2|||||
smithohp|Smith machine shoulder press|shoulders|smith|Seat under the bar, press from chin height to lockout.|fdelt|triceps|pushv|1|||||
saohp|Single-arm shoulder press|shoulders|db|One dumbbell, ribs down, press without leaning.|fdelt|triceps,obliques|pushv|1|1||||
zpress|Z press|shoulders|bb|Sit on the floor, legs out, press overhead with no back support.|fdelt|triceps,abs|pushv|3|||||
btnpress|Half-kneeling landmine press|shoulders|landmine|One knee down, press the bar up and forward.|fdelt|chest,triceps,abs|pushv|1|1||||
cableohp|Cable shoulder press|shoulders|cable|Low pulleys, press overhead, control down.|fdelt|triceps|pushv|1|||||
bandohp|Band shoulder press|shoulders|band|Stand on the band, press overhead, ribs down.|fdelt|triceps|pushv|1|||||
kbpushpress|Kettlebell push press|shoulders|kb|Small dip, drive the bell overhead, lock out.|fdelt|triceps,quads|pushv|2|1||||
bottomsup|Bottoms-up kettlebell press|shoulders|kb|Bell upside down, squeeze hard, press slowly.|fdelt|cuff,forearms|pushv|3|1||||
hspu|Handstand push-up|shoulders|bw|Feet on the wall, lower your head to the floor, press up.|fdelt|triceps,traps|pushv|3||br||pike|
wallpike|Feet-elevated pike push-up|shoulders|bw|Feet on a box, hips high, head to the floor.|fdelt|triceps|pushv|3||br||pike|hspu
leanlat|Leaning lateral raise|shoulders|db|Hold a post, lean away, raise to shoulder height.|sdelt||iso|2|1||||
seatlat|Seated lateral raise|shoulders|db|Sit tall, raise out to the sides, no swing.|sdelt||iso|1|||||
machlat2|Lateral raise machine|shoulders|machine|Elbows on the pads, raise to shoulder height.|sdelt||iso|1|||||
ylat|Cable Y raise|shoulders|cable|Low pulleys crossed, raise up and out into a Y.|sdelt|traps,rdelt|iso|2|||||
platefr|Plate front raise|shoulders|plate|Hold a plate at nine and three, raise to eye level.|fdelt||iso|1|||||
cablefr|Cable front raise|shoulders|cable|Low pulley behind you, raise to shoulder height.|fdelt||iso|1|||||
bandfr|Band front raise|shoulders|band|Stand on the band, raise to shoulder height.|fdelt||iso|1|||||
cablerear|Cable rear delt fly|shoulders|cable|Pulleys crossed at shoulder height, pull apart, arms long.|rdelt|upback|iso|1|||||
inclrear|Incline rear delt raise|shoulders|db|Chest on an incline bench, raise out to the sides.|rdelt|upback|iso|1|||||
reardrow|Rear delt row|shoulders|db|Hinge, elbows wide, pull to chest height.|rdelt|upback|pullh|1|||||
trxy|Suspension Y raise|shoulders|trx|Lean back, arms long, raise into a Y.|rdelt|traps,upback|iso|2||br|||
dbupright|Dumbbell upright row|shoulders|db|Elbows lead, pull to chest height, no higher.|sdelt|traps|pullv|1|||||
cableupright|Cable upright row|shoulders|cable|Low pulley, elbows lead, pull to the chest.|sdelt|traps|pullv|1|||||
cuban|Cuban press|shoulders|db|Upright row, rotate the weights up, press, reverse.|cuff|sdelt,rdelt|pushv|2|||||
cableext|Cable external rotation|shoulders|cable|Elbow at your side, rotate the hand outward.|cuff|rdelt|iso|1|1||||
sidelyext|Side-lying external rotation|shoulders|db|On your side, elbow tucked, rotate the dumbbell up.|cuff||iso|1|1||||
overcarry|Overhead carry|shoulders|kb|Bell locked out overhead, ribs down, walk.|fdelt|abs,traps|carry|2|1|d|waiter carry||
scaption|Scaption raise|shoulders|db|Thumbs up, raise 30 degrees in front of your sides.|sdelt|cuff|iso|1|||||
spidercurl|Spider curl|arms|db|Chest on an incline bench, arms hang, curl up.|biceps||iso|2|||||
dragcurl|Drag curl|arms|bb|Drag the bar up your body, elbows travel back.|biceps||iso|2|||||
zottman|Zottman curl|arms|db|Curl palms up, turn over, lower palms down.|biceps|forearms|iso|2|||||
revcurl|Reverse curl|arms|ez|Palms down, elbows still, curl to the shoulders.|forearms|biceps|iso|1|||||
crosshammer|Cross-body hammer curl|arms|db|Curl across your chest towards the opposite shoulder.|biceps|forearms|iso|1|1||||
ropehammer|Rope hammer curl|arms|cable|Low pulley, palms facing, curl the rope to your shoulders.|biceps|forearms|iso|1|||||
bayesian|Bayesian cable curl|arms|cable|Face away from the low pulley, arm behind you, curl.|biceps||iso|2|1||||
hicablecurl|High cable curl|arms|cable|Pulleys at head height, arms out, curl to your ears.|biceps||iso|2|||||
machcurl|Biceps curl machine|arms|machine|Arms on the pad, curl fully, lower slowly.|biceps||iso|1|||||
ezpreacher|EZ-bar preacher curl|arms|ez|Arms on the pad, lower almost straight, curl up.|biceps||iso|1|||||
dbpreacher|Dumbbell preacher curl|arms|db|One arm on the pad, full stretch, curl.|biceps||iso|1|1||||
seatcurl2|Seated dumbbell curl|arms|db|Sit tall, curl both, turn the palms up.|biceps||iso|1|||||
altcurl|Alternating dumbbell curl|arms|db|One arm at a time, turn the palm up as it rises.|biceps|forearms|iso|1|||||
curl21|21s curl|arms|ez|Seven bottom halves, seven top halves, seven full.|biceps||iso|2|||||
kbcurl|Kettlebell curl|arms|kb|Hold the horns, elbows in, curl to your chest.|biceps||iso|1|||||
platecurl|Plate curl|arms|plate|Hold a plate by its sides, curl to your chin.|biceps|forearms|iso|1|||||
trxcurl|Suspension curl|arms|trx|Lean back, elbows high, curl your hands to your forehead.|biceps||iso|2||br|||
chincurl|Close-grip chin-up|arms|bw|Hands close, palms towards you, pull your chin over.|biceps|lats|pullv|2||br|||
ezskull|EZ-bar skull crusher|arms|ez|Lower the bar to your forehead, elbows in, extend.|triceps||iso|2|||||
dbskull|Dumbbell skull crusher|arms|db|Palms facing, lower beside your head, extend.|triceps||iso|1|||||
vbarpush|V-bar pushdown|arms|cable|Elbows pinned, press down to straight, slow up.|triceps||iso|1|||||
revpush|Reverse-grip pushdown|arms|cable|Palms up, elbows pinned, press down.|triceps||iso|1|||||
sapush|Single-arm pushdown|arms|cable|One handle, elbow at your side, press to straight.|triceps||iso|1|1||||
bandpushd|Band pushdown|arms|band|Band anchored high, elbows in, press down.|triceps||iso|1|||||
ropeoh|Rope overhead triceps extension|arms|cable|Face away, rope behind your head, extend up and out.|triceps||iso|1|||||
ezoh|EZ-bar overhead extension|arms|ez|Bar behind your head, elbows forward, extend.|triceps||iso|2|||||
saoh|Single-arm overhead extension|arms|db|One dumbbell behind your head, elbow up, extend.|triceps||iso|1|1||||
bandoh|Band overhead extension|arms|band|Stand on the band, hands behind your head, extend.|triceps||iso|1|||||
jmpress|JM press|arms|bb|Between a bench press and a skull crusher, bar to your chin.|triceps|chest|pushh|3|||||
tateprs|Tate press|arms|db|Elbows out, lower the dumbbells to your chest, extend.|triceps||iso|2|||||
machtri|Triceps extension machine|arms|machine|Arms on the pad, extend fully, return slowly.|triceps||iso|1|||||
cablekick|Cable triceps kickback|arms|cable|Hinge, upper arm level, extend the hand back.|triceps||iso|1|1||||
trxtri|Suspension triceps extension|arms|trx|Lean forward, elbows high, extend to straight.|triceps|abs|iso|2||br|||
closepush|Close-grip push-up|arms|bw|Hands under shoulders, elbows brush your ribs.|triceps|chest|pushh|1||br||kneepush|dia
smithcg|Smith machine close-grip press|arms|smith|Hands shoulder width, bar to the lower chest.|triceps|chest|pushh|1|||||
revwrist|Reverse wrist curl|arms|db|Forearms on a bench, palms down, lift the knuckles.|forearms||iso|1|||||
bbwrist|Barbell wrist curl|arms|bb|Forearms on your thighs, roll the bar to your fingertips and curl.|forearms||iso|1|||||
platepinch|Plate pinch hold|arms|plate|Pinch two plates smooth sides out, hold.|forearms||hold|2||t|||
wristroll|Wrist roller|arms|other|Arms out, roll the weight up and down.|forearms||iso|2|||||
towelhang|Towel hang|arms|bw|Hang from two towels over the bar.|forearms|lats|hold|3||t||hang|
fatgrip|Thick-grip hold|arms|bb|Thick bar or grips, stand tall, hold.|forearms|traps|hold|2||t|||
situp|Sit-up|core|bw|Feet flat, curl all the way up, lower slowly.|abs|hipflex|iso|1||br|sit up|crunch|
declsitup|Decline sit-up|core|bw|Feet hooked on a decline bench, curl up, control down.|abs|hipflex|iso|2||br||situp|
wcrunch|Weighted crunch|core|plate|Plate on your chest, curl the ribs to your hips.|abs||iso|2||||crunch|
machcrunch|Ab crunch machine|core|machine|Curl forward against the pad, pause, return.|abs||iso|1|||||
swisscrunch|Swiss ball crunch|core|other|Lower back on the ball, stretch over it, curl up.|abs||iso|1||br|stability ball crunch||
heeltap|Heel taps|core|bw|Shoulders off the floor, reach side to side for your heels.|obliques|abs|iso|1||br|||
flutter|Flutter kicks|core|bw|Lower back down, small fast kicks just off the floor.|abs|hipflex|hold|1||t|||
scissor|Scissor kicks|core|bw|Lower back down, cross one leg over the other.|abs|hipflex|hold|1||t|||
toeslide|Dead bug with band|core|band|Hold a band overhead, lower the opposite arm and leg.|abs|hipflex|hold|2||br||deadbug|
longplank|Long-lever plank|core|bw|Elbows ahead of your shoulders, squeeze everything.|abs|lats|hold|3||t||plank|
kneeplank|Knee plank|core|bw|Knees down, hips forward, hold a straight line.|abs||hold|1||t|||plank
plankreach|Plank shoulder tap|core|bw|High plank, tap each shoulder, hips still.|abs|obliques,fdelt|hold|2||br|||
planksaw|Body saw|core|other|Forearm plank, feet on sliders, rock back and forward.|abs|lats|hold|3||br|||
upplank|High plank|core|bw|Hands under shoulders, body in one line, hold.|abs|fdelt|hold|1||t|straight-arm plank||
sideplankr|Side plank hip dip|core|bw|Side plank, lower the hip to the floor and lift.|obliques||iso|2|1|br||sideplank|
kneesidepl|Knee side plank|core|bw|Bottom knee down, hips forward, hold.|obliques||hold|1|1|t|||sideplank
starplank|Star side plank|core|bw|Side plank with the top arm and leg lifted.|obliques|glutes|hold|3|1|t||sideplank|
swissroll|Swiss ball rollout|core|other|Forearms on the ball, roll out, pull back with your abs.|abs|lats|hold|2||br||plank|abwheel
bbrollout|Barbell rollout|core|bb|Kneel, roll the bar out, keep the ribs down, pull back.|abs|lats|hold|3||br|||
stirpot|Stir the pot|core|other|Forearms on a Swiss ball, draw small circles.|abs|obliques|hold|3||t|||
lsit|L-sit|core|bw|Hands on parallettes, legs straight out, hold.|abs|hipflex,triceps|hold|3||t|||
tuckhold|Hanging tuck hold|core|bw|Hang, knees to chest, hold.|abs|hipflex,forearms|hold|2||t|||
t2b|Toes to bar|core|bw|Hang, swing your toes up to touch the bar.|abs|hipflex,lats|iso|3||br|||
captain|Captain's chair knee raise|core|machine|Forearms on the pads, lift the knees, lower slowly.|abs|hipflex|iso|1||br|roman chair knee raise||hangraise
dragonflag|Dragon flag|core|bw|Shoulders on the bench, body straight, lower slowly.|abs||hold|3||br|||
jackknife|Swiss ball jackknife|core|other|Shins on the ball, pull the knees to your chest.|abs|hipflex|iso|2||br|||
pikeball|Swiss ball pike|core|other|Shins on the ball, lift the hips high, legs straight.|abs|fdelt|iso|3||br||jackknife|
trxpike|Suspension knee tuck|core|trx|Feet in the straps, plank, pull the knees in.|abs|hipflex|iso|2||br|||
cablerot|Cable rotation|core|cable|Arms long, turn through your trunk, hips still.|obliques|abs|rotate|1|1||||
lowchop|Low-to-high cable chop|core|cable|Pull from the hip up across your body.|obliques|abs,fdelt|rotate|1|1||reverse woodchop||
landrot|Landmine rotation|core|landmine|Bar at arm's length, arc it from hip to hip.|obliques|abs,fdelt|rotate|2|||landmine twist||
bandrot|Band rotation|core|band|Band at chest height, turn away, arms long.|obliques|abs|rotate|1|1||||
bandpallof|Band Pallof press|core|band|Side-on to the band, press out, do not turn.|obliques|abs|hold|1|1||||
halfkpallof|Half-kneeling Pallof press|core|cable|Inside knee down, press out, hips square.|obliques|abs,glutes|hold|1|1||||
sidebend|Dumbbell side bend|core|db|One dumbbell, bend to that side, stand tall.|obliques||iso|1|1||||
windmill|Kettlebell windmill|core|kb|Bell overhead, hinge to the side, eyes on the bell.|obliques|fdelt,hams|rotate|3|1||||
tgu|Turkish get-up|core|kb|Bell locked out, stand up from the floor in steps, reverse.|abs|fdelt,glutes|carry|3|1||get up||
medtwist|Medicine ball twist|core|medball|Seated, lean back, touch the ball each side.|obliques|abs|rotate|1|||||
medsitup|Medicine ball sit-up throw|core|medball|Sit up and throw to a wall or partner, catch, lower.|abs|hipflex|throw|2|||||
frontcarry|Front rack carry|core|kb|Bells racked at the chest, tall, walk.|abs|upback,fdelt|carry|2||d|||
zerchercarry|Zercher carry|core|bb|Bar in the crook of your elbows, walk tall.|abs|upback,biceps|carry|3||d|||
trapcarry|Trap bar carry|core|trap|Stand tall in the bar, short quick steps.|forearms|traps,abs|carry|2||d|||
sandcarry|Sandbag carry|core|other|Hug the bag to your chest, walk.|abs|upback,biceps|carry|2||d|bear hug carry||
yoke|Sandbag shoulder carry|core|other|Bag on one shoulder, stay tall, walk.|obliques|abs,traps|carry|2|1|d|||
crawlback|Reverse bear crawl|core|bw|Knees just off the floor, crawl backwards.|abs|fdelt,quads|carry|2||d|||
hollowrock|Hollow rock|core|bw|Hold the hollow shape, rock without losing it.|abs|hipflex|hold|3||br||hollow|
archhold|Arch hold|core|bw|Face down, lift arms and legs, squeeze.|lowback|glutes|hold|1||t|||
revplank|Reverse plank|core|bw|Hands behind you, hips up, body straight.|glutes|hams,rdelt|hold|2||t|||
kbsnatch2|Dumbbell snatch|power|db|From the floor to overhead in one pull, punch up.|glutes|fdelt,hams,traps|hinge|2|1||||
dbclean|Dumbbell clean|power|db|Jump the dumbbells to your shoulders, elbows through.|glutes|traps,hams|hinge|2|||||
hangclean|Hang power clean|power|bb|From above the knee, jump and catch on the shoulders.|glutes|traps,quads|hinge|3|||hang clean||powerclean
cleanpull|Clean pull|power|bb|Push the floor, extend tall, shrug, arms stay long.|glutes|traps,hams|hinge|2|||||
hipull|High pull|power|bb|Jump, shrug and pull the elbows high.|traps|glutes,sdelt|hinge|3|||||
snatch|Power snatch|power|bb|Wide grip, jump and punch the bar overhead.|glutes|fdelt,traps,quads|hinge|3|||||
cleanjerk|Clean and jerk|power|bb|Clean to the shoulders, dip and drive overhead.|glutes|quads,fdelt,traps|hinge|3|||||
thruster|Thruster|power|bb|Front squat straight into a press overhead.|quads|fdelt,glutes,triceps|squat|2|||||
dbthruster|Dumbbell thruster|power|db|Squat with dumbbells on your shoulders, drive them overhead.|quads|fdelt,glutes|squat|2|||||
kbthruster|Kettlebell thruster|power|kb|Bells racked, squat and drive overhead.|quads|fdelt,glutes|squat|2|||||
pushjerk|Push jerk|power|bb|Dip, drive, drop under the bar and lock out.|fdelt|triceps,quads|pushv|3||||pushpress|
kbswingus|American kettlebell swing|power|kb|Swing the bell all the way overhead.|glutes|hams,fdelt|hinge|3||||kbswing|
kbswing1|Single-arm kettlebell swing|power|kb|One hand, hips snap, shoulders stay square.|glutes|hams,obliques|hinge|2|1|||kbswing|
dbswing|Dumbbell swing|power|db|Hold one end, hike it back, snap the hips.|glutes|hams|hinge|1|||||
kbcleanpress|Kettlebell clean and press|power|kb|Clean to the rack, press overhead, reverse.|fdelt|glutes,triceps|pushv|2|1||||
kbhighpull|Kettlebell high pull|power|kb|Swing, then pull the elbow high and back.|traps|glutes,rdelt|hinge|2|1||||
depthjump|Depth jump|power|bw|Step off a box, land and jump straight up.|quads|glutes,calves|jump|3||br|||
tuckjump|Tuck jump|power|bw|Jump and pull the knees to your chest, land soft.|quads|calves,abs|jump|2||br||jumpsq|
slboxjump|Single-leg box jump|power|bw|Jump from one leg, land on both.|quads|glutes,calves|jump|3|1|br||boxjump|
seatboxjump|Seated box jump|power|bw|Start sitting, jump onto the box with no rock back.|quads|glutes|jump|2||br|||
bound|Bounding|power|bw|Long running strides, drive the knee, stay in the air.|glutes|hams,calves|jump|3||d|||
slhop|Single-leg forward hops|power|bw|Hop forward on one leg, stick each landing.|calves|quads,glutes|jump|2|1|br|||
latjump|Lateral box jump|power|bw|Side-on to the box, jump up, land soft.|glutes|quads|jump|2||br|||
medchest|Medicine ball chest pass|power|medball|Step and throw from the chest as hard as you can.|chest|triceps,fdelt|throw|1|||||
medoh|Overhead medicine ball throw|power|medball|From overhead, step and throw forward.|lats|abs,triceps|throw|1|||||
medback|Backward medicine ball toss|power|medball|Swing between your legs, throw up and back.|glutes|hams,lowback|throw|2|||||
medscoop|Medicine ball scoop toss|power|medball|Side-on, scoop from the hip and throw.|obliques|glutes|throw|2|1||||
slamside|Rotational ball slam|power|medball|Lift over one shoulder, slam beside the opposite foot.|obliques|abs,lats|throw|2|1||||
sprint|Sprint|cond|bw|Drive the knees, relax your face, full effort.|hams|glutes,quads,calves|cardio|2||d|sprints||
hillsprint|Hill sprint|cond|bw|Lean into the hill, short steps, walk back down.|glutes|hams,quads,calves|cardio|2||d|||
tempo|Tempo run|cond|bw|Comfortably hard, a pace you could hold for an hour.|full|calves,quads|cardio|2||d|||
easyrun|Easy run|cond|bw|A pace you could chat at, relaxed shoulders.|full|calves,quads|cardio|1||d|jog||
treadmill|Treadmill run|cond|machine|Stay in the middle of the belt, light steps.|full|calves,quads|cardio|1||d|||
strides|Strides|cond|bw|Build to fast over 80 metres, relaxed, walk back.|full|hams,calves|cardio|1||d|||
fartlek|Fartlek run|cond|bw|Mix fast and easy stretches by feel.|full|calves,quads|cardio|2||d|||
cycle|Outdoor cycle|cond|other|Steady effort, spin a light gear on the hills.|full|quads,glutes|cardio|1||d|bike ride,cycling||
spin|Spin bike|cond|machine|Set the resistance, smooth circles, relaxed grip.|full|quads,glutes|cardio|1||t|spinning||
bikesprint|Bike sprints|cond|machine|Full effort, then easy pedalling until ready.|quads|glutes,hams|cardio|2||t|||
rowsprint|Rowing sprints|cond|machine|Legs, then body, then arms, hard for a short burst.|full|upback,quads|cardio|2||d|||
skisprint|SkiErg sprints|cond|machine|Hinge and pull hard, stand tall between strokes.|full|lats,abs|cardio|2||d|||
versaclimb|Climber machine|cond|machine|Short quick steps, opposite arm and leg.|full|quads,lats|cardio|2||t|versaclimber||
hike|Hike|cond|bw|Steady on the climbs, short steps coming down.|full|glutes,calves|cardio|1||d|hill walk||
ruck|Loaded walk|cond|other|Pack snug and high, walk tall.|full|traps,calves|cardio|1||d|rucking||
stairs|Stair climbs|cond|bw|Whole foot on each step, walk back down.|glutes|quads,calves|cardio|1||t|||
jacks|Jumping jacks|cond|bw|Arms and legs out together, land softly.|full|calves,sdelt|cardio|1||t|star jumps||
highknees|High knees|cond|bw|Run on the spot, knees to hip height.|hipflex|calves,abs|cardio|1||t|||
buttkick|Butt kicks|cond|bw|Run on the spot, heels to your glutes.|hams|calves|cardio|1||t|||
squatthrust|Squat thrust|cond|bw|Hands down, jump back to a plank, jump in, stand.|full||cardio|1||br|||burpee
sprawl|Sprawl|cond|bw|Hips to the floor, snap back up to your feet.|full||cardio|2||br|||
dbburpee|Dumbbell burpee|cond|db|Burpee on dumbbells, stand up with them.|full||cardio|3||br||burpee|
devils|Devil press|cond|db|Burpee on dumbbells, swing them overhead in one move.|full|fdelt,glutes|cardio|3||br|||
manmaker|Man maker|cond|db|Push-up, row each side, clean and press.|full|chest,upback,fdelt|cardio|3||br|||
boxstep|Box step-over|cond|db|Step up and over the box, down the other side.|quads|glutes|cardio|1||br|||
boxover|Burpee box jump-over|cond|bw|Burpee, jump onto and over the box.|full||cardio|3||br|||
dubs|Double-unders|cond|other|Jump a little higher, rope passes twice.|calves|forearms,sdelt|cardio|3||br||jumprope|
shadow|Shadow boxing|cond|bw|Light on your feet, hands back to your chin.|full|fdelt,obliques|cardio|1||t|||
bag|Heavy bag rounds|cond|other|Wrap your hands, move, punch through the bag.|full|fdelt,obliques|cardio|2||t|boxing||
sledrow|Sled rope pull|cond|sled|Sit back, pull the rope hand over hand.|upback|lats,biceps,forearms|pullh|2||d|||
sleddrag|Backward sled drag|cond|sled|Face the sled, lean back, walk backwards.|quads|calves|carry|1||d|reverse sled drag||
tyreflip|Tyre flip|cond|other|Chest into the tyre, drive up and through, flip.|glutes|quads,chest,upback|hinge|3||br|||
farmerhandles|Trap bar farmer carry|cond|trap|Pick the bar up, walk fast, tall.|forearms|traps,abs|carry|2||d|||
laps|Pool lengths, easy|cond|other|Long strokes, breathe to both sides.|full|lats|cardio|1||d|||
aquajog|Aqua jogging|cond|other|Run upright in deep water, quick arms.|full||cardio|1||t|||
circuit|Bodyweight circuit|cond|bw|Move from one exercise to the next with little rest.|full||cardio|1||t|||
emom|Row and burpee intervals|cond|machine|Row hard, off for burpees, back on.|full||cardio|3||t|||
amrap|Step-ups, steady|cond|bw|A low step, even pace, swap the lead leg.|full|quads,glutes|cardio|1||t|||
bandtke|Band hamstring curl|rehab|band|Lie face down, band on the ankle, curl against it.|hams||iso|1|1||||
isoquad|Isometric leg extension hold|rehab|machine|Hold the pad still at a comfortable angle.|quads||hold|1||t|||
wallsitsl|Single-leg wall sit|rehab|bw|Wall sit, lift one foot, hold.|quads|glutes|hold|3|1|t||wallsit|
sidestep|Lateral step-down|rehab|bw|Side-on to a low step, lower the outside heel to the floor.|quads|glutes|lunge|1|1|br|||
hipflexlift|Seated hip flexor lift|rehab|bw|Sit tall, lift one knee off the bench, hold.|hipflex||hold|1|1|br|||
shortfoot|Short foot|rehab|bw|Draw the ball of the foot towards the heel, toes relaxed.|shins|calves|hold|1|1|t|foot doming||
toeyoga|Toe lifts|rehab|bw|Lift the big toe alone, then the others.|shins||iso|1||br|||
towelcurl|Towel toe curl|rehab|other|Scrunch a towel towards you with your toes.|shins|calves|iso|1|1|br|||
bandinv|Band ankle inversion|rehab|band|Band round the forefoot, turn the sole inward.|shins|calves|iso|1|1||||
banddf|Band ankle dorsiflexion|rehab|band|Band over the foot, pull the toes towards you.|shins||iso|1|1||||
starbal|Star balance reach|rehab|bw|Stand on one leg, reach the other foot to points round you.|glutes|quads,calves|hold|2|1|br|y balance||balance
seatcalfiso|Seated isometric calf hold|rehab|machine|Rise to the top, hold still.|calves||hold|1||t|||
bandshrug|Band scapular retraction|rehab|band|Arms long, squeeze the shoulder blades, release.|upback|traps|iso|1|||||
proneY|Prone Y raise|rehab|bw|Face down, thumbs up, lift the arms into a Y.|traps|upback,rdelt|iso|1||br|||
proneT|Prone T raise|rehab|bw|Face down, arms out to the sides, lift.|rdelt|upback|iso|1||br|||
serratus|Serratus wall slide|rehab|other|Forearms on a roller on the wall, slide up and reach.|upback|fdelt|iso|1||br|||
sleeper|Sleeper stretch|mobility|bw|On your side, elbow at 90 degrees, ease the hand down.|cuff||mob|1|1|t|||
isoshoulder|Isometric shoulder flexion hold|rehab|bw|Press the fist into a wall in front of you, hold.|fdelt||hold|1|1|t|||
isobiceps|Isometric biceps hold|rehab|db|Hold the dumbbell at 90 degrees, still.|biceps||hold|1|1|t|||
neckiso|Isometric neck hold|rehab|bw|Press your head gently into your hand, no movement.|neck||hold|1||t|||
chintuck|Chin tuck|rehab|bw|Draw the chin straight back, long neck.|neck||iso|1||br|||
glutemedw|Standing band hip abduction|rehab|band|Band round the ankles, lift one leg out, stand tall.|glutes||iso|1|1||||
bridgemarch|Glute bridge march|rehab|bw|Hold the bridge, lift one foot then the other.|glutes|hams,abs|hold|2||br||glutebr|
mcgillcurl|Curl-up|rehab|bw|One knee bent, hands under your back, lift head and shoulders.|abs||hold|1||br|mcgill curl-up||
birddogband|Band bird dog|rehab|band|Band from hand to opposite foot, reach long.|lowback|glutes,abs|hold|2|1|br||birddog|
proneext|Prone hip extension|rehab|bw|Face down, lift one straight leg a little, hips down.|glutes|hams|iso|1|1|br|||
hipcar|Hip circles|mobility|bw|On all fours, draw the biggest slow circle with one knee.|glutes|hipflex|mob|1|1|br|hip cars||
shouldercar|Shoulder circles|mobility|bw|Arm long, draw the biggest slow circle without leaning.|cuff|fdelt|mob|1|1|br|shoulder cars||
ankcirc|Ankle circles|mobility|bw|Slow full circles each way.|shins|calves|mob|1|1|br|||
legswing|Leg swings|mobility|bw|Hold a support, swing one leg front to back.|hipflex|hams|mob|1|1|br|||
latswing|Side leg swings|mobility|bw|Hold a support, swing one leg across and out.|adductors|glutes|mob|1|1|br|||
armcirc|Arm circles|mobility|bw|Small to large circles, both directions.|fdelt|cuff|mob|1||br|||
inchworm|Inchworm|mobility|bw|Walk the hands out to a plank, walk the feet in.|hams|abs,fdelt|mob|1||br|||
scorpion|Scorpion stretch|mobility|bw|Face down, reach one heel to the opposite hand.|hipflex|lowback|mob|2|1|br|||
frog|Frog stretch|mobility|bw|Knees wide, sit the hips back, breathe.|adductors||mob|1||t|||
butterfly|Butterfly stretch|mobility|bw|Soles together, sit tall, knees ease down.|adductors||mob|1||t|||
deepsq|Deep squat hold|mobility|bw|Sit in the bottom of a squat, heels down, chest up.|adductors|calves,glutes|mob|1||t|squat sit||
lizard|Lizard stretch|mobility|bw|Deep lunge, both hands inside the front foot.|hipflex|adductors|mob|1|1|t|||
standquad|Standing quad stretch|mobility|bw|Heel to your glutes, knees together, stand tall.|quads|hipflex|mob|1|1|t|||
standham|Standing hamstring stretch|mobility|bw|Heel out in front, hinge with a flat back.|hams||mob|1|1|t|||
seatfold|Seated forward fold|mobility|bw|Legs out, hinge from the hips, long spine.|hams|lowback|mob|1||t|||
itband|Standing side stretch|mobility|bw|Cross one foot behind, reach overhead and lean away.|obliques|lats|mob|1|1|t|||
latstretch|Lat stretch|mobility|bw|Hold a post, sit the hips back, arm long.|lats||mob|1|1|t|||
tricepstr|Triceps stretch|mobility|bw|Elbow by your ear, ease it back with the other hand.|triceps||mob|1|1|t|||
bicepstr|Biceps wall stretch|mobility|bw|Palm on a wall behind you, turn away gently.|biceps|chest|mob|1|1|t|||
wristext2|Wrist extensor stretch|mobility|bw|Arm out, palm down, ease the hand towards you.|forearms||mob|1|1|t|||
cobra|Cobra|mobility|bw|Hands under shoulders, lift the chest, hips down.|abs|lowback|mob|1||t|||
supinetwist|Lying spinal twist|mobility|bw|Knees to one side, shoulders stay down.|lowback|obliques|mob|1|1|t|||
jefferson2|Standing roll-down|mobility|bw|Roll down from the head one segment at a time, roll up.|lowback|hams|mob|1||br|||
tspineext|Bench thoracic extension|mobility|other|Elbows on a bench, sit back, drop the chest.|upback|lats|mob|1||t|prayer stretch||
quadrot|Quadruped thoracic rotation|mobility|bw|Hand behind your head, turn the elbow to the ceiling.|upback||mob|1|1|br|||
wallangel|Wall angel|mobility|bw|Back against a wall, slide the arms up and down touching it.|upback|cuff|mob|1||br|||
shoulderdis|Band shoulder dislocate|mobility|band|Wide grip, take the band overhead and behind, arms long.|cuff|chest,fdelt|mob|2||br|pass-through||
foamlat|Foam roll lats|mobility|other|On your side, roller under the armpit, small rolls.|lats||mob|1|1|t|||
foamglute|Foam roll glutes|mobility|other|Sit on the roller, cross one ankle, lean into that side.|glutes||mob|1|1|t|||
foamham|Foam roll hamstrings|mobility|other|Roller under the thigh, hands behind, roll slowly.|hams||mob|1||t|||
foamit|Foam roll outer thigh|mobility|other|On your side, roller under the outer thigh, slow passes.|quads||mob|1|1|t|||
foamadd|Foam roll adductors|mobility|other|Face down, knee out, roller under the inner thigh.|adductors||mob|1|1|t|||
ballfoot|Ball roll under foot|mobility|other|Stand on a ball, roll from heel to toes.|shins||mob|1|1|t|||
ballpec|Ball release chest|mobility|other|Ball between the chest and a wall, small circles.|chest||mob|1|1|t|||
ballglute|Ball release glute|mobility|other|Ball under one glute, find a tender spot and breathe.|glutes||mob|1|1|t|||
breathing|Crocodile breathing|mobility|bw|Face down, breathe into your belly and lower back.|abs||mob|1||t|diaphragmatic breathing||
hang1|Single-arm hang|mobility|bw|Hang from one hand, shoulder active.|forearms|lats|hold|3|1|t||hang|
activehang|Active hang|mobility|bw|Hang, pull the shoulders down away from your ears.|lats|forearms,traps|hold|1||t|||
smithlp|Smith machine hack squat|legs|smith|Feet forward of the bar, lean back into it, sit deep.|quads|glutes|squat|1|||||
landsq|Landmine squat|legs|landmine|Hold the bar end at your chest, sit back and down.|quads|glutes,abs|squat|1|||||
landrdl|Landmine Romanian deadlift|legs|landmine|Straddle or stand side-on, hinge with the bar close.|hams|glutes|hinge|1|||||
landlunge|Landmine reverse lunge|legs|landmine|Bar at one shoulder, step back, drive up.|quads|glutes|lunge|1|1||||
landthr|Landmine thruster|power|landmine|Squat with the bar at your chest, drive it up.|quads|fdelt,glutes|squat|2|||||
trxsquat|Suspension squat|legs|trx|Hold the straps, sit back deep, use them as little as you can.|quads|glutes|squat|1||br|trx squat||bwsquat
trxlunge|Suspension lunge|legs|trx|Back foot in the strap, drop straight down.|quads|glutes|lunge|2|1|br|trx lunge||
trxham|Suspension hamstring curl|legs|trx|Heels in the straps, hips up, curl the heels in.|hams|glutes|iso|2||br|trx curl||
trxfly|Suspension chest fly|chest|trx|Lean forward, arms wide, hug back to the start.|chest|fdelt,abs|iso|2||br|trx fly||
trxface|Suspension face pull|shoulders|trx|Lean back, pull your hands to your ears, elbows high.|rdelt|upback|pullh|1||br|||
trxplank|Suspension plank|core|trx|Feet in the straps, forearms down, hold a line.|abs|fdelt|hold|2||t|||
trxfall|Suspension fallout|core|trx|Lean forward, arms reach overhead, pull back.|abs|lats|hold|3||br|||
kbdead1|Single-leg kettlebell deadlift|legs|kb|Bell in the opposite hand, hinge on one leg.|hams|glutes|hinge|2|1||||
kblunge|Kettlebell reverse lunge|legs|kb|Bell at your chest, step back, drive up.|quads|glutes|lunge|1|1||||
kbsplit|Kettlebell split squat|legs|kb|Bell at your chest, feet split, drop straight down.|quads|glutes|lunge|1|1||||
kbsuit|Kettlebell suitcase deadlift|legs|kb|Bell beside one foot, stand without leaning.|glutes|obliques,hams|hinge|1|1||||
kbfloor1|Single-arm kettlebell floor press|chest|kb|One bell, elbow at 45 degrees, press.|chest|triceps|pushh|1|1||||
kbrack|Kettlebell rack hold|core|kb|Bells racked, ribs down, stand tall and breathe.|abs|upback|hold|1||t|||
kbarm|Kettlebell arm bar|shoulders|kb|Bell locked out, roll onto your side, shoulder packed.|cuff|fdelt|hold|3|1|t|||
kbfig8|Kettlebell figure of eight|core|kb|Pass the bell between and round your legs.|obliques|forearms,glutes|rotate|1|||||
kbaround|Kettlebell around the world|core|kb|Pass the bell round your waist, hips still.|obliques|forearms|rotate|1|||||
kbseesaw|Kettlebell seesaw press|shoulders|kb|One bell goes up as the other comes down.|fdelt|triceps|pushv|2|||||
kbsnatchhalf|Kettlebell half snatch|power|kb|Snatch overhead, lower to the rack, then swing.|glutes|fdelt,hams|hinge|2|1|||kbsnatch|
plateraise|Plate overhead raise|shoulders|plate|Arms long, lift the plate from hips to overhead.|fdelt|traps|iso|1|||||
platehalo|Plate halo|shoulders|plate|Circle the plate close round your head.|fdelt|abs,upback|iso|1|||||
platecarry|Plate pinch carry|arms|plate|Pinch a plate in each hand, walk.|forearms|traps|carry|2||d|||
platetwist|Plate twist|core|plate|Seated, lean back, turn the plate side to side.|obliques|abs|rotate|1|||||
plategtg|Plate ground to overhead|power|plate|Hinge to the floor, stand and take the plate overhead.|glutes|fdelt,hams|hinge|1|||||
platelunge|Overhead plate lunge|legs|plate|Plate locked out overhead, lunge forward.|quads|glutes,fdelt,abs|lunge|2|1||||
medsq|Medicine ball squat|legs|medball|Ball at your chest, sit deep, stand.|quads|glutes|squat|1|||||
medlunge|Medicine ball lunge with twist|legs|medball|Lunge, turn the ball over the front knee.|quads|obliques,glutes|lunge|1|1||||
medpush|Medicine ball push-up|chest|medball|One or both hands on the ball, chest down, press.|chest|triceps,abs|pushh|2||br|||
medvup|Medicine ball V-up|core|medball|Reach the ball to your feet as they rise.|abs|hipflex|iso|3||br||vup|
medclean|Medicine ball clean|power|medball|Hinge, pull the ball up and catch it in a squat.|glutes|quads,traps|hinge|1|||||
sledsprint|Sled sprint|cond|sled|Light sled, lean, drive hard for a short distance.|quads|glutes,calves,hams|cardio|3||d|||
sledlat|Lateral sled drag|cond|sled|Side-on to the sled, cross-step and pull.|glutes|adductors|carry|2|1|d|||
sledpress|Sled low push|cond|sled|Hands on the low handles, back flat, drive.|quads|glutes,calves|carry|3||d||sledpush|`;
