/**
 * Renders every sound effect and a stretch of both passes of every music track
 * through an OfflineAudioContext and prints peak / RMS, to catch silent or
 * clipping sounds.
 * Levels are measured before the buses (sfx ×0.58, music ×0.31 at default volumes).
 *
 *   node scripts/shot.mjs --url "?debug=1" --script dev/audio-flows/levels.mjs --out .shots/audio/levels
 */
export default async function levels({ page, log }) {
  const report = await page.evaluate(async () => {
    const synth = await import('/src/audio/synth.ts');
    const sfx = await import('/src/audio/sfx.ts');
    const music = await import('/src/audio/music.ts');
    const measure = async (seconds, play) => {
      const ctx = new OfflineAudioContext(2, 48000 * seconds, 48000);
      play({ ctx, out: ctx.destination, noise: synth.createNoiseBuffer(ctx) });
      const buffer = await ctx.startRendering();
      let peak = 0;
      let sum = 0;
      for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < data.length; i++) {
          const a = Math.abs(data[i]);
          if (a > peak) peak = a;
          sum += a * a;
        }
      }
      return `peak ${peak.toFixed(2)} rms ${Math.sqrt(sum / (2 * buffer.length)).toFixed(3)}`;
    };
    const out = {};
    for (const name of Object.keys(sfx.ONE_SHOTS)) out[name] = await measure(2, (v) => sfx.ONE_SHOTS[name](v));
    out.bombPlaced = await measure(1, (v) => sfx.bombPlaced(v, 0));
    out.bombKicked = await measure(1, (v) => sfx.bombKicked(v, 0));
    out.bombStopped = await measure(1, (v) => sfx.bombStopped(v, 0));
    out.explosion = await measure(2, (v) => sfx.explosion(v, 0, 1, 0));
    out.explosionBig = await measure(2, (v) => sfx.explosion(v, 0, 1.3, 0));
    out.explosionStorm12 = await measure(2, (v) => {
      for (let i = 0; i < 12; i++) sfx.explosion(v, 0, 1.2, i);
    });
    out.crateIgnited = await measure(1, (v) => sfx.crateIgnited(v, 0));
    out.pickupSpawned = await measure(1, (v) => sfx.pickupSpawned(v, 0, 'bomb'));
    out.keySpawned = await measure(1, (v) => sfx.pickupSpawned(v, 0, 'revive'));
    out.playerRevived = await measure(1, (v) => sfx.playerRevived(v, 0));
    for (const kind of ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield', 'revive']) {
      out[`pickup:${kind}`] = await measure(1, (v) => sfx.pickupCollected(v, 0, kind));
    }
    out.pickupDestroyed = await measure(1, (v) => sfx.pickupDestroyed(v, 0));
    out.shieldBroken = await measure(1, (v) => sfx.shieldBroken(v, 0));
    out.diedBlast = await measure(1, (v) => sfx.playerDied(v, 0, 'blast'));
    out.diedFall = await measure(1, (v) => sfx.playerDied(v, 0, 'fall'));
    out.suddenDeath = await measure(2, (v) => sfx.suddenDeathStarted(v));
    out.ringWarning = await measure(3, (v) => sfx.ringWarning(v));
    out.ringCollapsed = await measure(2, (v) => sfx.ringCollapsed(v));
    out.diedTrap = await measure(1, (v) => sfx.playerDied(v, 0, 'trap'));
    out.diedAcid = await measure(1, (v) => sfx.playerDied(v, 0, 'acid'));
    out.acidSpread = await measure(1, (v) => sfx.acidSpread(v, 0));
    out.slimeRisen = await measure(1, (v) => sfx.slimeRisen(v, 0));
    for (const kind of [
      'zombie',
      'ghost',
      'pulcinella',
      'slime',
      'snowman',
      'mole',
      'mummy',
      'alien',
      'vampire',
      'robot',
    ]) {
      out[`spawned:${kind}`] = await measure(1, (v) => sfx.enemySpawned(v, 0, kind));
    }
    for (const kind of ['zombie', 'ghost', 'pulcinella', 'mummy', 'vampire']) {
      out[`spotted:${kind}`] = await measure(1, (v) => sfx.enemySpotted(v, 0, kind));
    }
    for (const puddle of [null, 'acid', 'goo', 'spikes', 'portal', 'mine', 'firecracker', 'soul', 'ice']) {
      out[`enemyDied:${puddle ?? 'none'}`] = await measure(2, (v) => sfx.enemyDied(v, 0, puddle));
    }
    out['enemyDied:vampire'] = await measure(2, (v) => sfx.enemyDied(v, 0, null, 'vampire'));
    out['enemyDied:snowman'] = await measure(2, (v) => sfx.enemyDied(v, 0, 'ice', 'snowman'));
    out['enemyDied:mole'] = await measure(2, (v) => sfx.enemyDied(v, 0, null, 'mole'));
    out.moleDigging = await measure(1, (v) => sfx.moleDigging(v, 0));
    out.moleDived = await measure(1, (v) => sfx.moleDived(v, 0));
    out.moleMound = await measure(2, (v) => sfx.moleMound(v, 0));
    out.moleSurfaced = await measure(1, (v) => sfx.moleSurfaced(v, 0));
    out.holeClosed = await measure(1, (v) => sfx.holeClosed(v, 0));
    out.holeCleared = await measure(1, (v) => sfx.puddleCleared(v, 0, 'hole'));
    out.diedHole = await measure(1, (v) => sfx.playerDied(v, 0, 'hole'));
    out.snowmanAiming = await measure(1, (v) => sfx.snowmanAiming(v, 0));
    out.snowballThrown = await measure(1, (v) => sfx.snowballThrown(v, 0));
    out.snowballBurst = await measure(1, (v) => sfx.snowballBurst(v, 0, false));
    out['snowballBurst:melted'] = await measure(1, (v) => sfx.snowballBurst(v, 0, true));
    out.playerFrozen = await measure(1, (v) => sfx.playerFrozen(v, 0));
    out.playerThawed = await measure(1, (v) => sfx.playerThawed(v, 0));
    out.playerSlipped = await measure(1, (v) => sfx.playerSlipped(v, 0));
    out.vampireMisted = await measure(1, (v) => sfx.vampireMisted(v, 0));
    out.vampireReformed = await measure(1, (v) => sfx.vampireReformed(v, 0));
    out.batRisen = await measure(1, (v) => sfx.batRisen(v, 0));
    out.playerDrained = await measure(2, (v) => sfx.playerDrained(v, 0));
    out.mummySheltered = await measure(1, (v) => sfx.mummySheltered(v, 0));
    out.ghostFaded = await measure(1, (v) => sfx.ghostFaded(v, 0));
    out.ghostSolid = await measure(1, (v) => sfx.ghostSolid(v, 0));
    out.ghostRevived = await measure(1, (v) => sfx.ghostRevived(v, 0));
    out.iceCleared = await measure(1, (v) => sfx.puddleCleared(v, 0, 'ice'));
    out.soulCleared = await measure(1, (v) => sfx.puddleCleared(v, 0, 'soul'));
    out.crateRaised = await measure(1, (v) => sfx.crateRaised(v, 0));
    out.generatorHit = await measure(1, (v) => sfx.generatorHit(v, 0, 0.2));
    out.generatorHitLast = await measure(1, (v) => sfx.generatorHit(v, 0, 1));
    out.generatorDestroyed = await measure(2, (v) => sfx.generatorDestroyed(v, 0));
    for (const kind of [
      'hands',
      'chandelier',
      'rocket',
      'fire',
      'avalanche',
      'cart',
      'sand',
      'beam',
      'lance',
      'laser',
    ]) {
      out[`trapWarning:${kind}`] = await measure(2, (v) => sfx.trapWarning(v, 0, kind));
      out[`trapStruck:${kind}`] = await measure(2, (v) => sfx.trapStruck(v, 0, kind));
    }
    for (const track of Object.keys(music.TRACKS)) {
      const def = music.TRACKS[track];
      // The start of both passes of the loop: the second one is arranged differently.
      for (const [pass, from] of [
        ['', 0],
        [':2', music.totalSteps(def)],
      ]) {
        out[`music:${track}${pass}`] = await measure(10, (v) => {
          let at = 0.05;
          for (let i = from; at < 9.5; i++) {
            music.scheduleStep(v, def, i, at);
            at += def.stepSeconds;
          }
        });
      }
    }
    return out;
  });
  for (const [name, value] of Object.entries(report)) log(`${name.padEnd(22)} ${value}`);
}
