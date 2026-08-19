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
    // Paid bundles override free quota — see README > Assumptions >
    // "Quota consumption order". Free quota is only touched when no bundle
    // can cover the request.
    const bundleUsed = await this.consumeFromBestBundle(userId);
    let remainingFreeMessages: number;

    if (bundleUsed) {
      const user = await this.usersRepository.findById(userId);
      remainingFreeMessages = user?.messages ?? 0;
    } else {
      const freeUser = await this.usersRepository.consumeFreeMessage(userId);
      if (!freeUser) {
        throw new QuotaExceededException();
      }
      remainingFreeMessages = freeUser.messages;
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
      remainingFreeMessages,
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
   * Tries to deduct from the best available paid bundle. Returns null
   * (rather than throwing) when no bundle can cover it — that's not an
   * error on its own, it just means the caller should fall back to free
   * quota. See the "Assumptions" section of the root README for the
   * bundle-selection rule.
   */
  private async consumeFromBestBundle(
    userId: string,
  ): Promise<SubscriptionBundle | null> {
    const candidates = await this.bundleRepository.findActiveByUser(userId);
    const selected = selectBundleForConsumption(candidates);
    if (!selected) {
      return null;
    }

    // Lost a race to another concurrent request that drained it first —
    // treat it the same as "no bundle usable" rather than retrying against
    // the next-best candidate, which isn't worth the complexity here.
    return this.bundleRepository.consumeMessage(selected);
  }
}
