// Required substitutions must be explicit. Keep optional whitespace cleanup
// and asset URL rewriting as ordinary String operations.
export function template(name, source) {
  function change(pattern, replacement, all) {
    const hits = typeof pattern === "string" ? source.split(pattern).length - 1
      : Array.from(source.matchAll(new RegExp(pattern.source, pattern.flags.replace("g","")+"g"))).length;
    if (all ? hits === 0 : hits !== 1)
      throw Error(`${name}: expected ${all ? "at least one match" : "one match"} for ${pattern}, found ${hits}`);
    source = all ? source.replaceAll(pattern, replacement) : source.replace(pattern, replacement);
    return api;
  }
  const api = {
    replace: (pattern, replacement) => change(pattern, replacement, false),
    replaceAll: (pattern, replacement) => change(pattern, replacement, true),
    result: () => source,
  };
  return api;
}
