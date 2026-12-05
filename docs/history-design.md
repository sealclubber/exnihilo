# History Simulation — Design

Dec 3, 2026 · this file is the maintained copy; revised Dec 5, 2026 after the H1 prototype (`sim-h1.md`)

## Summary

History is simulated forward on finished terrain, one year at a time, from year 0 to a year the player sets. It tracks places and groups, never individuals, and that one choice is what keeps old worlds fast.

- **Year 0.** Each culture founds one capital. A culture is a pack (a people) paired with one of the name bases that pack allows.
- **Each year.** Towns grow toward what their land can feed, crowded towns found new ones, towns claim the land around them, and then events happen.
- **Events are plug-ins.** War, secession, schism, coup and cult are each one module of the same shape. New kinds are added without redesign, which is how this design absorbs what we have not thought of yet.
- **Borders come from towns.** A state's land is the land its towns hold. Empires rise and fall from two opposed pressures: larger states win wars, and larger states are harder to hold together.
- **The result is briefs and a chronicle.** The town generator already takes a brief. AFMG's later steps fill in routes and town features around the towns history placed; that path is tested.

It is built in four versions, each usable on its own: settling, states, beliefs, people.

**Left out on purpose:** individual people and their deeds until the last version; goods, prices and trade; anything that needs a town's streets to exist while history runs.

## What the H1 prototype changed

Dec 5, 2026. The settling loop was run on AFMG 1.161 terrain before H1 was planned (`docs/prototypes/h1_settling.py`). Where this section and the text below disagree, this section is right.

- **A town's claim is a bounded local hinterland,** about two cells out, growing only slightly with population. As first written, a claim that grows with population and a capacity that is the claim meant no town ever filled up: 25 towns of a million people each after 800 years. With a bounded claim towns fill, send settlers, and a state is the union of its towns' land.
- **Strife is in H1, not H2.** Each year a state has a chance of strife that rises with its number of towns and its people's rate. The towns of one region lose 15% to 35% of their people and found nothing for 20 years. Without it the fastest-growing people holds about 80% of a mixed world. A flat yearly loss was tried and does not help: it is only a lower growth rate.
- **Growth rates are close together.** Orc 1.4%, human 1.0%, dwarf and gnome 0.8%, elf and drow 0.6% a year, with strife 0.075, 0.030, 0.015 and 0.006. At the first table's rates (2.5% down to 0.15%) elves barely founded a second town in a thousand years. The ages in that table stand; only the growth column is replaced.
- **Capitals start at half their land's capacity,** and settlers are a quarter of the parent town. Starting small, nothing happened for four centuries.
- **A frontier is left on purpose.** With these numbers about 80% of a continents map is claimed at year 1,000. Strife is the dial.
- **A people is a species of the pack in H1.** The server loads one pack. Separate packs per people come later.
- **History's states are handed to AFMG as fixed, and it works.** After AFMG's state step, each cell's and each town's state is set to history's and AFMG's later steps read that. This settles the "to test" item at the end of this document, for one state per culture.
- **The year's length as a world setting is not in H1.**

## What history tracks

Five kinds of thing, each a small record of numbers and references. Nothing else exists while history runs.

| Thing | What it holds | Rough count |
| --- | --- | --- |
| Cell | The terrain's refined cells: height, biome, river, habitability, who claims it | 4,600 at 10,000 points; about ten times that at 100,000 |
| Town | Cell, founding year, population, state, shares of culture and of religion, condition (standing, sacked, ruined) | Hundreds to a few thousand |
| State | Capital, member towns, founding year, stability | Tens |
| Culture | Pack, name base, home cell | Tens |
| Religion | Origin town and year, parent religion if it split from one | Tens |

**A town is numbers.** It has no streets, households or residents until the player walks in after history has stopped. The town generator runs then, from the brief history left.

**No individuals.** Dwarf Fortress worlds grow slow with age because every historical figure, artifact and relationship is simulated and each produces more events. Here the work in a year depends on the number of towns and cells, which levels off as the map fills, so year 2,000 costs about what year 200 does. Rulers and dynasties arrive in the last version, generated from the chronicle afterwards; they do not drive it.

**History is stepped, and that is allowed.** The project's rule that nothing is stepped is about residents and the avatar: where someone is must follow from the time alone. History is the opposite kind of thing, a simulation where each year depends on the last. It runs once, when a world is made, and its result is stored.

## Year 0: packs, cultures, capitals

**Packs are chosen when the world is made.** A pack is a people and their setting: the medieval human pack today, others for other races later. The new-world form gains a list of packs to include and how many cultures each gets.

**A culture is a pack paired with a name base.** Revised Dec 3, 2026. Each pack lists the name bases it allows, and each pairing is a culture. The human pack is paired with broadly historical western European bases: English, Gothic, Roman and Human Generic. A world can hold several cultures with the same pairing; they are told apart by their own names and by the borders of the countries they found.

A culture's own name, and the names of its towns, its state and the rivers and features in its land, are generated from its name base. That gives names that are random but believable for the people, which is the aim.

**Name bases come from AFMG 1.160 and later.** Version 1.160 rebuilt them: 76 bases, one file each, with real-world languages (English, Gothic, Roman, Nordic, Welsh and many more) and fantasy ones (Dwarven, Orc, Goblin, Halfling, Gnome, Giant, Quenya, Sindarin, Dark Elven). Each carries its own rules for length and joining words. Lifting them means moving the pinned AFMG commit forward; see the section on rebasing.

This also replaces today's arrangement, where the pack looks up a culture's species by the culture's name. A culture now carries its pack, so it can be renamed freely.

**Where the next town goes: one scoring rule, no culture types.** Revised Dec 3, 2026. AFMG's seven culture types (nomadic, highland, naval and so on) are dropped. They exist in AFMG to decide where each culture spreads; here one rule does that for everyone, with weights the pack sets.

When a town sends settlers, every unclaimed cell within reach gets a score, and the best one is settled. The score has two parts:

- **How good the site is.** Open land scores by its temperature and habitability. A river raises the score a lot. Mountains lower it.
- **How hard it is to get to.** The summed cost of crossing the cells between, from the parent town. Glacier costs 5,000 a cell. Open sea is costly too, with one exception below.

The weights, as a starting set. They are pack data, set per people:

| Weight | Effect | Starting value for humans |
| --- | --- | --- |
| Open land | The base score, from temperature and habitability | Normal |
| River | Multiplies a site's score | High |
| Coast | Multiplies a site's score | Somewhat raised |
| Mountain | Multiplies a site's score | Low |
| Crossing land | Cost per cell, by terrain | Low on open land, higher in hills and forest |
| Crossing sea | Cost per cell of water | Very high, falling under pressure |
| Glacier | Cost per cell | 5,000 |

**Pressure opens the sea.** A state keeps a count of the years in which its towns wanted to found a new one and found no land within reach. Each such year lowers that state's cost of crossing water. A people hemmed in on an island or a peninsula therefore sits for a while, then crosses. This is also the answer to whether island empires exist: they do, when a state has been boxed in long enough.

**Peoples differ through the weights.** Because the weights are per pack, a dwarven pack can score mountains high and open plains low, and an orc pack can ignore rivers. That gives back what culture types offered, different peoples settling different land, without a type to choose. A plain farming culture needs nothing special: it is the human default.

**The same score serves war and politics.** A cell's site score is what the land is worth, and a town's worth is its population and the land it holds. From H2 on, war reads those numbers to decide what is worth taking, and free cities are defined by them.

**Where capitals go.** Each culture's capital is placed on the best-scoring cell for its people, spaced apart from the capitals already placed.

**Land that cannot be settled.** Habitability 0 is never settled. Glacier has a crossing cost of 5,000, which makes it a wall in practice. Both are pack numbers.

## One year

Every year runs the same four phases in the same order. Each phase draws its randomness from a stream of its own, named by the seed, the year and the phase, so a world's history is the same every time it is made.

1. **Grow.** Each town's population moves toward its capacity: what the land it holds can feed.
   - Capacity is the worth of the land it holds, scaled by how densely its people live.
   - The yearly growth rate is one number per people, in the pack. It stands in for gestation, lifespan and everything between; none of those is modelled on its own.
   - Growth slows as a town nears capacity, so no town grows without limit.
2. **Found.** A town near its capacity sends settlers out.
   - They take the best-scoring unclaimed cell within reach, by the scoring rule in the section above.
   - The new town belongs to its parent's state and starts with its parent's culture and religion.
   - A state that finds no land within reach builds up pressure, which makes crossing water cheaper for it year by year.
3. **Claim.** Each town holds the cells it can reach within a cost that rises with its population. A cell two towns could hold goes to the nearer by cost. A state's territory is the union of its towns' cells, so a border moves when a town grows, is founded, changes hands or falls.
4. **Events.** Each kind of event is checked in a fixed order: can it happen here this year, and does it? The next section covers these.

**When the map fills.** Founding stops on its own when no reachable land is unclaimed. From then on, states grow only at each other's expense, which is when the second version's events take over as the main source of change. "Most land is taken" is therefore something the run reaches, not something it aims at; the preview reports the share claimed.

## Events as plug-ins

Every kind of event has the same four parts. That sameness is the design's answer to the long list of things history could contain: none of them needs to be designed now, and adding one later touches nothing else.

| Part | What it is |
| --- | --- |
| Condition | When it can happen at all: two states share a border, a religion spans more than one state, a town is far from its capital |
| Chance | How likely in a year, from pack numbers and the state of the things involved |
| Effect | What it changes: a town's state, population or condition; a state's members; a religion's parent |
| Record | What it writes to the chronicle: year, kind, who and where, in structured fields |

**The kinds planned, and the version each arrives in.**

| Event | What happens | Version |
| --- | --- | --- |
| War | Two bordering states fight over some years. Border towns change hands, the weaker and nearer first | H2 |
| Sack and ruin | A town taken in war may lose much of its population, or all of it; a ruined town stays on the map with its year | H2 |
| Secession | Towns far from their capital, or of another culture or faith, break away as a new state | H2 |
| Coup | A state's capital moves or its stability resets; its borders stay | H2 |
| Collapse and absorption | A state that loses its capital or falls below a size is divided among neighbours or dissolves into single towns | H2 |
| Conversion | A religion spreads to a neighbouring town, faster under the same ruler | H3 |
| Schism | A religion spread across states or cultures splits; the new one has it as parent | H3 |
| Cult | A small local religion appears in one town and usually dies out | H3 |
| Assimilation | A town's culture drifts toward its ruler's, a little each year | H3 |
| Plague, famine | A region's populations drop | Later |
| Migration | A culture moves as a body to new land | Later |

**Empires rise and fall without an event of their own.** Two pressures do it. Strength in war grows with a state's population, so large states take towns from small ones. Stability falls with size, with distance from the capital and with mixed culture and faith, so large states shed towns through secession. The balance of those two is the main thing to tune.

**Mixed towns.** A town holds shares of culture and of religion, not one of each. That is what lets assimilation and conversion be gradual, lets a conquered town stay foreign for generations, and gives secession something to read.

**Free cities.** Decided Dec 3, 2026: a town belongs to a state unless something specific keeps it out of all of them. A town with no state is rare and always has a stated reason. The three kinds in mind:

- a trade hub backed by several companies, with a standing force paid for by its backers;
- a city of outlaws and cutthroats that no state wants;
- a place holding a fragile resource it would destroy sooner than hand over.

One mechanism covers all three and any added later. War already has to weigh two numbers for a town: what it is worth to a conqueror, and what it costs to take. A free city is a town where the cost outweighs the worth for every neighbour, and stays that way. The trade hub is costly to take, the outlaw city is worth nothing, and the hostage resource is worth nothing once taken.

So a free city is made by an event, in H2 or later. The event's condition is the situation (a rich port between three states; marginal land after a collapse), its effect is to take the town out of its state and set those two numbers, and its record names the kind. The kinds, their conditions and their numbers are pack data. In H1 there are no free cities: every town belongs to the state of the capital it descends from.

## What comes out

When the run reaches its year, history hands over the state of the world and the record of how it got there.

**Towns, as briefs.** The town generator's only world input is a settlement brief, and that does not change. History supplies the fields it decided; AFMG's later steps supply the rest for now.

| Brief field | Supplied by |
| --- | --- |
| Place, population, founding year | History |
| State, and whether it is the capital | History |
| Culture and religion (the largest share of each) | History |
| Walls, citadel | History from H2 on: a town that was besieged or sits on a contested border has them. AFMG's step before that |
| Temple | History from H3 on: a religion's origin and its larger seats. AFMG's step before that |
| Port, plaza, size group | AFMG's later steps |
| Routes, and where each exit leads | AFMG's routes step, run on history's towns |
| Provinces, specialty tags | AFMG's later steps, until replaced or dropped |
| River, coast, climate | The terrain |

**The handover to AFMG is tested.** Opus placed 104 towns by hand on generated terrain and ran AFMG's remaining steps: all 104 were kept unchanged, states grew from the capitals given, and every town ended on a route (`FINDINGS-7B.md`). Three conditions came out of it: capitals must be numbered first, each town must have the fields AFMG's own step would give it, and a town is locked so that AFMG leaves its population and features alone.

**States are the exception.** AFMG grows states outward from capitals in one pass. From H2 on, states are an outcome of history, so their territories are handed to AFMG as fixed, or AFMG's state step is skipped. Which one needs a small test before H2 is planned.

**The chronicle.** A list of dated events in structured form: year, kind, the towns, states, cultures and religions involved, and the numbers that changed. It is the pillar "history leaves traces" made concrete, and later phases read it: household and personal histories are generated from it, and conversations cite it.

**Ruins.** A ruined town stays in the world as a record with the year it fell and who held it. The world map marks it. Drawing a ruined or half-ruined town at street level is town-generator work for later; the brief only needs a condition field for it to act on.

## Speed, storage and the run-to year

**Speed.** Nothing here has been measured; these are expectations from the size of the state. A year touches each town once and each border cell a few times. For a 10,000-point world that is a few thousand small operations, so a year should take on the order of a millisecond and two thousand years a few seconds. The claim phase is the one to watch on 100,000-point worlds, and the first version measures it before anything is built on top.

**The run-to year.** The player sets the year before the run, as in Dwarf Fortress. The form offers presets (a young world, an old one) and a number. The preview shows what the run reached: land claimed, towns, states, and the largest of each.

**The calendar.** Decided Dec 3, 2026: the length of the year is set when the world is made. The default is 364 days, the pack's present value, which is exactly 52 seven-day weeks. Month names and lengths can be added to the same setting later. History counts whole years; the day the player first enters is the first day of the year after the run-to year.

**Running further.** Because the whole state is saved at the end, a world can be run on to a later year without starting over. Whether the world keeps moving after the player enters it is then a choice per world, not a design question.

**Storage.** Three things are kept with the world:

- the final state, which the briefs are made from;
- the chronicle;
- a snapshot of the state every so many years (a pack number, 10 or 25 to start), for the time-lapse.

**The time-lapse.** A year slider on the world map that shows towns, borders, cultures or religions as they stood in that year. It is in the first version because tuning will be most of the work in this phase, and a rate cannot be tuned if its effect cannot be watched. It is also the first thing the player sees of a new world's history.

**Where it runs.** In the worker thread that already makes the terrain, after the terrain and before the draft is shown.

## Four versions

Each version is a phase with its own gameplan, and each leaves the app working and worth using.

| Version | Adds | What you can see | Done when |
| --- | --- | --- | --- |
| **H1 Settling** | Packs and cultures at world creation; capitals at year 0; grow, found, claim; the run-to year; the time-lapse; the handover to AFMG's later steps | The map filling with towns year by year, one state per culture | A world made with a run-to year opens with towns history placed, each of which the town generator accepts; the same seed gives the same history; 2,000 years on a 100,000-point world finishes in a time we are willing to wait |
| **H2 States** | The event framework; war, sack and ruin, secession, coup, collapse; states as an outcome | Borders shifting, towns changing hands, empires breaking up, ruins | Over a long run, states are created and destroyed, no state holds everything, and a town's chronicle lists who has held it |
| **H3 Beliefs** | Shares of culture and religion per town; conversion, schism, cult, assimilation | Faith and culture maps drifting apart from state borders | Religions outnumber the cultures they started from, some cultures have disappeared, and both maps differ from the political one |
| **H4 People** | Rulers and dynasties, generated from the chronicle; names on events | "Sacked by Aldric II" where there was "sacked by Karlen" | Every state has a line of rulers consistent with its coups, wars and collapses, and nothing in H1 to H3 runs slower for it |

**H1 is where AFMG's town placement is replaced by ours.** That is the first point at which a world's settlements are where they are for a reason the chronicle can state.

**Tuning is its own work.** Each version ends with a pass over several worlds at several ages, watching the time-lapse and adjusting pack numbers. Budget for it; the district work showed what happens when a design is called done before it has been looked at.

## Rebasing on AFMG 1.161

The name bases this design relies on arrived in AFMG 1.160.0 (Dec 2, 2026); the project is pinned to `2d95440`, version 1.159.0. Moving the pin is a phase of its own, 7C (`sim-7c.md`), done before H1. It was tried in a scratch copy on Dec 3, 2026 against the newest commit, `2f7c774` (version 1.161.0), and it is more than a copy.

- **What the new commit brings.** Thirty commits since the pin. The one that matters is "Semantic names" (Nov 30): the single name-base file is replaced by 76 files under `src/data/name-bases/`, with new modules under `src/model/society/names/`. 1.161 adds fixes to culture names and burgs on top.
- **What broke in the trial.** One import moved. The name bases are loaded with Vite's `import.meta.glob`, which our bundle stubs, so no base loaded until a build plugin supplied the list (`docs/prototypes/7c-build-name-bases.diff`). The export no longer has a top-level `nameBases` section, so our importer refuses new worlds until it reads the new shape.
- **Terrain barely moved; towns moved entirely.** With Lomia's options, all 4,605 heights are equal, 4 cells differ in biome and 138 in river, and 681 of 682 towns are in a different place. Lomia is therefore no longer reproduced from its seed. Its export stays as the imported reference world the town tests run on.
- **What history gets from it.** A culture carries its name base's ID (`english`, `gothic`, `human-generic`), which is what a pack will list. Exported states, provinces, rivers and features also gain a `meaning` field (pattern, tokens, origin base) that history may want later.

## The pack, the rules and what is open

**What a pack must supply.** History follows the project's rule that code holds no setting knowledge and no numbers.

| Pack data | Used for | Needed in |
| --- | --- | --- |
| The people: yearly growth rate, how densely they live | Grow | H1 |
| Settling weights: site scores, crossing costs by terrain, how fast pressure opens the sea | Found, claim | H1 |
| The name bases the pack allows, chosen from AFMG's set | Which cultures the pack can form; naming cultures, towns, states and rivers | H1 |
| How crowded a town must be to send settlers; how far a town's claim reaches for its size | Found, claim | H1 |
| Aggression, strength per head, stability and what erodes it | War, secession, coup | H2 |
| Chances of sack and ruin | War | H2 |
| Rates of conversion and assimilation; chances of schism and cult | Beliefs | H3 |

**Five peoples to start, as a reference.** Ages follow the usual high-fantasy conventions: orcs breed fast and die young, elves the reverse. They are written from those conventions, not taken from one rulebook, and the growth rates are starting guesses to be tuned on the time-lapse. Only the human pack exists today; its own file puts working age at 13 to 66 and the oldest resident at 92.

| People | Adult at | Old at | Lives to about | Yearly growth, to start |
| --- | --- | --- | --- | --- |
| Orc | 12 | 35 | 50 | 2.5% |
| Human | 16 | 60 | 80 | 1.0% |
| Dwarf | 40 | 250 | 350 | 0.4% |
| Gnome | 40 | 300 | 400 | 0.4% |
| Elf, drow | 100 | 550 | 750 | 0.15% |

In H1 only the growth rate and density are used. The ages matter later: lifespan lengthens reigns in H4 and can slow assimilation in H3, and each pack's household and working ages in the town generator have to match its people.

**Towns of several peoples.** Decided Dec 3, 2026: a town can hold more than one culture and more than one people. History already keeps shares per town. The brief will carry those shares, and the town generator will draw residents of each people in proportion. That is a change to the town generator, which today gives a town one species; it belongs with H3, when shares first differ from one town to the next.

**Project rules that change.**

- **"No economy" stays.** Capacity is how many people land can feed, a single number per cell. No goods, prices or trade are added.
- **"Nothing is stepped" is narrowed** to residents, outsiders and the avatar. History is stepped, once, at world creation.
- **"Nothing is stored but the world, the clock, the avatar and the edit log"** gains history's state, chronicle and snapshots, which are part of the world.
- **The world format must hold a world with no settlements,** for the moment between terrain and year 0.
- **A brief's culture carries its pack,** in place of the lookup by name.

**Open questions.**

- **The weights themselves.** The scoring rule is agreed; its numbers are not. They are set by watching the time-lapse in H1.
- **How fast pressure opens the sea.** Too fast and every coast is colonised at once; too slow and islands stay empty for the whole run. Also set in H1.
- **Density per people.** Whether elves live thinner on the land than humans, and orcs thicker, or all the same.

**Decided on Dec 3, 2026.**

- A culture is a pack paired with a name base the pack allows; names come from the base. Humans: English, Gothic, Roman, Human Generic.
- Several cultures may share a pairing.
- Name bases are lifted from AFMG 1.160 or later, which means moving the pinned commit (phase 7C pins 1.161).
- No culture types. One scoring rule decides where towns go, with weights per people.
- Crossing water gets cheaper for a state that has run out of land.
- Land and towns carry a worth, used for settling now and for war and politics from H2.
- No neutral towns, except free cities with a stated reason.
- Towns can hold several cultures and several peoples.
- Lifespans and growth follow high-fantasy convention; five peoples are tabled above.
- The year is a setting of the world, 364 days unless set otherwise.

**To test, not to decide.** How history's states are handed to AFMG's later steps. From H2 on, history says which state every town belongs to, but AFMG's own state step wants to work that out itself, and its route, province and religion steps read the result. Either AFMG is given our states as fixed, or its state step is skipped and we write the result in the shape the later steps expect. Which of those works without editing AFMG is a technical question for a short test before H2.
