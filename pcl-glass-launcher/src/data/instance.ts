export function instanceNumber(id:string) {
  return Number(/-copy-(\d+)$/.exec(id)?.[1] || 0);
}
export function numberedLabel(label:string,id:string) {
  const number=instanceNumber(id);
  return number ? label+" ("+number+")" : label;
}
export function instanceGameVersion(id:string) {
  return id.split(" · ")[0].replace(/-copy-\d+$/,"").replace(/-(fabric|forge|quilt|neoforge)$/,"");
}
