import { Injectable } from '@nestjs/common';
import { QuotaExceededException } from '../../common/exceptions/quota-exceeded.exception';
import {
  selectBundleForConsumption,
  SubscriptionBundle,
  UNLIMITED_MESSAGES,
} from '../../subscriptions/domain/subscription-bundle.entity';
import { SubscriptionBundleRepository } from '../../subscriptions/repositories/subscription-bundle.repository';
import { UsersRepository } from '../../users/repositories/users.repository';
import { ChatMessageRepository } from '../repositories/chat-message.repository';
import { MockOpenAiService } from './mock-openai.service';

@Injectable()
export class ChatService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly bundleRepository: SubscriptionBundleRepository,
    private readonly chatMessageRepository: ChatMessageRepository,
    private readonly mockOpenAi: MockOpenAiService,
  ) {}

  async ask(userId: string, question: string) {
    const freeUser = await this.usersRepository.consumeFreeMessage(userId);
    let bundleUsed: SubscriptionBundle | null = null;

    if (!freeUser) {
      bundleUsed = await this.consumeFromBestBundle(userId);
    }

    const { answer, tokens } = await this.mockOpenAi.ask(question);
    const message = await this.chatMessageRepository.create({
      userId,
      question,
      answer,
      tokens,
      bundleId: bundleUsed?.id ?? null,
    });

    return {
      ...message,
      remainingFreeMessages: freeUser?.messages ?? 0,
      bundleUsed: bundleUsed && {
        id: bundleUsed.id,
        tier: bundleUsed.tier,
        remainingMessages:
          bundleUsed.maxMessages === UNLIMITED_MESSAGES
            ? null
            : bundleUsed.remainingQuota(),
      },
    };
  }

  async getHistory(userId: string) {
    const [user, messages, bundles] = await Promise.all([
      this.usersRepository.findById(userId),
      this.chatMessageRepository.findByUser(userId),
      this.bundleRepository.findActiveByUser(userId),
    ]);

    return {
      remainingFreeMessages: user?.messages ?? 0,
      activeBundles: bundles
        .filter((bundle) => bundle.isUsable())
        .map((bundle) => bundle.toPublic()),
      messages,
    };
  }

  /**
   * Falls back to a subscription bundle once free quota is exhausted. See
   * the "Assumptions" section of the root README for the selection rule.
   */
  private async consumeFromBestBundle(
    userId: string,
  ): Promise<SubscriptionBundle> {
    const candidates = await this.bundleRepository.findActiveByUser(userId);
    const selected = selectBundleForConsumption(candidates);
    if (!selected) {
      throw new QuotaExceededException();
    }

    const consumed = await this.bundleRepository.consumeMessage(selected);
    if (!consumed) {
      // Lost a race to another concurrent request that drained it first.
      throw new QuotaExceededException();
    }
    return consumed;
  }
}
