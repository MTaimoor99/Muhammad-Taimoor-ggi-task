import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { User } from '../domain/user.entity';
import type { User as PrismaUser } from '../../generated/prisma/client';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<User | null> {
    const record = await this.prisma.user.findUnique({ where: { email } });
    return record ? this.toDomain(record) : null;
  }

  async findById(id: string): Promise<User | null> {
    const record = await this.prisma.user.findUnique({ where: { id } });
    return record ? this.toDomain(record) : null;
  }

  /**
   * Atomically decrements the free message counter, only when quota remains.
   * Returns null if the user has no free messages left (avoids a
   * check-then-decrement race under concurrent requests).
   */
  async consumeFreeMessage(userId: string): Promise<User | null> {
    const result = await this.prisma.user.updateMany({
      where: { id: userId, messages: { gt: 0 } },
      data: { messages: { decrement: 1 } },
    });
    if (result.count === 0) {
      return null;
    }
    return this.findById(userId);
  }

  /**
   * Resets the free message counter for every Free-tier user. Paid tiers
   * are untouched — their quota comes from their subscription bundle.
   * Returns the number of users reset.
   */
  async resetFreeTierMessages(limit: number): Promise<number> {
    const result = await this.prisma.user.updateMany({
      where: { subscriptionType: 'Free' },
      data: { messages: limit },
    });
    return result.count;
  }

  private toDomain(record: PrismaUser): User {
    return new User(
      record.id,
      record.email,
      record.password,
      record.messages,
      record.subscriptionType,
    );
  }
}
