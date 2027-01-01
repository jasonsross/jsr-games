# Motion library

What every character needs to do in Park 1, and which game event uses it. This is the plan; the finished models still use the older clip names (`Action`) until each motion is redone.

## How motions get made

1. Rough version of a motion, shown to you as a short video.
2. Into the playable prototype, where timing is adjusted.
3. Polish only what survives.

**Animated in Blender:** the body's own movement. **Done by code:** anything that depends on the moment, such as matching foot speed to movement, turning the head, leaning, knockback, and aiming the net.

Split long motions into parts (start, repeat, finish) so timing can change without reanimating.

## Park 1 library

| Who | Keep | Fix or redo | New |
|---|---|---|---|
| Monkey | Idle, Banana Toss. Rough versions done: Walk, Run | – | Caught, Celebrate |
| Penguin | Rough versions done: Idle, Walk, Run, Swim, Belly Slide | – | Caught, Celebrate |
| Elephant | Idle, Walk, Run, Charge | – | Waiting for Rescue, Caught, Celebrate |
| Keepers (one shared set) | Idle, Walk, Chase, Curious. Rough versions done: Net Swing, Hold Net Down, Slip, Lie Dizzy, Get Up, Stagger | – | Lost Sight, Beaten |
| Giraffe, Flamingo, Panda, Lion, Otter | Idle, Cheer | | |

**Notes**
- Monkey: walks on all fours, runs in a bounding gallop, stands upright when idle. Check the toss once those are done.
- Feet stay on the ground: `tools/plant-feet.mjs` does this on every rebuild.
- Legs keep up with the ground: the game plays Walk and Run at the speed the character is really moving (`src/entities/gait.ts`). If a walk or run is redone with a different stride, update its number there.
- Penguin: swims whenever it is in the pond.
- Keepers: hands have finger bones. Motions are worked out separately for each keeper's arms, so fingers close on the pole, palms stay in line with the forearms (about 20° of bend on average, under 40° at the quickest moments), and arms go around the body.
- Keepers: the net is part of the model, so it shows in the asset viewer. The game only opens it wider for bigger animals.
- Exhibit animals never leave their spots, so their Walk and Run are to be removed from the finished files.
- `Action` is to be replaced by the real names above.
- Later parks: Cheetah, Chameleon, and a sleeping motion for the Sleepy Gate Guard.

## Polish later

- Keepers: wrists bend about 40° for a moment in Net Swing and Slip; the left hand brushes the thigh when an animal breaks free; the chase pole crosses his face from some angles; the Curious finger lands just below the chin; fingertips are blocky; ponytails prop the head up in Lie Dizzy.
- Keepers: patrolling is faster than their walk was made for, so they take quick steps. A longer stride would look calmer.
- Elephant: Run is Meshy's, so its feet still slip a little.

## Reactions to game events

| Event | Motion |
|---|---|
| Keeper steps on a peel | Slip, Lie Dizzy, Get Up |
| Elephant hits a keeper | Knocked back (code) into the same fall |
| Keeper swings the net | Net Swing with a wind-up of about 0.3 s, so the player can dodge; a miss uses Stagger |
| Animal is caught | Keeper: Hold Net Down. Animal: Caught |
| Animal breaks out of the net | Keeper: Stagger |
| Keeper loses the player | Lost Sight, then back to patrol |
| Elephant is in the pen | Waiting for Rescue, then Celebrate when freed |
| Player gets the key | Active animal: Celebrate. Exhibit animals: Cheer |
| Player escapes the park | Squad: Celebrate. Exhibit animals: Cheer. Keepers: Beaten |
| Gate is locked | Animal shakes its head (code) |
