// A resolve hook for `node --test`. The published engine packages (@kennerspiel/ora, with npm aliases such as
// kennerspiel-ora-0.22.0) are built for bundlers: their files import `./board/frame` with no `.js`. Next.js
// accepts that, but Node does not. For a relative import from a file of such a package, this hook tries the
// name with `.js`, then `/index.js`. Other imports are not changed.
const ENGINE = /\/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?@kennerspiel\/ora\//

export const resolve = async (specifier, context, next) => {
  const fromEngine = specifier.startsWith('.') && ENGINE.test(context.parentURL ?? '')
  if (!fromEngine) return next(specifier, context)
  return next(specifier, context).catch(() =>
    next(`${specifier}.js`, context).catch(() => next(`${specifier}/index.js`, context))
  )
}
