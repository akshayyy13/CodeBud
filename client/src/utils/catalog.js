export function catalogSegment(name) {
  return name.trim().toLowerCase().replace(/[\s/]+/g, "-");
}
