import { CreateUserInput, UserEntity } from '../entities/user.entity';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export interface IUserRepository {
  create(input: CreateUserInput): Promise<UserEntity>;
  findById(id: string): Promise<UserEntity | null>;
  findByIds(ids: string[]): Promise<UserEntity[]>;
  findByUsername(username: string): Promise<UserEntity | null>;
  searchUsers(
    query: string,
    excludeUserId: string,
    limit?: number,
  ): Promise<UserEntity[]>;
  updateLastSeen(userId: string, date: Date): Promise<void>;
}
