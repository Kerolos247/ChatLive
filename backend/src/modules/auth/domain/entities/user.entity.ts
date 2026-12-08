export type UserRole = 'user' | 'admin';

export interface UserEntity {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  lastSeenAt: Date | null;
  createdAt: Date;
}

export interface PublicUserProfile {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface CreateUserInput {
  username: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
}

export interface JwtTokenPayload {
  sub: string;
  username: string;
  role: UserRole;
}
