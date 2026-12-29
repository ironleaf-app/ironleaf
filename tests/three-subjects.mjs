// One long note that began as one thing and became three, as people write them: half sentences, lists, a table, links.

export const PAINT = `Rang the painters twice before anyone picked up. Oskar says the undercoat has to dry a full day between coats, and longer if it rains, because the plaster on the north wall still holds damp from winter.

- scrape the flaking bits behind the piano
- [ ] borrow the long ladder from Greta
- drop sheets, at least nine of them
- masking tape for the skirting

Two colours on the shortlist. The cream looked yellow under the tubes, so I'd rather the pale grey, with white for the ceiling and the window frames. Oskar will do a square metre of each on the plaster so we can see them dry. Undercoat first, always, he was firm about it.

The ceiling is the slow part. He quoted $2,860 for walls and ceiling with two coats, brushes and rollers included, or $2,100 if we scrape it ourselves. Scraping is a miserable weekend but it saves the difference. Greta did hers and said the plaster came away in sheets the size of a dinner plate.

Painters can start on 12 January. They need the room empty and the heating off. Chairs go in the shed. The piano stays, wrapped, pushed to the middle. Oskar wants the keys the night before, and somewhere to wash the rollers that isn't the kitchen sink.

### Left over from last time

Half a tin of the old cream, skinned over. A roller with no handle. Nobody labelled the gloss, so test it on a scrap of skirting before it goes anywhere near the window frames. ^gloss

Ask whether the paint for the frames is oil or water. If it's oil the brushes need turps, and the smell hangs about for days. Undercoat on the frames too, thin, sanded between. The painters' last invoice was late and the total didn't match the quote, so get the quote in writing this time and staple it to the paint chart. Oskar's number is on the back of the chart, and the colour codes are on the lids. White on the ceiling, grey on the walls, gloss on the frames, that's the lot. Greta offered her steam cleaner for the rollers, and a spare trestle so nobody stands on the piano stool to reach the cornice. Cornice in white as well. The plasterer who patched the north wall thinks the damp comes from the gutter outside, not from below, so ask the painters to leave that corner until the gutter has been cleared and the plaster reads dry on Oskar's meter.`;

export const GARDEN = `Seedlings are up in the first two trays, nothing at all in the third. I think the mice had it. Hana moved the trays onto the bench and put wire round them.

Tomatoes, basil, silverbeet and a row of beans along the fence. The soil in the far bed is still clay a spade down, so compost goes in before anything is planted, four barrows at least, dug through and left for a fortnight. Hana's compost heap is nearly ready, and the stables will let us have manure if we bring sacks.

1. dig the clay bed
2. compost and manure through it
3. string line for the beans
4. seedlings out once the nights are warm

Watering is the real trouble. The tap by the fence drips and the hose doesn't reach the far bed. A second hose is $38, a drip line is about $95 and it can run off a timer while the school is shut. Without a timer somebody has to come in every evening in January, and last summer the beans were straw by Australia Day.

| Bed | What goes in | Sun |
| --- | --- | --- |
| Fence | beans, basil | morning |
| Middle | tomatoes | all day |
| Far | silverbeet | shade after two |

The children want to grow pumpkins. They sprawl, so they'd need the far bed to themselves, or to be trained along the fence with the beans. Hana says one pumpkin vine is plenty and three is a jungle. Seedlings for sale at the gate would pay for the drip line: basil in small pots, tomatoes tied to a stick.

Snails in the silverbeet again. Beer traps worked, crushed eggshell didn't. Nets over the seedlings until they have six leaves, because the blackbirds pull them out for fun. Label the rows this time, the labels last year washed off and we pulled out good basil thinking it was a weed. Mulch once the soil is warm, not before, or the clay stays cold until March. Harvest beans young or they go to string, and pinch the tomatoes out above the fourth truss. The worm farm wants a shadier spot and less orange peel. Ask at the nursery about seconds, they sold us bent tomatoes for a dollar each last spring and every one of them fruited. Basil hates the wind by the gate. Hana wants a bench where the children can sit and shell beans, under the plum tree if the roots allow, with the compost far enough off that nobody complains about flies.`;

export const BOAT = `The engine coughs at low revs and dies when it's put in reverse. Ravi thinks it's the fuel filter, I think it's the pump. We drained a cup of water out of the tank, which is a cup too many.

Things found on Sunday, tide out, boat on the hard:

* hull is sound, a few blisters near the keel
* propeller has a nick in one blade
* the anode is all but gone
* bilge pump runs but the float switch sticks

New anode before she goes back in, no argument. Ravi can weld the propeller blade or we get a second-hand one for $240. The filter is $19 and takes ten minutes, so change that first and run the engine on the mooring with the hatch open. If it still dies, pull the pump. The manual says forty hours between filters and I'd guess this one has done two hundred.

Antifoul goes on two days before the tide is high enough to float her, which is 21 January, or else we wait for the next springs. Ravi has half a drum of antifoul left in his boatshed. Blisters get ground out, filled and faired before any of that, and they need a dry week.

Mooring licence runs out at the end of February. The harbour office wants the hull number, a photo and proof of insurance, and they're shut from Christmas until the second week. The insurer asked for a survey if she's over twenty years old. She's twenty three. A surveyor is about $450 and would come while she's on the hard, so book it for the same week as the anode.

Sails are fine. The jib has a small tear by the clew that wants a patch, and the mainsail cover is more tape than canvas. New halyard, the old one is furry. Lifejackets need their gas bottles weighed. Flares out of date, the harbour office takes the old ones. The rudder is stiff until it's been worked a few times, grease the bearing while she's ashore. Ravi will row us out to the mooring, bring the dinghy pump, and somebody has to hold the tide table. The bilge float switch is $34 at the chandlery, and the hatch seal comes in a roll, so get the lot in one trip. Check the hull again once the blisters have been ground out, Ravi has seen a keel bolt hide behind one. If the engine still coughs after the filter and the pump, it's the injectors, and that is a job for the boatyard and a bill nobody wants before the licence.`;

export const three = (heads = ['The hall painters', 'School garden', 'Ravi’s boat']) => `# Bits and pieces\n\nStarted this as one list. It got away from me.\n\n${[PAINT, GARDEN, BOAT].map((t, i) => (heads ? `## ${heads[i]}\n\n${t}` : t)).join('\n\n')}\n`;
