/**
 * Data model of the simulation ("sim") and the authoritative game rules.
 *
 * The sim is pure TypeScript: no DOM, no three.js, no timers, no Math.random().
 * `stepGame(state, inputs)` advances the round by exactly one tick (see config.ts)
 * and the same seed + the same inputs always produce the same round.
 * `GameState` is plain JSON-serialisable data.
 *
 * ───────────────────────────── RULES ─────────────────────────────
 *
 * GRID
 *  - The arena is a `cols × rows` grid. Cell (cx, cy): cx grows to the right,
 *    cy grows downwards (towards the camera). The outermost ring of cells is
 *    always Wall.
 *  - Positions of players and charges ("bombs") are in tile units; integer
 *    coordinates are cell centres. The cell an entity "is on" is
 *    (Math.round(x), Math.round(y)).
 *  - An entity at (x, y) OVERLAPS cell (cx, cy) when |x - cx| < 1 and |y - cy| < 1.
 *
 * TICK ORDER — one call to stepGame, while phase !== 'over':
 *   1. tick += 1; the event list is cleared; invulnerability timers tick down;
 *      zombie timers of the living players tick down (at 0 the player dies, see
 *      ZOMBIE PLAYERS), and so do the timers of the frozen ones (see Snowman).
 *   2. Players, in index order: movement, or the slide of one that has slipped
 *      on ice (see Ice), then charge placement (never while the player is a
 *      zombie). A frozen player does neither.
 *   3. Sliding charges advance; then enemies, in id order: a mummy shelters
 *      under its pyramid or comes out of it, an alien teleports away, a
 *      Pulcinella raises a crate, a vampire turns into mist; then each one, in id order, looks around and
 *      moves (a Pulcinella then smashes the pickup on its cell), or an aiming
 *      alien counts down and shoots, or an aiming snowman counts down and throws,
 *      or a mole digs itself in, or waits under its mound and comes out (see Mole),
 *      or a robot kicks a charge or fires a
 *      missile (see ENEMIES); then every living enemy that touches a player
 *      bites it (a zombie cures a zombie player instead, see ZOMBIE PLAYERS; a
 *      bat drains it, see Vampire's bat);
 *      then every soul a ghost touches comes back to life (see Souls).
 *   4. Pass-through bookkeeping (a player that no longer overlaps a charge
 *      loses the right to walk through it; one out of the circle of a robot's
 *      mine leaves its list, see Robot's mine).
 *   5. Flames, burning crates, the flame guard of split slimes and new bats, the
 *      power of mummies, aliens, vampires and moles, the reload of aliens, robots and snowmen, the
 *      time a ghost stays see-through, a vampire mist and a mole under the ground: timers tick down,
 *      expired ones are removed (a crate that finishes burning becomes Empty and
 *      reveals its loot). Acid puddles count down to their spread, slime
 *      puddles to the slime that rises out of them (see Puddles), holes to when they close.
 *   6. Charges: any charge standing on a flame has its timer clamped to
 *      SIM.chainTicks (a robot's mine only by a flame newer than itself,
 *      Pulcinella's firecracker never); then
 *      every timer ticks down, except the one of a mine no flame has set off,
 *      which goes off at once with an automaton in its circle; charges at 0
 *      (and those mines) explode in ascending id order; an explosion wipes the acid and goo on every cell it
 *      reaches (event puddleCleared): acid, goo, spikes, portals, souls, ice and holes. Then the
 *      missiles fly, in id order, and one that hits explodes (see Robot); then the
 *      snowballs, in id order, and one that hits bursts (see Snowman).
 *      (Flames created now are processed from the next tick,
 *      so a chained charge explodes exactly SIM.chainTicks ticks after the flame
 *      that reached it.)
 *   7. Blast damage: every living, non-invulnerable player standing on a flame
 *      cell loses the shield (if any) or dies; every enemy standing on a flame
 *      cell is hit (see ENEMIES: it dies and leaves a puddle, or a slime splits,
 *      or a vampire turns into a bat).
 *      Then acid: every living, non-invulnerable player who is not a zombie and
 *      stands on an acid cell loses the shield or becomes a zombie (see ZOMBIE
 *      PLAYERS). Then zombie players that touch each other are cured, and the
 *      others bite (not in the adventure). Then spikes: every living,
 *      non-invulnerable player standing on a spikes cell loses the shield or
 *      dies (cause 'spikes', killedBy null). Then portals: every living player
 *      on a portal cell is teleported (see ENEMIES). Then goo: every living player's
 *      `slowed` becomes "a slime puddle on its cell".
 *   8. Pickups: the keys of the players dead for long enough show up (see KEYS);
 *      then a living player standing on a pickup's cell collects it (a zombie
 *      player is cured, a key brings its player back to life).
 *   9. Sudden death (ring warnings / collapses).
 *  10. Round end bookkeeping.
 *  Once phase === 'over', stepGame does nothing and returns an empty list.
 *
 * MOVEMENT ("lane" movement)
 *  - A player always sits on a lane: at least one of x / y is an exact integer.
 *  - Per tick the player may travel `playerSpeed(p) / TICK_RATE` tiles in the
 *    direction of `input.move`. `facing` becomes that direction even when blocked.
 *  - Moving along an axis requires being aligned on the other axis. When not
 *    aligned (e.g. pressing Right while standing between two rows) the player
 *    first slides towards a row/column centre from which the wanted direction is
 *    open: the nearest one if the cell beside it is enterable, otherwise the
 *    other one if that is; when neither is, the player does not move. Distance
 *    left over after reaching the centre is spent in the wanted direction.
 *  - Advancing towards the next cell centre is only allowed if that cell is
 *    enterable for the player: inside the grid, grid value Empty (burning crates
 *    still block), and not occupied by a charge — unless the player is in that
 *    charge's `passThrough` list. A blocked player stops exactly on a cell centre.
 *  - If the primary direction produces no displacement at all and `input.alt`
 *    is set, the same procedure is tried with `alt` (and `facing` follows it if
 *    it moves). This lets "hold Right + Up" turn into the first opening.
 *  - Players never collide with each other.
 *
 * CHARGES ("bombs")
 *  - A living player with `input.bomb` and `activeBombs < maxBombs` places a
 *    charge on the cell they are on, if that cell is Empty and holds no charge.
 *    Timer = SIM.bombFuseTicks; range / pierce are copied from the player.
 *    The timer does not tick down on the tick of placement, so a charge placed
 *    during tick T explodes during tick T + SIM.bombFuseTicks (unless a flame
 *    reaches it first). Every living player overlapping that cell goes into
 *    `passThrough`.
 *  - Kick: a player with `kick`, standing exactly on a cell centre, whose move is
 *    blocked by a resting charge on the next cell (and who is not in its
 *    passThrough list; never a robot's mine; Pulcinella's firecracker as any charge) sends it sliding in that direction — provided the cell
 *    beyond is free for it. The player does not move on that tick.
 *  - A sliding charge moves SIM.bombSlideSpeed tiles/s. Each time it is on a cell
 *    centre it checks the next cell and stops (resting, snapped to the centre)
 *    when that cell is not Empty, holds another charge, or is overlapped by a
 *    living player. Pickups do not stop it.
 *  - Explosion of a charge on cell C with range R: the charge is removed, its
 *    owner gets the slot back, a flame appears on C and then, independently in
 *    each of the 4 directions, on up to R cells:
 *      · Wall or outside the grid → stop, no flame.
 *      · Crate, not burning yet → it starts burning (it stays solid for
 *        SIM.flameTicks, then becomes Empty and reveals its loot) and a flame is
 *        put on it. Crate that is already burning → nothing new happens on that
 *        cell (no new flame). In both cases the blast then stops — unless the
 *        charge has `pierce`, in which case it carries on through the crate.
 *      · A cell holding another charge → flame on that cell, then stop (the
 *        other charge chains, see tick order 6).
 *      · Empty / Pit → flame; any pickup lying there is destroyed; continue.
 *    A flame lasts SIM.flameTicks ticks; a newer flame on the same cell restarts
 *    the timer and takes over the ownership.
 *
 * DAMAGE
 *  - A living player whose cell holds a flame, with invulnTicks === 0:
 *      · with a shield → the shield is consumed and invulnTicks = SIM.shieldInvulnTicks;
 *      · otherwise → dies (cause 'blast', killedBy = owner of the flame). The
 *        killer's `kills` grows by one unless it is a self-kill.
 *
 * ENEMIES (custom maps only: `ArenaDef.enemies`)
 *  - Each placed enemy starts on the centre of its cell, heading Down. An enemy
 *    cell never receives a crate. Enemies never collide with players nor with
 *    each other; charges, crates, walls and pits block them, and a sliding
 *    charge stops before a cell a living enemy overlaps (see-through ghosts
 *    are the exception to both, see Ghost).
 *  - Every enemy moves from cell centre to cell centre and decides where to go on
 *    centres only. Wandering (the slime always wanders): it keeps its heading
 *    while the next cell is enterable; when it is not ("hits a wall") it turns to
 *    an open direction picked with the round's random generator (`GameState.rng`)
 *    — back where it came from only when there is no other. With no open
 *    direction at all it waits.
 *  - Zombie and mummy: a zombie walks at ENEMY.zombie.speed while it wanders and
 *    ENEMY.zombie.chaseSpeed while it chases, a mummy at ENEMY.mummy.speed and
 *    ENEMY.mummy.chaseSpeed. On every cell centre:
 *      · it looks ahead and to its sides (never behind), up to its sight
 *        (ENEMY.zombie.sight, ENEMY.mummy.sight) cells; the view stops at the first
 *        cell that is not Empty or holds a charge. A living player whose cell (rounded position) is in view is
 *        seen (a zombie does not see zombie players); the nearest one wins
 *        (ties: ahead, then right, then left). It turns that way and chases,
 *        with the player's cell as target;
 *      · nobody in view but still chasing: it keeps heading for the target cell,
 *        and stops chasing once there or when the way ahead is blocked;
 *      · otherwise it wanders.
 *  - Ghost: wanders at ENEMY.ghost.speed and chases at ENEMY.ghost.chaseSpeed,
 *    looking around like a zombie (ENEMY.ghost.sight, zombie players included).
 *      · See-through: a ghost with `fades` > 0 that is not see-through already
 *        turns so on a cell centre when it sees a living player, or a charge (of
 *        any sort): one on its own cell, or the one its view stops at, within its
 *        sight. `fades` goes down by one and `fadeTicks` = ENEMY.ghost.fadeTicks
 *        (event ghostFaded). A newborn ghost has ENEMY.ghost.fades.
 *      · While `fadeTicks` > 0 it enters the cells of crates (burning ones too)
 *        and of charges as if they were bare floor, and its view goes through
 *        them as well; walls, the generator, pits and pyramids still stop it.
 *        Flames do not hurt it and sliding charges go through it. It still bites.
 *      · `fadeTicks` ticks down in step 5; at 0 it is solid again (event
 *        ghostSolid), but only standing wholly on free floor: while it overlaps a
 *        cell that is not Empty or holds a charge it stays see-through with
 *        `fadeTicks` 1. Its time up, on the centre of such a cell it makes for the
 *        nearest cell that is Empty with no charge, by the shortest walk over the
 *        cells it may enter (heading first, then right, left, back), whoever it
 *        sees; on free floor it enters crates and charges no more.
 *      · Nobody in view and not chasing, it goes for the nearest soul that can come
 *        back to life (see Souls) at most ENEMY.ghost.soulSense steps away, over
 *        the cells it may enter that hold no flame (same order of directions);
 *        otherwise it wanders.
 *  - Souls: a ghost that dies in a blast leaves its soul on its cell, with the
 *    `fades` it had left (more than one can lie on a cell). A soul blocks nobody
 *    and no blast and stays until an explosion reaches its cell (event
 *    puddleCleared; as for the puddles, not the blast that left it), its cell
 *    collapses or the round ends. It can come back to life while its cell is Empty
 *    with no charge nor flame, no living player overlaps that cell and the map has
 *    room: enemyLoad + 1 at most ADVENTURE.maxEnemies in the adventure,
 *    ENEMY.maxLoad elsewhere. At the end of step 3, in list order, such a soul
 *    closer than ENEMY.reach along both axes to a living ghost does: a ghost (next
 *    id, appended to the list) stands on the centre of its cell, heading opposite
 *    to the first ghost that touches it, with the `fades` of the soul, which is
 *    gone (event ghostRevived).
 *  - Slime: wanders at ENEMY.slime.speed and never looks for anyone.
 *  - Mummy's pyramid. A cell is "threatened" when a charge whose timer is at
 *    most ENEMY.mummy.shelterLeadTicks, or which stands on a flame, would reach
 *    it (computeBlast from the charge's rounded cell). Before moving:
 *      · a mummy not sheltered, with powerTicks === 0, whose rounded cell is
 *        threatened snaps to that cell's centre and shelters: sheltered = true,
 *        powerTicks = ENEMY.mummy.powerTicks, chasing = false (event
 *        mummySheltered);
 *      · a sheltered mummy stays so while its cell is threatened or holds a
 *        flame; otherwise it comes out (event mummyUncovered) and moves on.
 *    A sheltered mummy does not move, does not bite and is not hurt by flames.
 *    Its cell is solid: players (except one already overlapping it), charges
 *    and other enemies cannot enter it; blasts go through.
 *  - Alien: wanders at ENEMY.alien.speed and never chases. On a cell centre with
 *    reloadTicks === 0 it looks around like a zombie (ENEMY.alien.sight, zombie
 *    players included); seeing somebody it turns that way, stops and aims:
 *    aimTicks = ENEMY.alien.aimTicks, reloadTicks = ENEMY.alien.reloadTicks
 *    (event alienAiming). While aiming it does not move; its aimTicks count down
 *    in step 3 and at 0 it shoots along its heading (event laserFired): the beam
 *    covers up to ENEMY.alien.sight cells, stops before the first cell that is
 *    not Empty, holds a charge or a pyramid, and at the first living player whose
 *    cell it covers, who loses the shield or dies (cause 'laser', killedBy null;
 *    an invulnerable player stops the beam unharmed).
 *  - Snowman: wanders at ENEMY.snowman.speed and never chases. On a cell centre
 *    with reloadTicks === 0 it looks around like a zombie (ENEMY.snowman.sight,
 *    zombie players included) for a player it can freeze: neither frozen nor just
 *    thawed (`warmTicks` > 0). Seeing one it turns that way, stops and winds up:
 *    aimTicks = ENEMY.snowman.aimTicks, reloadTicks = ENEMY.snowman.reloadTicks
 *    (event snowmanAiming). Meanwhile it does not move; its aimTicks count down in
 *    step 3 and at 0 a snowball starts from its cell centre along its heading (event
 *    snowballThrown); then it goes on that way.
 *      · A snowball flies ENEMY.snowman.snowballSpeed tiles/s along its lane, over
 *        pits, through enemies, until it bursts (event snowballBurst): on a cell
 *        with a flame, which melts it; on the first living player (index order)
 *        closer than ENEMY.reach along both axes; or when, on a cell centre, the
 *        next cell is not Empty or Pit, holds a charge or a pyramid.
 *      · The player it hits freezes: `frozenTicks` = ENEMY.snowman.freezeTicks
 *        (event playerFrozen); a shield takes the snowball instead (invulnTicks =
 *        SIM.shieldInvulnTicks), and one that is invulnerable, frozen or just
 *        thawed comes to no harm. A frozen player neither moves nor lays charges,
 *        its slide ends, and everything else hurts it as usual. `frozenTicks` ticks
 *        down in step 1; at 0 it moves again on that very tick (event
 *        playerThawed) and `warmTicks` = ENEMY.snowman.warmTicks.
 *  - Mole: blind, it wanders at ENEMY.mole.speed, sees nobody and never chases;
 *    it feels the automata from below. A newborn mole has powerTicks =
 *    ENEMY.mole.powerTicks.
 *      · Sites. The place to come out by a living player is its cell (rounded
 *        position), if that cell is bare: Empty, with no charge nor pyramid;
 *        otherwise every bare cell next to it.
 *      · Digging. On a cell centre with powerTicks === 0, and a site at most
 *        ENEMY.mole.sense steps away over the cells it may enter under the ground
 *        (or right where it stands), it stops and digs: aimTicks =
 *        ENEMY.mole.digTicks (event moleDigging). Meanwhile it does not move, bites and
 *        burns as usual; its aimTicks count down in step 3 and at 0 it is under
 *        the ground: `underTicks` = ENEMY.mole.underTicks (event moleDived).
 *      · While `underTicks` > 0 nobody sees it and nothing touches it: it does not
 *        bite, flames do not hurt it, and players, charges, crates and newborn
 *        enemies take no notice of it. It moves at ENEMY.mole.underSpeed under
 *        floor, crates (burning ones too) and charges; walls, the generator, pits
 *        and pyramids stop it. On every cell centre it takes the first step of a
 *        shortest walk to a site (heading first, then right, left, back); with
 *        none it can reach it waits.
 *      · `underTicks` ticks down in step 5, but for a mound, and stays 1: its time
 *        up, the sites are all the bare cells.
 *      · On the centre of a site it stops under a mound: `moundTicks` =
 *        ENEMY.mole.moundTicks (event moleMound). They count down in step 3; at 0,
 *        if the cell is still bare, it comes out: `underTicks` = 0, powerTicks =
 *        ENEMY.mole.powerTicks (event moleSurfaced), and it bites on that very
 *        tick, and burns if there is a flame. If it is not, it goes on looking for a site.
 *  - Pulcinella: on every cell centre it looks around like a zombie
 *    (ENEMY.pulcinella.sight, zombie players included): seeing somebody it turns
 *    that way and walks at ENEMY.pulcinella.chaseSpeed (`chasing`, event
 *    enemySpotted when it starts). Otherwise it is not chasing, walks at
 *    ENEMY.pulcinella.speed and follows the nearest living player all the same:
 *    it takes the first step of a shortest walk, over the cells an enemy may
 *    enter, to the cell (rounded position) of a living player — at every step the
 *    heading first, then right, left, back. A player on its own cell: it waits;
 *    nobody it can reach: it wanders. After moving it smashes the pickup lying on
 *    its rounded cell (event pickupDestroyed).
 *  - Pulcinella's crates. Before moving, a Pulcinella with `crates` > 0 looks
 *    along the row and the column of its rounded cell, up to
 *    ENEMY.pulcinella.guardReach cells, as far as the first cell that is not
 *    Empty or holds a charge: a charge 2 or more cells away, without pierce,
 *    whose range reaches the Pulcinella and which goes off within
 *    ENEMY.pulcinella.guardLeadTicks (timer at most that, or on a flame that sets
 *    it off; not a mine no flame has set off) is coming. For the nearest one
 *    (ties: Up, Right, Down, Left), if the cell next to it that way is Empty with
 *    no charge (resting or sliding into it), flame, pickup, puddle (acid, goo,
 *    spikes, portal, soul, ice, hole), missile or snowball, and no living player nor other enemy overlaps
 *    it, it snaps to the centre of its cell, that cell becomes a Crate hiding
 *    nothing, `crates` goes down by one (event crateRaised) and it does not move
 *    on that tick. The crate burns like any other. A newborn Pulcinella has
 *    ENEMY.pulcinella.crates.
 *  - Pulcinella's firecracker: a Pulcinella that dies in a blast leaves on its
 *    cell (unless a charge is there) a charge with `firecracker` set, owner
 *    NO_OWNER, range ENEMY.pulcinella.firecrackerRange, no pierce, timer =
 *    fuseTicks = SIM.bombFuseTicks; the players overlapping its cell go into its
 *    passThrough. Its fuse ticks down from the next tick like any charge's, but no
 *    flame sets it off (a blast that reaches it still stops there) and robots do
 *    not kick it; a player with the kick does, as any charge. Its blast is a
 *    charge's (event explosion with its id, owner NO_OWNER).
 *  - Robot: wanders at ENEMY.robot.speed and never chases. On a cell centre:
 *      · kick: a resting charge (not a mine nor a firecracker) on a cell next to it (heading, right, left,
 *        back) whose cell beyond is free for it gets kicked away, sliding as
 *        from a player's kick (event robotKicked); the robot then heads the
 *        other way and stays put on that tick;
 *      · shot: with reloadTicks === 0 it looks around like a zombie
 *        (ENEMY.robot.sight, zombie players included); a player seen at least
 *        ENEMY.robot.minRange cells away gets a missile: it turns that way, a
 *        missile starts from its cell centre heading there, reloadTicks =
 *        ENEMY.robot.reloadTicks (event missileFired); then the robot heads the
 *        other way and stays put on that tick.
 *    A missile flies ENEMY.robot.missileSpeed tiles/s along its lane, over pits,
 *    through enemies. It explodes on its rounded cell as soon as a living player
 *    is closer than ENEMY.reach along both axes, or when, on a cell centre, the
 *    next cell is not Empty or Pit, holds a charge or a pyramid. The explosion
 *    is a charge's (event explosion with bombId = the missile's id): range
 *    ENEMY.robot.missileRange, no pierce, owner NO_OWNER. Flames with owner
 *    NO_OWNER credit nobody: whoever they kill has killedBy null.
 *  - Robot's mine: a robot that dies in a blast leaves a mine on its cell
 *    (unless a charge is there): a charge with `mine` set, owner NO_OWNER, range
 *    ENEMY.robot.mineRange, no pierce, timer = fuseTicks = SIM.bombFuseTicks.
 *    It is solid like any charge, but nobody kicks it, robots included. Its
 *    circle holds every position closer than ENEMY.robot.mineRadius to the
 *    centre of its cell ((x - cx)² + (y - cy)² < radius²): the eight cells
 *    around, up to their centres. Every living player in the circle when it is
 *    left goes into its passThrough and does not set it off; one leaves the list
 *    as soon as it is out of the circle (step 4). Its timer stands still: in
 *    step 6 a mine goes off on that very tick when a living player (zombie or
 *    invulnerable too) not in its list is in its circle; enemies never set it
 *    off. A flame newer than itself (not the blast that left it) sets it off as
 *    any charge: timer SIM.chainTicks, then it ticks down. Its blast is a
 *    charge's (event explosion with the mine's id, owner NO_OWNER).
 *  - Alien's teleport. With powerTicks === 0, an alien whose rounded cell is
 *    threatened (as for the pyramid, with ENEMY.alien.dodgeLeadTicks) jumps,
 *    before moving, to the free cell farthest from the automata: an Empty cell
 *    with no charge, flame, pyramid or other enemy on it, not threatened; the
 *    one with the largest distance (|dx| + |dy|) to the nearest living player,
 *    then the largest sum of distances, then the first in row order. It lands on
 *    the centre, stops aiming, does not move again on that tick and
 *    powerTicks = ENEMY.alien.powerTicks (event alienTeleported). With no such
 *    cell it stays.
 *  - Vampire: wanders at ENEMY.vampire.speed and chases at
 *    ENEMY.vampire.chaseSpeed, looking around like a zombie (ENEMY.vampire.sight,
 *    zombie players included).
 *      · Mist. Before moving, a vampire (not a bat) with powerTicks === 0 whose
 *        rounded cell is at most ENEMY.vampire.mistSense steps (|dx| + |dy|, walls
 *        or not) from the rounded cell of a charge, of any sort, turns into mist:
 *        `mistTicks` = ENEMY.vampire.mistTicks, powerTicks = ENEMY.vampire.powerTicks
 *        (event vampireMisted), and moves on that same tick.
 *      · While `mistTicks` > 0 flames do not hurt it and it always moves at
 *        ENEMY.vampire.mistSpeed. It chases whom it sees; with nobody in view it follows the
 *        nearest living player all the same, along a shortest walk, as Pulcinella
 *        does. It still bites, and what stops a vampire stops the mist.
 *      · `mistTicks` ticks down in step 5; at 0 it is a vampire again (event
 *        vampireReformed), flames or not on its cell.
 *  - Vampire's bat. A vampire with `bats` > 0 that is hit turns into a bat instead
 *    of dying: `bat` = true, `bats` goes down by one, guardTicks =
 *    ENEMY.splitGuardTicks, chasing = false; it keeps its id, position, heading and
 *    powerTicks (event batRisen). A newborn vampire has ENEMY.vampire.bats.
 *      · A bat moves like a vampire, at ENEMY.vampire.batSpeed and
 *        ENEMY.vampire.batChaseSpeed. It never turns into mist, and a hit kills it.
 *      · Its touch does not hurt: the first living, non-invulnerable player it
 *        touches (as for the bite, in index order) loses every pickup - maxBombs,
 *        range and speedLevel back to the start of the round, kick, pierce and
 *        shield gone; its charges on the field stay as they are - and gets
 *        invulnTicks = ENEMY.vampire.drainGuardTicks; the bat is a vampire again
 *        on the spot, `bats` as it was (event playerDrained).
 *  - Between two centres it keeps going; if the cell ahead stops being enterable
 *    (a charge was laid, the floor collapsed) it turns back.
 *  - Bite: a living enemy and a living, non-invulnerable player closer than
 *    ENEMY.reach along both axes: the player loses the shield
 *    (invulnTicks = SIM.shieldInvulnTicks) or dies (cause 'enemy', killedBy null).
 *    A zombie neither sees nor bites a player who is a zombie: its touch cures it
 *    (see ZOMBIE PLAYERS); a slime bites it.
 *  - Hit: an enemy standing on a flame cell with guardTicks === 0 is hit.
 *      · A slime that has not split yet splits instead of dying: it becomes
 *        `split`, keeps its id, position and heading, and a second split slime
 *        (next id, appended to the list) starts from the same spot heading the
 *        opposite way; both get guardTicks = ENEMY.splitGuardTicks (event
 *        enemySplit).
 *      · A vampire with `bats` > 0 turns into a bat (see Vampire's bat).
 *      · Any other enemy (a sheltered mummy, a see-through ghost, a vampire
 *        turned into mist and a mole under the ground are not hit) dies (killedBy = owner of the flame; it
 *        does not count as a kill) and leaves a puddle on its cell (a robot its
 *        mine, a Pulcinella its firecracker, a ghost its soul; a vampire, bat or
 *        not, leaves nothing).
 *  - Puddles: a zombie leaves acid, one per cell, with `timer` =
 *    ENEMY.acidSpreadTicks; a newer puddle on the same cell restarts the timer.
 *    In step 5 every puddle with `timer` > 0 ticks down; at 0 it spreads, once:
 *    each of the four cells next to it (ALL_DIRS order) that is Empty and holds
 *    no acid gets a puddle with `timer` 0, which never spreads (event acidSpread,
 *    only when at least one cell got acid). Acid never dries: it stays until a
 *    blast wipes it or its cell collapses. Acid turns players into zombies (see
 *    ZOMBIE PLAYERS); the shield takes it like a flame. A slime leaves goo, one
 *    per cell, with `timer` = ENEMY.gooRiseTicks; a newer puddle on the same cell
 *    restarts the timer. A player whose `slowed` is set walks at ENEMY.gooSlow
 *    times its speed (event playerSlowed when it turns on). In step 5, after the
 *    acid, every goo puddle, in list order, ticks down while its `timer` is > 0;
 *    at 0 a whole slime (next id, appended to the list) rises out of it, on the
 *    centre of its cell heading Down, and the puddle is gone (event slimeRisen)
 *    - as soon as the cell is free (Empty, with no charge, flame or enemy on it
 *    and no living player overlapping it, as for the generator) and the map has
 *    room: enemyLoad + 2 at most ADVENTURE.maxEnemies in the adventure,
 *    ENEMY.maxLoad elsewhere. Until then it waits with `timer` 0. A mummy leaves
 *    spikes, one per cell, until the round ends: they hurt players like a flame
 *    (cause 'spikes', killedBy null). An alien leaves a portal, one per cell, until the round
 *    ends: a living player on it is moved to the centre of a free floor cell
 *    picked with the round's random generator (event playerTeleported): Empty,
 *    with no charge, flame, puddle, portal, soul, ice, hole, pyramid or pickup, not threatened
 *    (ENEMY.alien.dodgeLeadTicks), not on the ring flashing its warning, with no
 *    enemy on it or next to it, its centre out of the circle of every robot's
 *    mine no flame has set off. With no such cell nothing happens. A snowman leaves
 *    ice (see Ice), a mole a hole (see Holes). Puddles block nobody and no blast,
 *    and do not affect enemies. An explosion wipes the puddles on the cells it
 *    reaches as it goes off (event puddleCleared, before step 7): the puddle of
 *    an enemy that blast kills is left afterwards and stays; lingering flames
 *    wipe nothing.
 *  - Ice: a snowman leaves a slab of ice, one per cell, until the round ends, an
 *    explosion melts it or its cell collapses. A living player whose rounded cell
 *    becomes a cell with ice while it walks (step 2) slips: `slideDir` = the way it
 *    came onto it (event playerSlipped). From the next tick on it moves
 *    ENEMY.iceSlideSpeed tiles/s that way, whatever its input and whatever it
 *    stands in, facing it, over the ice and the floor beyond, for as long as the
 *    cell ahead is enterable (see MOVEMENT); with the kick it kicks the charge that
 *    stops it. On the first tick it does not get any further the slide is over
 *    (`slideDir` = null) and its input counts again. It can lay charges as it
 *    slides. Standing on ice, or walking off it, does nothing; a portal ends the
 *    slide. Ice does not affect enemies nor charges.
 *  - Holes: a mole leaves a hole, one per cell, with `timer` = ENEMY.holeTicks; a
 *    newer hole on the same cell restarts the timer. It ticks down in step 5 and at
 *    0 the hole closes up (event holeClosed); an explosion makes it cave in, a
 *    collapse takes it with its cell. In step 7, after the spikes, a living,
 *    non-invulnerable player whose cell holds a hole loses the shield or falls in
 *    (cause 'hole', killedBy null). Holes do not affect enemies nor charges.
 *  - Sudden death: an enemy on a collapsing ring falls (no puddle), a see-through
 *    ghost, a sheltered mummy and a mole under the ground too; puddles and souls on it are removed.
 *  - Enemies do not count for the end of the round: only players do (except
 *    on the maps of the adventure, see ADVENTURE).
 *
 * ZOMBIE PLAYERS
 *  - A player who steps into acid without a shield becomes a zombie for
 *    ENEMY.zombifyTicks ticks (`zombieTicks`, event playerZombified); acid does
 *    nothing more to it meanwhile. Its owner keeps moving it, at its own speed,
 *    and it still collects pickups, but it lays no charges.
 *  - Bite (not in the adventure, where every player is on the same side): a
 *    living zombie player and a living, non-invulnerable player who is not a
 *    zombie, closer than ENEMY.reach along both axes, in index order: the other
 *    loses the shield or dies (cause 'enemy', killedBy = the zombie player,
 *    which counts as a kill).
 *  - Cure: it is itself again (`zombieTicks` = 0, event playerCured) when it
 *    collects a pickup (step 8, the pickup works as usual), when a living zombie
 *    touches it (step 3, instead of the bite) or when it touches another living
 *    zombie player (step 7, both are cured). Cured by a touch it gets
 *    invulnTicks = ENEMY.cureInvulnTicks (unless it already has more).
 *  - When the timer runs out uncured it dies (step 1, cause 'acid', killedBy
 *    null). Flames, falls and slimes hurt it like any player; a dead player is
 *    no zombie.
 *  - It counts as a living player for the end of the round.
 *
 * PICKUPS
 *  - bomb: maxBombs +1 (≤ SIM.maxBombs) · range: range +1 (≤ SIM.maxRange) ·
 *    speed: speedLevel +1 (≤ SIM.maxSpeedLevel) · kick / pierce / shield: flag on.
 *  - When several players stand on the same pickup in the same tick, the one
 *    whose index comes first starting from `tick % players.length` wins.
 *  - At creation: a share (LOOT.crateShare) of the crates hides a pickup, kinds
 *    by LOOT.weights, shuffled with the seed. A custom map with placed pickups
 *    hides nothing at random: each placed pickup goes under the crate of its
 *    cell, or lies on the floor from tick 0 (spawnTick 0) when the cell has none.
 *
 * SPAWNS
 *  - From the layout's '1'–'4', or - custom maps with `spawnMode: 'auto'` - four
 *    cells picked with the seed before the crates (customMaps.ts, chooseSpawns).
 *
 * SUDDEN DEATH (only when the round has a time limit)
 *  - Rings: ring k is the set of interior cells whose distance from the border
 *    wall is k (ring 0 touches the border). `totalRings` rings collapse, enough
 *    to leave a safe area whose shorter side is at least SIM.minSafeSize.
 *  - With T = roundTicks and s = tick - T ≥ 0, ring k = floor(s / ringInterval):
 *    it starts flashing when s % ringInterval === 0 and collapses when
 *    s % ringInterval === ringWarningTicks.
 *  - Collapse: every cell of the ring becomes Pit (walls and crates vanish, loot
 *    is lost), charges / pickups / flames / burning crates on it are removed
 *    (charges do not explode; the owner gets the slot back) and every living
 *    player standing on it dies (cause 'fall', shields do not help).
 *  - Pits are not walkable and stop sliding charges, but blasts fly over them.
 *
 * ADVENTURE (the maps of the adventure: `ArenaDef.generator`, see adventure.ts)
 *  - Every player plays on the same side: blasts still hurt everybody. A player
 *    given with `out: true` (somebody who left an online match) starts dead.
 *  - The enemy generator stands on a floor cell, which is Wall while it stands:
 *    nothing walks, slides, flies or sees through it, and no crate is put on it
 *    or on the cells next to it. A blast that reaches it stops there and takes
 *    one of its `hp` (event generatorHit; pierce does not go through); at 0 it
 *    is destroyed and its cell becomes Empty (event generatorDestroyed).
 *  - In step 3, after the bites: while it stands its `cooldown` ticks down; at
 *    0, with fewer than ADVENTURE.maxEnemies enemies on the map (a slime that has
 *    not split yet counts for two, so that its halves never go over), it sends
 *    out one enemy of its kind onto the first free cell next to it - Empty, with
 *    no charge, flame or enemy on it and no living player overlapping it - trying
 *    the four directions from Up clockwise, starting one further at every enemy
 *    it sends out. The enemy stands on the centre of that cell heading away from
 *    the generator (event enemySpawned) and `cooldown` = ADVENTURE.spawnTicks.
 *    Without room, or at the limit, it waits with `cooldown` 0.
 *  - Traps (TRAP in config.ts): a cell trap (hands, chandelier, sand, beam)
 *    strikes its own floor cell; a line trap (rocket, fire, avalanche, cart, lance, laser) sits in a wall
 *    and strikes the cells in its direction, up to ADVENTURE.lineLength, stopping
 *    before the first cell that is Wall or Crate (the generator is Wall). In step 7, after the
 *    portals, every trap's `timer` ticks down; at 0 it goes idle → warning
 *    (its cells are fixed now: event trapWarning) → active (event trapStruck) →
 *    idle, with the timers of TRAP. While active, every living, non-invulnerable
 *    player whose cell is one of its cells loses the shield or dies (cause
 *    'trap', killedBy null). Traps hurt neither enemies nor charges nor crates.
 *    The first warning of trap k comes after ADVENTURE.trapLeadTicks +
 *    (k · ADVENTURE.trapStaggerTicks) mod TRAP.idle ticks.
 *  - Round end: no time limit and no sudden death. While 'playing', as soon as
 *    the generator is destroyed and no enemy nor slime puddle is left the map is
 *    cleared (outcome 'cleared'; with no ghost left to touch them, souls do not
 *    count); otherwise, as soon as no player is alive it is lost (outcome 'failed'),
 *    keys on the floor or not. Either way phase becomes 'ending' for SIM.roundEndTicks
 *    ticks, then 'over' with winner null.
 *
 * KEYS (pickups of kind 'revive', only on the maps of the adventure)
 *  - Every player starts a map with `canRevive` set, except one given with
 *    `out: true`. While 'playing', in step 8, before the pickups are collected and in
 *    index order: a dead player with `canRevive`, dead for at least
 *    ADVENTURE.reviveDropTicks ticks, leaves its key (event pickupSpawned) and
 *    `canRevive` is cleared: one key per player and per map.
 *  - The key lands on the cell where the player died (rounded position) or, when that
 *    is not free, on the first free cell of a breadth-first walk from it over floor
 *    and crates (ALL_DIRS order). Free: Empty, with no charge, flame, pickup, puddle
 *    (acid, goo, spikes, portal, soul, ice, hole) nor pyramid, out of the reach of
 *    every charge on the field with a burning fuse and of the circle of every mine no
 *    flame has set off, not a cell any trap would strike now, and with no Pulcinella
 *    overlapping it. With no such cell the key waits for one.
 *  - It is a pickup like any other: a blast, or a Pulcinella walking over it,
 *    destroys it (event pickupDestroyed), and then its player stays dead until the map ends.
 *  - A player that collects it gets nothing for itself (a zombie player is cured, as
 *    by any pickup): `player` is alive again on the centre of the key's cell, facing
 *    Down, with the maxBombs, range, speedLevel, kick, pierce and kills it died with
 *    and invulnTicks = ADVENTURE.reviveInvulnTicks (event playerRevived, after
 *    pickupCollected). It may walk off a charge on that cell, and out of the circle
 *    of a mine, as if it had been there when they were laid.
 *
 * ROUND END
 *  - While 'playing': as soon as the number of living players is
 *    ≤ min(1, players.length - 1), phase becomes 'ending' for SIM.roundEndTicks
 *    ticks, during which the simulation keeps running. Then phase = 'over' and
 *    the winner is the only living player — or null (draw) if nobody is left.
 *  - If the round is still 'playing' SIM.standoffTicks after the last ring's
 *    turn (tick ≥ roundTicks + totalRings·ringInterval + standoffTicks) it ends
 *    immediately as a draw.
 */

import type { EnemyKind, FloorPickupKind, PickupKind, TrapKind } from '../config';

export type { EnemyKind, FloorPickupKind, PickupKind, TrapKind };

// ───────────────────────────── basics ─────────────────────────────

/** 0 = Up (−y), 1 = Right (+x), 2 = Down (+y), 3 = Left (−x). */
export type Dir = 0 | 1 | 2 | 3;
export const DIR = { Up: 0, Right: 1, Down: 2, Left: 3 } as const;
export const DIR_DX: readonly number[] = [0, 1, 0, -1];
export const DIR_DY: readonly number[] = [-1, 0, 1, 0];
export const ALL_DIRS: readonly Dir[] = [0, 1, 2, 3];
export const oppositeDir = (d: Dir): Dir => ((d + 2) % 4) as Dir;

export type Cell = 0 | 1 | 2 | 3;
export const CELL = {
  /** Walkable floor. */
  Empty: 0,
  /** Indestructible block. */
  Wall: 1,
  /** Destructible crate (may hide a pickup). */
  Crate: 2,
  /** Collapsed floor (sudden death): not walkable, blasts fly over it. */
  Pit: 3,
} as const;

/** Per-player, per-tick input. */
export interface PlayerInput {
  /** Wanted direction, or null to stand still. */
  move: Dir | null;
  /** Optional fallback direction, tried only when `move` produces no displacement. */
  alt?: Dir | null;
  /** True on the ticks where the player asks to place a charge. */
  bomb: boolean;
}

export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({ move: null, bomb: false });

// ───────────────────────────── arenas ─────────────────────────────

/**
 * Visual theme of an arena (the renderer owns the actual look): the four of the
 * village, then the ten worlds of the adventure (adventure.ts), in their order.
 */
export type ThemeId =
  | 'piazza'
  | 'giardino'
  | 'molo'
  | 'tetti'
  | 'cimitero'
  | 'villa'
  | 'napoli'
  | 'fiaba'
  | 'montagna'
  | 'miniera'
  | 'deserto'
  | 'astronave'
  | 'castello'
  | 'laboratorio';
export const THEME_IDS: readonly ThemeId[] = [
  'piazza',
  'giardino',
  'molo',
  'tetti',
  'cimitero',
  'villa',
  'napoli',
  'fiaba',
  'montagna',
  'miniera',
  'deserto',
  'astronave',
  'castello',
  'laboratorio',
];

/**
 * Arena definition. `layout` has `rows` strings of `cols` characters:
 *   '#'  Wall (the whole outer ring must be '#')
 *   '.'  floor that receives a crate with probability `crateDensity`
 *   '-'  floor that always stays free
 *   '+'  floor that always starts with a crate
 *   '1' '2' '3' '4'  spawn points (exactly one of each). The spawn cell and its
 *        orthogonal floor neighbours never receive a crate.
 * Spawns 1 and 2 must be far apart: a two-player round uses exactly those.
 *
 * Custom maps (made in the map editor, see customMaps.ts) add two choices:
 *  - `spawnMode: 'auto'`: the digits of the layout are plain free floor and every
 *    round picks its four spawn points from the round's seed;
 *  - `lootMode: 'placed'`: crates hide nothing at random; the pickups are the ones
 *    of `pickups`, each hidden in the crate of its cell when the round puts one
 *    there, lying in sight on the floor otherwise;
 * and one thing of their own: `enemies`, placed on floor cells (see ENEMIES).
 */
export interface ArenaDef {
  id: string;
  /** Display name (Italian). */
  name: string;
  /** One-line description shown in the lobby (Italian). */
  blurb: string;
  theme: ThemeId;
  cols: number;
  rows: number;
  layout: readonly string[];
  /** 0..1 */
  crateDensity: number;
  /** Made by a player in the map editor (customMaps.ts); the catalogue arenas leave it out. */
  custom?: boolean;
  /** Who picks the spawn points: the layout ('manual', the default) or every round, from its seed ('auto'). */
  spawnMode?: SpawnMode;
  /** Where the pickups are: hidden at random in the crates ('random', the default) or `pickups` ('placed'). */
  lootMode?: LootMode;
  /** Pickups placed by hand; used only with `lootMode: 'placed'`. */
  pickups?: readonly PlacedPickup[];
  /** Enemies placed by hand (custom maps and the maps of the adventure). */
  enemies?: readonly PlacedEnemy[];
  /** The enemy generator: only the maps of the adventure have one (see ADVENTURE). */
  generator?: PlacedGenerator;
  /** The traps of a map of the adventure. */
  traps?: readonly PlacedTrap[];
}

/** The enemy generator of a map of the adventure, on a floor cell. */
export interface PlacedGenerator {
  cx: number;
  cy: number;
  /** The enemies it sends out. */
  kind: EnemyKind;
  /** Blasts it takes before it is destroyed. */
  hp: number;
}

/**
 * A trap of a map of the adventure: a cell trap on a floor cell, or a line trap
 * on a wall cell, striking along `dir` (LINE_TRAPS in config.ts).
 */
export interface PlacedTrap {
  cx: number;
  cy: number;
  kind: TrapKind;
  /** Line traps: where they strike. */
  dir?: Dir;
}

export type SpawnMode = 'manual' | 'auto';
export type LootMode = 'random' | 'placed';

/** A pickup placed by hand on a floor cell of a custom map. */
export interface PlacedPickup {
  cx: number;
  cy: number;
  kind: PickupKind;
}

/** An enemy placed by hand on a floor cell of a custom map. */
export interface PlacedEnemy {
  cx: number;
  cy: number;
  kind: EnemyKind;
}

/** Result of parsing an ArenaDef layout. */
export interface ParsedArena {
  cols: number;
  rows: number;
  /** Row-major (index = cy * cols + cx): Wall or Empty only. */
  walls: Cell[];
  /** Per cell: may a random crate be placed here ('.')? */
  crateOptional: boolean[];
  /** Per cell: is a crate guaranteed here ('+')? */
  crateFixed: boolean[];
  /**
   * Spawn cells; index 0 ↔ marker '1' … index 3 ↔ marker '4'. Empty with
   * `spawnMode: 'auto'`: every round picks its own (customMaps.ts, chooseSpawns).
   */
  spawns: { cx: number; cy: number }[];
  /** Pickups placed by hand (`lootMode: 'placed'`), or null when the crates hide them at random. */
  pickups: PlacedPickup[] | null;
  /** Enemies placed by hand: on floor cells, one per cell, never on a spawn point. */
  enemies: PlacedEnemy[];
}

// ───────────────────────────── state ─────────────────────────────

export interface GameConfig {
  arena: ArenaDef;
  /**
   * Participants (1–4), index-aligned with `GameState.players` and with the
   * inputs array. `slot` (0–3) is the lobby seat and decides the look;
   * `spawn` (0–3) picks the spawn point and defaults to the participant index.
   */
  players: readonly { slot: number; spawn?: number; out?: boolean }[];
  /** Any integer; the same seed gives the same crates and loot. */
  seed: number;
  /** Round length in seconds before sudden death; 0 = no limit, no sudden death. */
  roundSeconds: number;
  /** Overrides the arena's crate density (0..1). */
  crateDensity?: number;
  /** When false no crate hides a pickup. Default true. */
  loot?: boolean;
}

/** The owner of charges and flames that belong to no player: a robot's missiles and mines. */
export const NO_OWNER = -1;

/**
 * A flame, a collapsing ring, an enemy's bite (or acid on a shield), spikes, the hole of a
 * mole, an alien's laser, a trap of the adventure, the acid of a zombie player never cured.
 */
export type DeathCause = 'blast' | 'fall' | 'enemy' | 'spikes' | 'hole' | 'laser' | 'trap' | 'acid';

export interface PlayerState {
  /** Index in `GameState.players` (and in the inputs array). */
  index: number;
  /** Lobby seat 0–3: decides colour and look. */
  slot: number;
  alive: boolean;
  x: number;
  y: number;
  facing: Dir;
  /** Did the player change position during the latest tick? */
  moving: boolean;
  speedLevel: number;
  maxBombs: number;
  /** Charges currently on the field that belong to this player. */
  activeBombs: number;
  range: number;
  kick: boolean;
  pierce: boolean;
  shield: boolean;
  /** Ticks of invulnerability left (after a shield broke). */
  invulnTicks: number;
  /** Is the player standing in a slime puddle (as of the end of the latest tick)? It walks slower. */
  slowed: boolean;
  /** Ticks left as a zombie, after stepping into acid, before the acid finishes it off; 0 = itself. */
  zombieTicks: number;
  /** Ticks left frozen by a snowball: it neither moves nor lays charges; 0 = free. */
  frozenTicks: number;
  /** Ticks left, after a thaw, in which no snowball freezes it. */
  warmTicks: number;
  /** The way it is sliding after stepping onto ice, whatever its input; null = on its own feet. */
  slideDir: Dir | null;
  kills: number;
  /** Tick of death, -1 while alive. */
  deathTick: number;
  deathCause: DeathCause | null;
  /** Index of the player whose flame did it (may be the victim itself); null otherwise. */
  killedBy: number | null;
  /** Adventure: will it leave a key when it dies (see KEYS)? Once per map; never in a battle. */
  canRevive: boolean;
}

export interface BombState {
  id: number;
  /** Index of the player who placed it; NO_OWNER for the mine a robot leaves. */
  owner: number;
  /** Position in tile units; integers while resting. */
  x: number;
  y: number;
  /** Direction of travel while sliding after a kick, null when resting. */
  slideDir: Dir | null;
  /** Ticks left before detonation; a mine's stands still at `fuseTicks` until a flame sets it off. */
  timer: number;
  /** Fuse length it started with (for animations). */
  fuseTicks: number;
  /** Tick during which it was placed. */
  placedTick: number;
  range: number;
  pierce: boolean;
  /**
   * Indices of players that may still walk through it (they overlapped it when placed).
   * A mine's: the players already in its circle when it was left, who do not set it off.
   */
  passThrough: number[];
  /** A robot's mine (see Robot's mine): no fuse, it goes off when an automaton comes into its circle. */
  mine: boolean;
  /**
   * Pulcinella's firecracker (see Pulcinella's firecracker): flames neither set it
   * off nor destroy it, robots do not kick it; it goes off when its fuse runs out.
   */
  firecracker: boolean;
}

export interface FlameState {
  cx: number;
  cy: number;
  /** Ticks left. */
  timer: number;
  /** Index of the player whose charge produced it; NO_OWNER for a robot's missile or mine. */
  owner: number;
}

export interface BurningCrate {
  cx: number;
  cy: number;
  /** Ticks left before the cell becomes Empty. */
  timer: number;
}

interface FloorPickup {
  id: number;
  cx: number;
  cy: number;
  spawnTick: number;
}

/** The key left by a dead player of the adventure (see KEYS). */
export interface KeyState extends FloorPickup {
  kind: 'revive';
  /** Index of the dead player it brings back to life. */
  player: number;
}

export type PickupState = (FloorPickup & { kind: PickupKind }) | KeyState;

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  /** Position in tile units, always on a lane (like a player). */
  x: number;
  y: number;
  /** Heading. */
  dir: Dir;
  /** Did it change position during the latest tick? */
  moving: boolean;
  /** Is it chasing a player it has seen? */
  chasing: boolean;
  /** While chasing: the cell where it last saw its prey. */
  targetX: number;
  targetY: number;
  /** Slime: has it split already? The next flame kills it. */
  split: boolean;
  /** Ticks left during which flames do not hurt it (a slime that has just split, a vampire just turned into a bat). */
  guardTicks: number;
  /** Mummy: is it under its pyramid? Flames do not hurt it, it neither moves nor bites, and its cell is solid. */
  sheltered: boolean;
  /** Mummy, alien, vampire and mole: ticks before it can raise its pyramid, teleport, turn into mist or dig again; 0 = ready (its eyes glow). */
  powerTicks: number;
  /** Alien, snowman and mole: ticks left aiming before the shot or the throw, or digging, standing still; 0 = not aiming. */
  aimTicks: number;
  /** Alien and snowman: ticks before it may start aiming again; robot: before it may fire again. */
  reloadTicks: number;
  /** Pulcinella: crates it may still raise against a blast (0 for the other kinds). */
  crates: number;
  /**
   * Ghost: ticks left see-through; 0 = solid. Flames do not hurt it meanwhile, and
   * it walks through charges and crates. It stays 1 until it is out of them.
   */
  fadeTicks: number;
  /** Ghost: times it may still turn see-through (0 for the other kinds). */
  fades: number;
  /** Vampire: ticks left as mist, which flames do not hurt; 0 = not mist. */
  mistTicks: number;
  /** Vampire: is it a bat now? Its touch takes the pickups of a player instead of its life. */
  bat: boolean;
  /** Vampire: times a blast may still turn it into a bat instead of killing it (0 for the other kinds). */
  bats: number;
  /**
   * Mole: ticks left looking for a place to come out, under the ground, where nothing
   * touches it; 0 = above. It stays 1 until it comes out, and stands still under a mound.
   */
  underTicks: number;
  /** Mole: ticks left before it comes out of the mound trembling over it; 0 = no mound. */
  moundTicks: number;
}

/** An acid puddle: it stays until a blast wipes it or its cell collapses. */
export interface AcidState {
  cx: number;
  cy: number;
  /** Ticks left before it spreads onto the cells around it; 0 = it does not spread (any more). */
  timer: number;
}

/** A slime puddle: a whole slime rises out of it when its time is up, unless a blast wipes it or its cell collapses first. */
export interface GooState {
  cx: number;
  cy: number;
  /** Ticks left before a slime rises out of it; at 0 it rises as soon as the cell is free and the map has room. */
  timer: number;
}

/** A floor of spikes left by a mummy: it stays until the round ends, a blast breaks it or its cell collapses. */
export interface SpikesState {
  cx: number;
  cy: number;
}

/** A portal left by an alien: it stays until the round ends, a blast breaks it or its cell collapses. */
export interface PortalState {
  cx: number;
  cy: number;
}

/**
 * The soul of a dead ghost: another ghost that touches it brings it back to life.
 * It stays until then, until a blast destroys it or its cell collapses, or the round ends.
 */
export interface SoulState {
  /** The id the ghost had. */
  id: number;
  cx: number;
  cy: number;
  /** Times the ghost may still turn see-through once it is back. */
  fades: number;
}

/** A slab of ice left by a snowman: it stays until the round ends, a blast melts it or its cell collapses. */
export interface IceState {
  cx: number;
  cy: number;
}

/** The hole left by a mole: whoever steps on it falls in, until it closes up, a blast makes it cave in or its cell collapses. */
export interface HoleState {
  cx: number;
  cy: number;
  /** Ticks left before it closes up. */
  timer: number;
}

/** A snowman's snowball in flight. */
export interface SnowballState {
  id: number;
  /** Position in tile units, on a lane. */
  x: number;
  y: number;
  dir: Dir;
}

/** A robot's missile in flight. */
export interface MissileState {
  id: number;
  /** Position in tile units, on a lane. */
  x: number;
  y: number;
  dir: Dir;
}

/** What a dead enemy leaves on its cell and a blast can wipe. */
export type PuddleKind = 'acid' | 'goo' | 'spikes' | 'portal' | 'soul' | 'ice' | 'hole';
/** What a dead enemy leaves on its cell: a puddle, a ghost's soul, a snowman's ice, a mole's hole, a robot's mine or Pulcinella's firecracker. */
export type Leftover = PuddleKind | 'mine' | 'firecracker';

export interface CollapseState {
  /** How many rings will collapse in total (0 when sudden death is off). */
  totalRings: number;
  /** Rings that have already collapsed. */
  collapsedRings: number;
  /** Ring currently flashing its warning, or -1. */
  warningRing: number;
  /** Ticks left before `warningRing` collapses (0 when there is no warning). */
  warningTicks: number;
}

export type RoundPhase = 'playing' | 'ending' | 'over';

/** The enemy generator of a map of the adventure. */
export interface GeneratorState {
  cx: number;
  cy: number;
  kind: EnemyKind;
  /** Hits left; 0 = destroyed. */
  hp: number;
  maxHp: number;
  /** Ticks before it may send out the next enemy. */
  cooldown: number;
  /** Enemies sent out so far. */
  spawned: number;
}

export type TrapStage = 'idle' | 'warning' | 'active';

export interface TrapState {
  kind: TrapKind;
  cx: number;
  cy: number;
  dir: Dir;
  stage: TrapStage;
  /** Ticks left in the current stage. */
  timer: number;
  /** The cells it strikes: fixed when the warning begins, empty while idle. */
  cells: CellPos[];
}

/** How a map of the adventure ended. */
export type AdventureOutcome = 'cleared' | 'failed';

export interface AdventureState {
  generator: GeneratorState;
  traps: TrapState[];
  /** Set when the map ends (phase 'ending'); null while it is played. */
  outcome: AdventureOutcome | null;
}

export interface GameState {
  arenaId: string;
  theme: ThemeId;
  cols: number;
  rows: number;
  seed: number;
  /** Tick at which sudden death begins; 0 = no time limit. */
  roundTicks: number;
  /** Ticks simulated so far. */
  tick: number;
  phase: RoundPhase;
  /** Ticks left in the 'ending' grace period. */
  endTicks: number;
  /** Index of the winner; null while the round is running or when it was a draw. */
  winner: number | null;
  /** Row-major grid, index = cy * cols + cx. */
  grid: Cell[];
  /** Pickup hidden under the crate of each cell (null = nothing). */
  loot: (PickupKind | null)[];
  players: PlayerState[];
  /** Ascending id. */
  bombs: BombState[];
  flames: FlameState[];
  burning: BurningCrate[];
  pickups: PickupState[];
  /** Living enemies, ascending id. */
  enemies: EnemyState[];
  /** Acid puddles left by the zombies and spread from them, at most one per cell. */
  acid: AcidState[];
  /** Slime puddles left by the slimes, at most one per cell. */
  goo: GooState[];
  spikes: SpikesState[];
  portals: PortalState[];
  /** Souls of the dead ghosts, in the order they were left; a cell can hold more than one. */
  souls: SoulState[];
  /** Slabs of ice left by the snowmen, at most one per cell. */
  ice: IceState[];
  /** Holes left by the moles, at most one per cell. */
  holes: HoleState[];
  /** Robots' missiles in flight, ascending id. */
  missiles: MissileState[];
  /** Snowmen's snowballs in flight, ascending id. */
  snowballs: SnowballState[];
  collapse: CollapseState;
  /** The generator, the traps and the outcome of a map of the adventure; null in a battle. */
  adventure: AdventureState | null;
  /** Next id for charges, pickups and enemies. */
  nextId: number;
  /** PRNG state (uint32). */
  rng: number;
  /** Events emitted by the latest step. */
  events: GameEvent[];
}

// ───────────────────────────── events ─────────────────────────────

export interface CellPos {
  cx: number;
  cy: number;
}

export type GameEvent =
  | { type: 'bombPlaced'; bombId: number; owner: number; cx: number; cy: number }
  | { type: 'bombKicked'; bombId: number; by: number; dir: Dir; cx: number; cy: number }
  | { type: 'bombStopped'; bombId: number; cx: number; cy: number }
  | {
      type: 'explosion';
      /** The charge (a robot's mine too), or the robot's missile, that went off. */
      bombId: number;
      /** NO_OWNER for a robot's missile or mine. */
      owner: number;
      cx: number;
      cy: number;
      range: number;
      pierce: boolean;
      /** Distance in cells of the farthest flame cell in each direction, indexed by Dir (0 = none). */
      reach: [number, number, number, number];
      /** Every cell that received a flame, centre first. */
      cells: CellPos[];
    }
  | { type: 'crateIgnited'; cx: number; cy: number }
  | { type: 'crateDestroyed'; cx: number; cy: number }
  | { type: 'pickupSpawned'; pickupId: number; kind: FloorPickupKind; cx: number; cy: number }
  | { type: 'pickupCollected'; pickupId: number; kind: FloorPickupKind; player: number; cx: number; cy: number }
  | { type: 'pickupDestroyed'; pickupId: number; kind: FloorPickupKind; cx: number; cy: number }
  /** `by` collected the key of `player` on (cx, cy): `player` is alive again, right there. */
  | { type: 'playerRevived'; player: number; by: number; cx: number; cy: number }
  /** A mummy raised its pyramid over itself. */
  | { type: 'mummySheltered'; enemyId: number; cx: number; cy: number }
  /** A mummy came out of its pyramid. */
  | { type: 'mummyUncovered'; enemyId: number; cx: number; cy: number }
  /** An alien saw somebody, stopped and started aiming along `dir` from its cell. */
  | { type: 'alienAiming'; enemyId: number; dir: Dir; cx: number; cy: number }
  /** An alien shot: the beam covers `length` cells from (cx, cy) along `dir`; `player` is who it hit. */
  | { type: 'laserFired'; enemyId: number; dir: Dir; cx: number; cy: number; length: number; player: number | null }
  /** An alien teleported away from (fromX, fromY) to the centre of (cx, cy). */
  | { type: 'alienTeleported'; enemyId: number; fromX: number; fromY: number; cx: number; cy: number }
  /** A snowman saw somebody, stopped and raised its arm to throw along `dir` from its cell. */
  | { type: 'snowmanAiming'; enemyId: number; dir: Dir; cx: number; cy: number }
  /** A snowman threw a snowball from (cx, cy) along `dir`. */
  | { type: 'snowballThrown'; enemyId: number; snowballId: number; dir: Dir; cx: number; cy: number }
  /** A snowball flying along `dir` burst at (x, y): on `player` (null: on a wall and the like), or in a flame that `melted` it. */
  | {
      type: 'snowballBurst';
      snowballId: number;
      dir: Dir;
      x: number;
      y: number;
      player: number | null;
      melted: boolean;
    }
  /** A snowball froze a player. */
  | { type: 'playerFrozen'; player: number; x: number; y: number }
  /** The time of a frozen player is up: it moves again. */
  | { type: 'playerThawed'; player: number; x: number; y: number }
  /** A player stepped onto the ice on (cx, cy) and slides along `dir`. */
  | { type: 'playerSlipped'; player: number; dir: Dir; cx: number; cy: number }
  /** A mole stopped on (cx, cy) and started digging itself in. */
  | { type: 'moleDigging'; enemyId: number; cx: number; cy: number }
  /** A mole is under the ground: it left (cx, cy). */
  | { type: 'moleDived'; enemyId: number; cx: number; cy: number }
  /** A mole is about to come out on (cx, cy): the mound over it trembles. */
  | { type: 'moleMound'; enemyId: number; cx: number; cy: number }
  /** A mole came out of the ground on (cx, cy). */
  | { type: 'moleSurfaced'; enemyId: number; cx: number; cy: number }
  /** The hole on (cx, cy) closed up by itself. */
  | { type: 'holeClosed'; cx: number; cy: number }
  /** A robot fired a missile from (cx, cy) along `dir`. */
  | { type: 'missileFired'; enemyId: number; missileId: number; dir: Dir; cx: number; cy: number }
  /** Pulcinella raised a crate on (cx, cy), between itself and the charge whose blast was coming. */
  | { type: 'crateRaised'; enemyId: number; cx: number; cy: number }
  /** A ghost saw an automaton or a charge and turned see-through. */
  | { type: 'ghostFaded'; enemyId: number; x: number; y: number }
  /** A ghost's time is up: it is solid again and burns like any other enemy. */
  | { type: 'ghostSolid'; enemyId: number; x: number; y: number }
  /** The ghost `by` touched the soul `soul` on (cx, cy), which is gone: `enemyId` is that ghost, back to life. */
  | { type: 'ghostRevived'; enemyId: number; soul: number; by: number; cx: number; cy: number }
  /** A vampire with a charge close by turned into mist. */
  | { type: 'vampireMisted'; enemyId: number; x: number; y: number }
  /** The time of a vampire's mist is up: it is flesh again and burns. */
  | { type: 'vampireReformed'; enemyId: number; x: number; y: number }
  /** A blast of `by` (null: nobody's) hit a vampire, which turned into a bat instead of dying. */
  | { type: 'batRisen'; enemyId: number; by: number | null; x: number; y: number }
  /** A vampire's bat touched `player`, who lost every pickup; the bat is a vampire again, at (x, y). */
  | { type: 'playerDrained'; player: number; enemyId: number; x: number; y: number }
  /** A robot kicked the charge on (cx, cy) away along `dir`. */
  | { type: 'robotKicked'; enemyId: number; bombId: number; dir: Dir; cx: number; cy: number }
  /** A player stepped into a portal and came out at the centre of (cx, cy). */
  | { type: 'playerTeleported'; player: number; fromX: number; fromY: number; cx: number; cy: number }
  /** A player stepped into acid and became a zombie. */
  | { type: 'playerZombified'; player: number; cx: number; cy: number }
  /** A zombie player is itself again: it collected a pickup, or touched a zombie or another zombie player. */
  | { type: 'playerCured'; player: number }
  /** The acid puddle on (cx, cy) spread onto `cells`, the cells next to it. */
  | { type: 'acidSpread'; cx: number; cy: number; cells: CellPos[] }
  /** An explosion wiped a puddle, a ghost's soul, a slab of ice or a hole (one event each). */
  | { type: 'puddleCleared'; kind: PuddleKind; cx: number; cy: number }
  | { type: 'shieldBroken'; player: number }
  /** An enemy saw a player it was not chasing yet. */
  | { type: 'enemySpotted'; enemyId: number; kind: EnemyKind; player: number; x: number; y: number }
  /** A slime hit for the first time split in two: `enemyId` goes on, `newId` is the other half. */
  | { type: 'enemySplit'; enemyId: number; newId: number; kind: EnemyKind; x: number; y: number }
  /** A player stepped into a slime puddle. */
  | { type: 'playerSlowed'; player: number; cx: number; cy: number }
  /** A whole slime, `enemyId`, rose out of the slime puddle on (cx, cy), which is gone. */
  | { type: 'slimeRisen'; enemyId: number; cx: number; cy: number }
  | {
      type: 'enemyDied';
      enemyId: number;
      kind: EnemyKind;
      cause: 'blast' | 'fall';
      /** Owner of the flame; null for a fall. */
      killedBy: number | null;
      x: number;
      y: number;
      /** What it left on the cell of its rounded position, if anything. */
      puddle: Leftover | null;
    }
  | { type: 'playerDied'; player: number; cause: DeathCause; killedBy: number | null; x: number; y: number }
  /** The generator sent out an enemy, from its cell (fromX, fromY) to (x, y). */
  | { type: 'enemySpawned'; enemyId: number; kind: EnemyKind; x: number; y: number; fromX: number; fromY: number }
  /** A blast of `by` (NO_OWNER: a robot's) reached the generator, which has `hp` hits left. */
  | { type: 'generatorHit'; by: number; hp: number; cx: number; cy: number }
  | { type: 'generatorDestroyed'; by: number; cx: number; cy: number }
  /** Trap number `trap` (in AdventureState.traps) shows where it is about to strike. */
  | { type: 'trapWarning'; trap: number; kind: TrapKind; cells: CellPos[] }
  | { type: 'trapStruck'; trap: number; kind: TrapKind; cells: CellPos[] }
  | { type: 'suddenDeathStarted' }
  | { type: 'ringWarning'; ring: number; cells: CellPos[] }
  | { type: 'ringCollapsed'; ring: number; cells: CellPos[] }
  | { type: 'roundEnding' }
  | { type: 'roundOver'; winner: number | null };

export type GameEventType = GameEvent['type'];

/** What an explosion from a given cell would do with the current grid (pure preview). */
export interface BlastPreview {
  /** Cells that would receive a flame, centre first. */
  cells: CellPos[];
  /** Distance in cells of the farthest flame cell in each direction, indexed by Dir (0 = none). */
  reach: [number, number, number, number];
  /** Crates that would start burning. */
  crates: CellPos[];
  /** Ids of other charges the blast would reach. */
  bombIds: number[];
  /** Would the blast reach the enemy generator? */
  generator: boolean;
}
