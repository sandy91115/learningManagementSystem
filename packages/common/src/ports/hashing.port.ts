export interface IHashingPort {
  hashPassword(plain: string): Promise<string>;
  verifyPassword(plain: string, storedHash: string): Promise<boolean>;
  sha256(value: string): string;
  sha256Base64Url(value: string): string;
  randomToken(bytes?: number): string;
  timingSafeEquals(left: string, right: string): boolean;
}
