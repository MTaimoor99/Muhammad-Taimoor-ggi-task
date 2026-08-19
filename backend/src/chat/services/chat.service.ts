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
    // Paid bundles fully override free quota — see README > Assumptions >
    // "Quota consumption order". As long as a user holds any active bundle,
    // free quota is neither touched nor reported, even if every bundle they
    // hold is currently exhausted (that's a QUOTA_EXCEEDED, not a fallback).
    const activeBundles = await this.bundleRepository.findActiveByUser(userId);
    let bundleUsed: SubscriptionBundle | null = null;
    let remainingFreeMessages: number | null = null;

    if (activeBundles.length > 0) {
      const selected = selectBundleForConsumption(activeBundles);
      if (!selected) {
        throw new QuotaExceededException();
      }
      // Lost a race to another concurrent request that drained it first —
      // treat it the same as "no bundle usable" rather than retrying
      // against the next-best candidate, which isn't worth the complexity
      // here.
      bundleUsed = await this.bundleRepository.consumeMessage(selected);
      if (!bundleUsed) {
        throw new QuotaExceededException();
      }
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
    const hasActiveBundles = bundles.length > 0;

    return {
      // Hidden (not just unused) once any bundle is active — see the
      // "Quota consumption order" note in ask() above.
      remainingFreeMessages: hasActiveBundles ? null : (user?.messages ?? 0),
      // Every active bundle is shown, even ones fully drained — a bundle
      // only disappears here once it lapses/expires/gets deactivated.
      activeBundles: bundles.map((bundle) => bundle.toPublic()),
      messages,
    };
  }
}
