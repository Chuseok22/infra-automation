export function yamlSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}
