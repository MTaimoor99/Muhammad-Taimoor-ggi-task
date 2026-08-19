import { Test } from '@nestjs/testing';
import { QuotaExceededException } from '../../common/exceptions/quota-exceeded.exception';
import { SubscriptionBundle } from '../../subscriptions/domain/subscription-bundle.entity';
import { SubscriptionBundleRepository } from '../../subscriptions/repositories/subscription-bundle.repository';
import { User } from '../../users/domain/user.entity';
import { UsersRepository } from '../../users/repositories/users.repository';
import { ChatMessage } from '../domain/chat-message.entity';
import { ChatMessageRepository } from '../repositories/chat-message.repository';
import { ChatService } from './chat.service';
import { MockOpenAiService } from './mock-openai.service';

function makeBundle(
  overrides: Partial<{
    id: string;
    tier: 'Basic' | 'Pro' | 'Enterprise';
    maxMessages: number;
    usedMessages: number;
  }> = {},
): SubscriptionBundle {
  const now = new Date();
  const oneMonthOut = new Date(now);
  oneMonthOut.setUTCMonth(oneMonthOut.getUTCMonth() + 1);

  return new SubscriptionBundle(
    overrides.id ?? 'bundle-1',
    overrides.tier ?? 'Basic',
    'Monthly',
    overrides.maxMessages ?? 10,
    overrides.usedMessages ?? 0,
    9,
    now,
    oneMonthOut,
    oneMonthOut,
    true,
    true,
    null,
  );
}

function makeUser(messages: number): User {
  return new User('user-1', 'demo@ggi-task.dev', 'hash', messages, 'Free');
}

describe('ChatService', () => {
  async function setup() {
    const consumeFreeMessage = jest.fn();
    const findById = jest.fn();
    const findActiveByUser = jest.fn();
    const consumeMessage = jest.fn();
    const create = jest
      .fn()
      .mockResolvedValue(
        new ChatMessage('msg-1', 'hello', 'mock answer', 10, new Date(), null),
      );
    const ask = jest
      .fn()
      .mockResolvedValue({ answer: 'mock answer', tokens: 10 });

    const module = await Test.createTestingModule({
      providers: [
        ChatService,
        {
          provide: UsersRepository,
          useValue: { consumeFreeMessage, findById },
        },
        {
          provide: SubscriptionBundleRepository,
          useValue: { findActiveByUser, consumeMessage },
        },
        { provide: ChatMessageRepository, useValue: { create } },
        { provide: MockOpenAiService, useValue: { ask } },
      ],
    }).compile();

    return {
      service: module.get(ChatService),
      consumeFreeMessage,
      findById,
      findActiveByUser,
      consumeMessage,
      create,
    };
  }

  it('draws from a usable paid bundle even while free quota still has room, and hides free quota entirely', async () => {
    const { service, consumeFreeMessage, findActiveByUser, consumeMessage, create } =
      await setup();
    const bundle = makeBundle({ usedMessages: 0 });
    findActiveByUser.mockResolvedValue([bundle]);
    consumeMessage.mockResolvedValue(makeBundle({ usedMessages: 1 }));
    create.mockResolvedValue(
      new ChatMessage(
        'msg-1',
        'hello',
        'mock answer',
        10,
        new Date(),
        'bundle-1',
      ),
    );

    const result = await service.ask('user-1', 'hello');

    expect(consumeFreeMessage).not.toHaveBeenCalled();
    expect(consumeMessage).toHaveBeenCalledWith(bundle);
    expect(result.bundleUsed?.id).toBe('bundle-1');
    // Free quota isn't just untouched — it's hidden from the response too,
    // once any bundle is active.
    expect(result.remainingFreeMessages).toBeNull();
  });

  it('falls back to free quota only when no bundle is usable', async () => {
    const { service, findActiveByUser, consumeFreeMessage } = await setup();
    findActiveByUser.mockResolvedValue([]);
    consumeFreeMessage.mockResolvedValue(makeUser(2));

    const result = await service.ask('user-1', 'hello');

    expect(consumeFreeMessage).toHaveBeenCalledWith('user-1');
    expect(result.bundleUsed).toBeNull();
    expect(result.remainingFreeMessages).toBe(2);
  });

  it('throws QuotaExceededException when neither a bundle nor free quota is available', async () => {
    const { service, findActiveByUser, consumeFreeMessage } = await setup();
    findActiveByUser.mockResolvedValue([]);
    consumeFreeMessage.mockResolvedValue(null);

    await expect(service.ask('user-1', 'hello')).rejects.toThrow(
      QuotaExceededException,
    );
  });

  it('throws QuotaExceededException when every active bundle is exhausted, without falling back to free quota', async () => {
    const { service, findActiveByUser, consumeFreeMessage } = await setup();
    const exhausted = makeBundle({ maxMessages: 10, usedMessages: 10 }); // 0 left
    findActiveByUser.mockResolvedValue([exhausted]);

    await expect(service.ask('user-1', 'hello')).rejects.toThrow(
      QuotaExceededException,
    );
    expect(consumeFreeMessage).not.toHaveBeenCalled();
  });

  it('among multiple usable bundles, deducts from the higher tier regardless of remaining quota', async () => {
    const { service, findActiveByUser, consumeMessage, create } = await setup();
    const basic = makeBundle({
      id: 'basic',
      tier: 'Basic',
      maxMessages: 10,
      usedMessages: 0,
    }); // 10 left
    const pro = makeBundle({
      id: 'pro',
      tier: 'Pro',
      maxMessages: 100,
      usedMessages: 98,
    }); // only 2 left, but still the higher tier
    findActiveByUser.mockResolvedValue([basic, pro]);
    consumeMessage.mockResolvedValue(pro);
    create.mockResolvedValue(
      new ChatMessage('msg-1', 'hello', 'mock answer', 10, new Date(), 'pro'),
    );

    const result = await service.ask('user-1', 'hello');

    expect(consumeMessage).toHaveBeenCalledWith(pro);
    expect(result.bundleUsed?.id).toBe('pro');
  });
});
