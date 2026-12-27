export function yamlSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

// docker compose는 작은따옴표 안의 $도 변수로 치환하므로 $$로 이스케이프한다.
export function composeEnvValue(value: string): string {
  return yamlSingleQuote(value.replaceAll('$', () => '$$'));
}
