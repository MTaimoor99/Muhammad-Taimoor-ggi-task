import { Test } from '@nestjs/testing';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UsersRepository } from './users.repository';
import type { User as PrismaUser } from '../../generated/prisma/client';

function fakeUser(overrides: Partial<PrismaUser> = {}): PrismaUser {
  return {
    id: 'user-1',
    email: 'demo@ggi-task.dev',
    password: 'hashed',
    messages: 3,
    subscriptionType: 'Free',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('UsersRepository', () => {
  async function setup() {
    const updateMany = jest.fn();
    const findUnique = jest.fn();

    const module = await Test.createTestingModule({
      providers: [
        UsersRepository,
        {
          provide: PrismaService,
          useValue: { user: { updateMany, findUnique } },
        },
      ],
    }).compile();

    return { repository: module.get(UsersRepository), updateMany, findUnique };
  }

  describe('resetFreeTierMessages', () => {
    it('resets messages back to the limit for Free-tier users only', async () => {
      const { repository, updateMany } = await setup();
      updateMany.mockResolvedValue({ count: 4 });

      const count = await repository.resetFreeTierMessages(3);

      // The where clause is the whole point: Basic/Pro/Enterprise users
      // must never have their bundle-based quota clobbered by this.
      expect(updateMany).toHaveBeenCalledWith({
        where: { subscriptionType: 'Free' },
        data: { messages: 3 },
      });
      expect(count).toBe(4);
    });

    it('returns 0 without error when no free-tier users need resetting', async () => {
      const { repository, updateMany } = await setup();
      updateMany.mockResolvedValue({ count: 0 });

      const count = await repository.resetFreeTierMessages(3);

      expect(count).toBe(0);
    });
  });

  describe('consumeFreeMessage', () => {
    it('decrements messages when quota remains', async () => {
      const { repository, updateMany, findUnique } = await setup();
      updateMany.mockResolvedValue({ count: 1 });
      findUnique.mockResolvedValue(fakeUser({ messages: 2 }));

      const result = await repository.consumeFreeMessage('user-1');

      // gt: 0 in the where clause is what makes this race-safe under
      // concurrent requests — see the JSDoc on the method.
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: 'user-1', messages: { gt: 0 } },
        data: { messages: { decrement: 1 } },
      });
      expect(result?.messages).toBe(2);
    });

    it('returns null instead of going negative when quota is already exhausted', async () => {
      const { repository, updateMany, findUnique } = await setup();
      updateMany.mockResolvedValue({ count: 0 });

      const result = await repository.consumeFreeMessage('user-1');

      expect(result).toBeNull();
      expect(findUnique).not.toHaveBeenCalled();
    });
  });
});
