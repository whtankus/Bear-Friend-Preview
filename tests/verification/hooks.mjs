import { pathToFileURL } from 'node:url';
const MOCK = new URL('./mock-three.mjs', import.meta.url).href;
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: MOCK, shortCircuit: true };
  if (specifier.endsWith('.css')) return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  return next(specifier, context);
}
