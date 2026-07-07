const IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CONTAINER_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const IMAGE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/;
const EXTENSION_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export function isValidIdentifier(value: string): boolean {
  return IDENTIFIER_PATTERN.test(value);
}

export function isValidContainerName(value: string): boolean {
  return CONTAINER_NAME_PATTERN.test(value);
}

export function isValidImageName(value: string): boolean {
  return IMAGE_NAME_PATTERN.test(value);
}

export function isValidExtensionName(value: string): boolean {
  return EXTENSION_NAME_PATTERN.test(value);
}

export function isValidPort(value: string): boolean {
  if (!/^[0-9]+$/.test(value)) {
    return false;
  }
  const port = Number(value);
  return port >= 1 && port <= 65535;
}
