// Skip Husky install in production and CI
if (process.env.VERCEL_ENV === 'production' || process.env.CI === '1') {
  console.log("HUSKY è stato fermato")
  process.exit(0)
}
console.log("HUSKY è stato avviato")
const husky = (await import('husky')).default
console.log(husky())
