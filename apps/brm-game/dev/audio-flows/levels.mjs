/**
 * Renders every sound effect and a stretch of every music track through an
 * OfflineAudioContext and prints peak / RMS, to catch silent or clipping sounds.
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
    out.pickupSpawned = await measure(1, (v) => sfx.pickupSpawned(v, 0));
    for (const kind of ['bomb', 'range', 'speed', 'kick', 'pierce', 'shield']) {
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
    for (const kind of ['zombie', 'slime', 'mummy', 'alien', 'robot']) {
      out[`spawned:${kind}`] = await measure(1, (v) => sfx.enemySpawned(v, 0, kind));
    }
    out.generatorHit = await measure(1, (v) => sfx.generatorHit(v, 0, 0.2));
    out.generatorHitLast = await measure(1, (v) => sfx.generatorHit(v, 0, 1));
    out.generatorDestroyed = await measure(2, (v) => sfx.generatorDestroyed(v, 0));
    for (const kind of ['hands', 'fire', 'sand', 'beam', 'laser']) {
      out[`trapWarning:${kind}`] = await measure(2, (v) => sfx.trapWarning(v, 0, kind));
      out[`trapStruck:${kind}`] = await measure(2, (v) => sfx.trapStruck(v, 0, kind));
    }
    for (const track of Object.keys(music.TRACKS)) {
      const def = music.TRACKS[track];
      out[`music:${track}`] = await measure(10, (v) => {
        let at = 0.05;
        for (let i = 0; at < 9.5; i++) {
          music.scheduleStep(v, def, i, at);
          at += def.stepSeconds;
        }
      });
    }
    return out;
  });
  for (const [name, value] of Object.entries(report)) log(`${name.padEnd(18)} ${value}`);
}
