/**
 * Lets Node run the game's TypeScript as it is. Node strips the types by itself;
 * this hook finds the modules the game imports without an extension
 * ('../src/net/protocol' → '../src/net/protocol.ts'). Imported for its effect,
 * once per process: by start.mjs and by the relay plugin of vite.config.ts.
 */
import { registerHooks } from 'node:module';

/** Only the game's own modules: nothing else in the process is touched. */
const APP = new URL('../', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      const relative = specifier.startsWith('./') || specifier.startsWith('../');
      const ours = context.parentURL?.startsWith(APP) === true;
      if (error?.code === 'ERR_MODULE_NOT_FOUND' && relative && ours && !/\.[cm]?[jt]s$/.test(specifier)) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw error;
    }
  },
});
