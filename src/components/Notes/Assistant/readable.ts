/** The line under the names of a table's columns */
const RULE = /\|(?:\s*:?-{2,}:?\s*\|)+/;
const cellsOf = (line: string) => line.split('|');
const row = (cells: string[]) => `|${cells.join('|')}|`;
const isRule = (line = '') => !!line.trim() && !line.trim().replace(RULE, '');

/** Puts the rows of a table that was written on a single line on lines of their own. */
function unfold(line: string): string[] {
  const rule = line.match(RULE);
  if (!rule || rule.index === undefined) return [line];
  const count = cellsOf(rule[0]).length - 2;
  const before = cellsOf(line.slice(0, rule.index));
  const after = cellsOf(line.slice(rule.index + rule[0].length));
  // Between two rows is an empty piece: `| a | b | | --- | --- | | 1 | 2 |`
  if (before.pop()?.trim() || before.length < count) return [line];
  const head = before.splice(-count);
  const lines = [...before.filter(text => text.trim()).flatMap(text => [text.trim(), '']), row(head), rule[0]];
  for (let at = 0; at < after.length; at += count + 1) {
    const rest = after.slice(at);
    if (rest.length === 1) return rest[0].trim() ? [...lines, '', rest[0].trim()] : lines;
    if (rest[0].trim() || rest.length < count + 1) return [line];
    lines.push(row(rest.slice(1, count + 1)));
  }
  return lines;
}

/** The names of the columns on a line of their own, when words come before them: `Table 1 | Room | Boxes |` */
function splitHead(line: string, rule: string): string[] {
  const cells = cellsOf(line.trim());
  const isSplit = !!cells[0].trim() && !cells[cells.length - 1].trim() && cells.length === cellsOf(rule.trim()).length;
  return isSplit ? [cells[0].trim(), '', row(cells.slice(1, -1))] : [line];
}

/** Repairs the tables that come out wrong now and then: all on one line, or stuck to the words before them. Code is left as it is. */
export function readable(text: string) {
  if (!text.includes('|')) return text;
  const lines = text.split('\n');
  const made: string[] = [];
  let isCode = false;
  lines.forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) isCode = !isCode;
    if (isCode || !line.includes('|')) return void made.push(line);
    if (!isRule(lines[i + 1])) return void made.push(...unfold(line));
    if (made[made.length - 1]?.trim()) made.push('');
    made.push(...splitHead(line, lines[i + 1]));
  });
  return made.join('\n');
}
