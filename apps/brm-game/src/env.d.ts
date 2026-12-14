/** Build-time variables of the game (Vite `import.meta.env`). */
interface ImportMetaEnv {
  /**
   * Address of the relay of online play, when it does not run next to the game
   * (a static host for the page, a Node host for the relay). Default: "net" next
   * to the page. See TSD.md, environment variables.
   */
  readonly VITE_NET_URL?: string;
}
